//! What a conversation sends the model on its next turn (#32): the live part of
//! a Claude Code transcript, grouped into turns, with a size in tokens for each
//! turn and for each tool result in it.
//!
//! The live part is the chain Claude Code resumes: from the newest message back
//! through `parentUuid` to the root, which is the last compact boundary when
//! the conversation was compacted. A compaction can keep its last few messages
//! verbatim (`compactMetadata.preservedSegment`); they are sent right after the
//! summary, so they're put back there.
//!
//! A reply's size is known (its output tokens, thinking included) and so is an
//! image's (from its dimensions). Text is estimated at about 4 characters a
//! token, then scaled so everything adds up to what the API counted for the
//! last request.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::ops::Range;
use std::path::Path;

use base64::Engine;
use serde::Serialize;
use serde_json::Value;

use crate::domain::usage::{self, PromptPrices};

/// A conversation's context, turn by turn.
#[derive(Debug, Serialize, specta::Type)]
pub struct SessionContext {
    /// The turns sent now, oldest first.
    pub turns: Vec<ContextTurn>,
    /// Whether it starts with the summary of a compacted conversation, which is
    /// then the first turn.
    pub compacted: bool,
    /// The system prompt and tools, sent with every turn. No trim changes them.
    pub fixed: u64,
    /// What the last request sent, as the API counted it (input, cache reads
    /// and cache writes). None before the first reply.
    pub measured: Option<u64>,
    /// The model of the last reply.
    pub model: Option<String>,
    /// That model's context window, when noir knows it.
    pub window: Option<u64>,
    /// What that model charges for a prompt this size, when noir knows it.
    pub prices: Option<PromptPrices>,
    /// When the last reply came: its cache expires an hour later.
    pub last_reply_at: Option<String>,
}

/// One turn: a prompt and everything it led to, up to the next prompt.
#[derive(Debug, Serialize, specta::Type)]
pub struct ContextTurn {
    /// The uuid of the turn's first message.
    pub id: String,
    /// The prompt, shortened. None for what comes before the first prompt (the
    /// summary of a compacted conversation).
    pub prompt: Option<String>,
    pub at: Option<String>,
    /// Its estimated size, tool results included.
    pub tokens: u64,
    /// How much of that is its replies' thinking. A trim drops the thinking
    /// from the first turn it changes on (see `domain/trim`).
    pub thinking: u64,
    /// How much of it is context Claude Code keeps attached to the
    /// conversation (CLAUDE.md, the skills and tools on offer). A trimmed copy
    /// keeps that even when the turn goes.
    pub standing: u64,
    pub results: Vec<ContextResult>,
}

/// A tool's result, the usual bulk of a turn.
#[derive(Debug, Serialize, specta::Type)]
pub struct ContextResult {
    /// The tool call's id (`tool_use_id`).
    pub id: String,
    pub tool: String,
    /// What the tool ran on: a file, a command, a pattern. May be empty.
    pub label: String,
    pub tokens: u64,
    /// Whether it holds an image (a screenshot).
    pub image: bool,
}

/// The records that make up the conversation chain.
const CHAIN_TYPES: [&str; 4] = ["user", "assistant", "attachment", "system"];
/// The attachments that set up the conversation rather than belong to a turn:
/// Claude Code attaches them again when they're missing.
const STANDING: [&str; 12] = [
    "agent_listing_delta",
    "auto_mode",
    "credential_org",
    "date",
    "deferred_tools_delta",
    "environment",
    "instructions",
    "mcp_instructions_delta",
    "model",
    "prompt_snapshot",
    "session_context",
    "skill_listing",
];
/// An image's tokens when its size can't be read: the most one costs on
/// current models (Opus 4.7 and later, Sonnet 5 and later, Fable).
const MAX_IMAGE_TOKENS: u64 = 4784;
const PROMPT_CHARS: usize = 200;
const LABEL_CHARS: usize = 120;

/// The context of the transcript at `path`. Errs when the chain can't be
/// followed, rather than show a context that isn't what's sent.
pub fn read(path: &Path) -> Result<SessionContext, String> {
    from_records(&read_records(path)?)
}

/// A transcript's records, one per line. Lines that aren't JSON are skipped.
pub(crate) fn read_records(path: &Path) -> Result<Vec<Value>, String> {
    let bytes = fs::read(path).map_err(|e| format!("Couldn't read {}: {e}", path.display()))?;
    Ok(String::from_utf8_lossy(&bytes)
        .split('\n')
        .filter_map(|line| serde_json::from_str(line).ok())
        .collect())
}

fn from_records(records: &[Value]) -> Result<SessionContext, String> {
    let (chain, preserved) = live_chain(records)?;
    let tools = tool_calls(&chain);

    // Each message's size, and the requests the API measured. Messages a
    // compaction kept were measured in the conversation before it.
    let mut counted = HashSet::new();
    let sizes: Vec<Size> = chain.iter().map(|r| size(r, &mut counted)).collect();
    let mut requests: Vec<(Size, u64)> = Vec::new(); // (what was sent before it, measured)
    let mut seen_replies = HashSet::new();
    let mut before = Size::default();
    let mut last_reply = None;
    for (i, (record, size)) in chain.iter().zip(&sizes).enumerate() {
        if record["type"] == "assistant" && !preserved.contains(&i) {
            if let Some(measured) = measured_input(record) {
                let id = record["message"]["id"].as_str().unwrap_or_default();
                if seen_replies.insert(id.to_string()) {
                    requests.push((before, measured));
                }
                last_reply = Some(*record);
            }
        }
        before.estimated += size.estimated;
        before.exact += size.exact;
    }

    // What's outside the messages is what the first request measured beyond
    // them; the estimates are scaled to what the last request measured.
    let (fixed, scale) = match (requests.first(), requests.last()) {
        (Some(&(first_sent, first)), Some(&(last_sent, last))) => {
            let fixed = first.saturating_sub(first_sent.estimated + first_sent.exact);
            let scale = if last_sent.estimated > 0 {
                last.saturating_sub(fixed + last_sent.exact) as f64 / last_sent.estimated as f64
            } else {
                1.0
            };
            (fixed, scale)
        }
        _ => (0, 1.0),
    };
    let scaled = |est: u64| (est as f64 * scale).round() as u64;

    let mut thought = HashSet::new();
    let turns: Vec<ContextTurn> = turn_ranges(&chain)
        .into_iter()
        .map(|range| {
            let first = chain[range.start];
            let mut turn = ContextTurn {
                id: first["uuid"].as_str().unwrap_or_default().to_string(),
                prompt: is_prompt(first).then(|| prompt_text(first)),
                at: first["timestamp"].as_str().map(str::to_string),
                tokens: 0,
                thinking: 0,
                standing: 0,
                results: Vec::new(),
            };
            for (record, size) in chain[range.clone()].iter().zip(&sizes[range]) {
                let sized = size.exact + scaled(size.estimated);
                turn.tokens += sized;
                if is_standing(record) {
                    turn.standing += sized;
                }
                turn.thinking += thinking_tokens(record, &mut thought);
                for block in blocks(record).filter(|b| b["type"] == "tool_result") {
                    let id = block["tool_use_id"].as_str().unwrap_or_default();
                    let (tool, label) = tools.get(id).cloned().unwrap_or_default();
                    let (chars, images) = content_size(&block["content"]);
                    turn.results.push(ContextResult {
                        id: id.to_string(),
                        tool,
                        label,
                        tokens: scaled(tokens(chars)) + images,
                        image: images > 0,
                    });
                }
            }
            turn
        })
        .collect();

    let model = last_reply.and_then(|r| r["message"]["model"].as_str());
    let measured = requests.last().map(|&(_, measured)| measured);
    Ok(SessionContext {
        compacted: chain.first().is_some_and(|r| is_compact_summary(r)),
        turns,
        fixed,
        measured,
        window: model.and_then(context_window),
        prices: model.and_then(|m| usage::prompt_prices(m, measured.unwrap_or(0))),
        model: model.map(str::to_string),
        last_reply_at: last_reply.and_then(|r| r["timestamp"].as_str().map(str::to_string)),
    })
}

/// Where each turn is in the chain: from a prompt up to the next one. What
/// comes before the first prompt (a compaction's summary) is a turn too.
pub(crate) fn turn_ranges(chain: &[&Value]) -> Vec<Range<usize>> {
    let mut starts: Vec<usize> = (0..chain.len())
        .filter(|&i| i == 0 || is_prompt(chain[i]))
        .collect();
    starts.push(chain.len());
    starts.windows(2).map(|w| w[0]..w[1]).collect()
}

/// Whether a record is context Claude Code keeps attached (`STANDING`).
pub(crate) fn is_standing(record: &Value) -> bool {
    record["type"] == "attachment"
        && STANDING.contains(&record["attachment"]["type"].as_str().unwrap_or_default())
}

/// A reply's thinking tokens, counted on the first of its records.
fn thinking_tokens(record: &Value, counted: &mut HashSet<String>) -> u64 {
    let message = &record["message"];
    let thinking = message["usage"]["output_tokens_details"]["thinking_tokens"].as_u64();
    match (record["type"].as_str(), thinking, message["id"].as_str()) {
        (Some("assistant"), Some(thinking), Some(id)) if counted.insert(id.to_string()) => thinking,
        _ => 0,
    }
}

/// A model's context window: 1M on current models, 200K on older ones. None
/// for a model noir doesn't know.
fn context_window(model: &str) -> Option<u64> {
    const MILLION: [&str; 9] = [
        "fable",
        "mythos",
        "opus-5",
        "opus-4-8",
        "opus-4-7",
        "opus-4-6",
        "sonnet-5",
        "sonnet-4-6",
        "haiku-5",
    ];
    const OLDER: [&str; 4] = ["haiku-4-5", "sonnet-4-5", "opus-4-5", "opus-4-1"];
    if MILLION.iter().any(|family| model.contains(family)) {
        Some(1_000_000)
    } else if OLDER.iter().any(|family| model.contains(family)) {
        Some(200_000)
    } else {
        None
    }
}

/// The messages Claude Code sends, oldest first: the chain from the newest
/// message back to its root, with a compaction's preserved messages put back
/// after its summary, and where they are. The compact boundary itself is left
/// out: it's a marker, not a message.
pub(crate) fn live_chain(records: &[Value]) -> Result<(Vec<&Value>, Range<usize>), String> {
    let by_id: HashMap<&str, &Value> = records
        .iter()
        .filter(|r| CHAIN_TYPES.contains(&r["type"].as_str().unwrap_or_default()))
        .filter(|r| r["isSidechain"] != true)
        .filter_map(|r| Some((r["uuid"].as_str()?, r)))
        .collect();
    let Some(leaf) = records
        .iter()
        .rev()
        .find(|r| r["uuid"].as_str().is_some_and(|id| by_id.contains_key(id)))
    else {
        return Ok((Vec::new(), 0..0));
    };
    let mut chain = back_to_root(leaf, None, &by_id)?;
    chain.reverse();

    let root = chain.first().copied();
    if let Some(root) = root.filter(|r| r["subtype"] == "compact_boundary") {
        chain.remove(0);
        let segment = &root["compactMetadata"]["preservedSegment"];
        if let (Some(head), Some(anchor), Some(tail)) = (
            segment["headUuid"].as_str(),
            segment["anchorUuid"].as_str(),
            segment["tailUuid"].as_str(),
        ) {
            let unknown = || "noir can't follow this conversation's compaction".to_string();
            let tail = by_id.get(tail).ok_or_else(unknown)?;
            let mut preserved = back_to_root(tail, Some(head), &by_id)?;
            if preserved.last().and_then(|r| r["uuid"].as_str()) != Some(head) {
                return Err(unknown());
            }
            preserved.reverse();
            let at = chain
                .iter()
                .position(|r| r["uuid"] == anchor)
                .ok_or_else(unknown)?;
            let kept = at + 1..at + 1 + preserved.len();
            chain.splice(at + 1..at + 1, preserved);
            return Ok((chain, kept));
        }
    }
    Ok((chain, 0..0))
}

/// From `from` back through `parentUuid` to the root, or to `until`.
fn back_to_root<'a>(
    from: &'a Value,
    until: Option<&str>,
    by_id: &HashMap<&str, &'a Value>,
) -> Result<Vec<&'a Value>, String> {
    let mut chain = vec![from];
    let mut seen = HashSet::from([from["uuid"].as_str()]);
    let mut current = from;
    while current["uuid"].as_str() != until {
        let Some(parent) = current["parentUuid"].as_str().and_then(|p| by_id.get(p)) else {
            break;
        };
        if !seen.insert(parent["uuid"].as_str()) {
            return Err("This conversation's messages loop back on themselves".to_string());
        }
        chain.push(parent);
        current = parent;
    }
    Ok(chain)
}

/// What a reply's request sent, as the API counted it. None when that's zero:
/// a trimmed copy's replies keep only their output (see `domain/trim`).
fn measured_input(record: &Value) -> Option<u64> {
    let usage = record["message"].get("usage")?;
    let count = |key: &str| usage[key].as_u64().unwrap_or(0);
    let measured = count("input_tokens")
        + count("cache_read_input_tokens")
        + count("cache_creation_input_tokens");
    (measured > 0).then_some(measured)
}

/// Every tool call in the chain, by id: its tool and what it ran on.
fn tool_calls(chain: &[&Value]) -> HashMap<String, (String, String)> {
    chain
        .iter()
        .flat_map(|r| blocks(r))
        .filter(|b| b["type"] == "tool_use")
        .filter_map(|b| {
            let id = b["id"].as_str()?.to_string();
            let tool = b["name"].as_str().unwrap_or_default().to_string();
            Some((id, (tool, call_label(&b["input"]))))
        })
        .collect()
}

/// What a tool call ran on, from the first input that says so.
fn call_label(input: &Value) -> String {
    const KEYS: [&str; 9] = [
        "file_path",
        "notebook_path",
        "command",
        "pattern",
        "path",
        "url",
        "query",
        "description",
        "prompt",
    ];
    let label = KEYS
        .iter()
        .find_map(|key| input[key].as_str())
        .unwrap_or_default();
    shorten(label, LABEL_CHARS)
}

pub(crate) fn blocks(record: &Value) -> impl Iterator<Item = &Value> {
    record["message"]["content"]
        .as_array()
        .into_iter()
        .flatten()
}

fn is_compact_summary(record: &Value) -> bool {
    record["isCompactSummary"] == true
}

/// A prompt starts a turn: a user message that isn't a tool result, a summary,
/// one Claude Code wrote itself, or the output of a command typed before it.
pub(crate) fn is_prompt(record: &Value) -> bool {
    const OUTPUTS: [&str; 4] = [
        "<local-command-stdout>",
        "<local-command-stderr>",
        "<bash-stdout>",
        "<bash-stderr>",
    ];
    record["type"] == "user"
        && record["isMeta"] != true
        && !is_compact_summary(record)
        && !blocks(record).any(|b| b["type"] == "tool_result")
        && !OUTPUTS.iter().any(|tag| text_of(record).starts_with(tag))
}

/// A user message's text.
fn text_of(record: &Value) -> String {
    match record["message"]["content"].as_str() {
        Some(text) => text.to_string(),
        None => blocks(record)
            .filter_map(|b| b["text"].as_str())
            .collect::<Vec<_>>()
            .join(" "),
    }
}

/// A prompt's text, shortened. A slash command shows as the command, a shell
/// command (`!`) with its `!`, and a background task's notice as its summary.
fn prompt_text(record: &Value) -> String {
    let text = text_of(record);
    let between = |open: &str, close: &str| {
        let start = text.find(open)? + open.len();
        let end = start + text[start..].find(close)?;
        Some(text[start..end].trim().to_string())
    };
    let shown = if let Some(command) = between("<command-name>", "</command-name>") {
        match between("<command-args>", "</command-args>") {
            Some(args) if !args.is_empty() => format!("{command} {args}"),
            _ => command,
        }
    } else if let Some(command) = between("<bash-input>", "</bash-input>") {
        format!("! {command}")
    } else if text.starts_with("<task-notification>") {
        between("<summary>", "</summary>").unwrap_or_else(|| "A background task finished".into())
    } else {
        text.trim().to_string()
    };
    shorten(&shown, PROMPT_CHARS)
}

fn shorten(text: &str, max: usize) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    match one_line.char_indices().nth(max) {
        Some((cut, _)) => format!("{}…", &one_line[..cut]),
        None => one_line,
    }
}

/// A message's size in tokens: its text's is estimated; a reply's and an
/// image's are known.
#[derive(Debug, Default, Clone, Copy)]
struct Size {
    estimated: u64,
    exact: u64,
}

/// A message's size, counting only what's sent. A reply's is its output
/// tokens, which count its thinking too (the transcript leaves the thinking
/// out). One reply is spread over several records that share its id, so it's
/// counted on the first.
fn size(record: &Value, counted: &mut HashSet<String>) -> Size {
    let message = &record["message"];
    let output = message["usage"]["output_tokens"].as_u64();
    match (record["type"].as_str(), output, message["id"].as_str()) {
        (Some("assistant"), Some(output), Some(id)) => Size {
            exact: if counted.insert(id.to_string()) {
                output
            } else {
                0
            },
            estimated: 0,
        },
        (Some("user" | "assistant"), _, _) => {
            let (chars, images) = content_size(&message["content"]);
            Size {
                estimated: tokens(chars),
                exact: images,
            }
        }
        // Attachments are sent as their rendered text; the rest is Claude
        // Code's own bookkeeping.
        (Some("attachment"), _, _) => Size {
            estimated: match &record["rendered"] {
                Value::Null => 0,
                Value::String(text) => tokens(text.chars().count()),
                rendered => tokens(rendered.to_string().chars().count()),
            },
            exact: 0,
        },
        _ => Size::default(),
    }
}

/// The characters of text in some message content, and its images' tokens.
fn content_size(content: &Value) -> (usize, u64) {
    match content {
        Value::String(text) => (text.chars().count(), 0),
        Value::Array(blocks) => blocks.iter().fold((0, 0), |(chars, images), block| {
            let (c, i) = block_size(block);
            (chars + c, images + i)
        }),
        _ => (0, 0),
    }
}

fn block_size(block: &Value) -> (usize, u64) {
    let text = |key: &str| block[key].as_str().map_or(0, |t| t.chars().count());
    match block["type"].as_str() {
        Some("text") => (text("text"), 0),
        Some("thinking") => (text("thinking"), 0),
        Some("redacted_thinking") => (text("data"), 0),
        Some("tool_use") => (text("name") + block["input"].to_string().chars().count(), 0),
        Some("tool_result") => content_size(&block["content"]),
        Some("image") => (0, image_tokens(block)),
        _ => (block.to_string().chars().count(), 0),
    }
}

fn tokens(chars: usize) -> u64 {
    chars.div_ceil(4) as u64
}

/// An image's tokens: about one per 750 pixels, after the API shrinks it to at
/// most 2576 pixels on its long side and 3.75 megapixels (current models).
fn image_tokens(block: &Value) -> u64 {
    let Some((width, height)) = block["source"]["data"].as_str().and_then(image_size) else {
        return MAX_IMAGE_TOKENS;
    };
    let (w, h) = (width as f64, height as f64);
    let scale = (2576.0 / w.max(h))
        .min((3_750_000.0 / (w * h)).sqrt())
        .min(1.0);
    ((w * scale * h * scale / 750.0).round() as u64).min(MAX_IMAGE_TOKENS)
}

/// A PNG's or JPEG's width and height, from the start of its base64 data.
fn image_size(data: &str) -> Option<(u32, u32)> {
    // Enough to reach a JPEG's frame header past its metadata; a multiple of 4.
    let prefix = &data[..data.len().min(65_536)];
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&prefix[..prefix.len() / 4 * 4])
        .ok()?;
    let be16 = |at: usize| Some(u16::from_be_bytes([*bytes.get(at)?, *bytes.get(at + 1)?]));
    if bytes.starts_with(b"\x89PNG") {
        let be32 = |at: usize| Some(u32::from_be_bytes(bytes.get(at..at + 4)?.try_into().ok()?));
        return Some((be32(16)?, be32(20)?));
    }
    if bytes.starts_with(&[0xFF, 0xD8]) {
        let mut at = 2;
        while bytes.get(at) == Some(&0xFF) {
            let marker = *bytes.get(at + 1)?;
            let is_frame = (0xC0..=0xCF).contains(&marker) && ![0xC4, 0xC8, 0xCC].contains(&marker);
            if is_frame {
                return Some((be16(at + 7)? as u32, be16(at + 5)? as u32));
            }
            at += 2 + be16(at + 2)? as usize;
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn user(uuid: &str, parent: Option<&str>, content: Value) -> Value {
        json!({"type": "user", "uuid": uuid, "parentUuid": parent, "message": {"role": "user", "content": content}})
    }

    fn reply(uuid: &str, parent: &str, id: &str, content: Value, measured: u64) -> Value {
        json!({"type": "assistant", "uuid": uuid, "parentUuid": parent, "message": {
            "id": id, "model": "claude-opus-5-5", "role": "assistant", "content": content,
            "usage": {"input_tokens": 2, "cache_read_input_tokens": measured - 2, "cache_creation_input_tokens": 0}
        }})
    }

    fn tool_use(id: &str, name: &str, input: Value) -> Value {
        json!([{"type": "tool_use", "id": id, "name": name, "input": input}])
    }

    fn tool_result(id: &str, text: &str) -> Value {
        json!([{"type": "tool_result", "tool_use_id": id, "content": text}])
    }

    #[test]
    fn groups_the_live_chain_into_turns_with_their_tool_results() {
        let big = "x".repeat(4000); // ~1000 tokens
        let records = vec![
            json!({"type": "mode", "mode": "normal"}),
            user("p1", None, json!("Read the README")),
            json!({"type": "attachment", "uuid": "a1", "parentUuid": "p1", "rendered": "y".repeat(400)}),
            reply(
                "r1",
                "a1",
                "m1",
                tool_use("t1", "Read", json!({"file_path": "C:\\app\\README.md"})),
                10_000,
            ),
            // A branch left behind (a rewind) isn't part of the chain.
            user("old", Some("r1"), json!("never mind")),
            user("u1", Some("r1"), tool_result("t1", &big)),
            reply(
                "r2",
                "u1",
                "m2",
                json!([{"type": "text", "text": "Done."}]),
                11_121,
            ),
            json!({"type": "system", "uuid": "s1", "parentUuid": "r2", "subtype": "turn_duration"}),
            user(
                "p2",
                Some("s1"),
                json!("<command-name>/hello</command-name>\n<command-args>world</command-args>"),
            ),
        ];

        let context = from_records(&records).unwrap();
        assert_eq!(context.turns.len(), 2);
        let first = &context.turns[0];
        assert_eq!(first.id, "p1");
        assert_eq!(first.prompt.as_deref(), Some("Read the README"));
        assert_eq!(first.results.len(), 1);
        let result = &first.results[0];
        assert_eq!(
            (result.tool.as_str(), result.label.as_str()),
            ("Read", "C:\\app\\README.md")
        );
        assert!(!result.image);
        assert_eq!(context.turns[1].prompt.as_deref(), Some("/hello world"));

        // The first request fixes what's outside the messages; the second
        // scales the estimates to its count, which makes the result ~1100.
        assert_eq!(context.measured, Some(11_121));
        assert!(!context.compacted);
        assert_eq!(context.model.as_deref(), Some("claude-opus-5-5"));
        assert_eq!(context.window, Some(1_000_000));
        assert_eq!(context_window("claude-haiku-4-5"), Some(200_000));
        assert_eq!(context_window("claude-unknown"), None);
        let messages_before_r1 = tokens("Read the README".len()) + 100;
        assert_eq!(context.fixed, 10_000 - messages_before_r1);
        assert!((1095..=1105).contains(&result.tokens), "{}", result.tokens);
    }

    #[test]
    fn a_reply_counts_its_output_tokens_once_thinking_included() {
        // One reply in two records: hidden thinking, then text.
        let part = |uuid: &str, parent: &str, block: Value| {
            json!({"type": "assistant", "uuid": uuid, "parentUuid": parent, "message": {
                "id": "m1", "role": "assistant", "content": [block],
                "usage": {"input_tokens": 1000, "output_tokens": 500,
                          "output_tokens_details": {"thinking_tokens": 300}}
            }})
        };
        let records = vec![
            user("p1", None, json!("hello")),
            part("r1a", "p1", json!({"type": "thinking", "thinking": ""})),
            part("r1b", "r1a", json!({"type": "text", "text": "hi"})),
            user("p2", Some("r1b"), json!("x".repeat(400))),
            reply(
                "r2",
                "p2",
                "m2",
                json!([{"type": "text", "text": "ok"}]),
                1600,
            ),
        ];
        let context = from_records(&records).unwrap();
        // The reply is exactly 500; the estimates then fit the second request
        // without scaling.
        assert_eq!(context.fixed, 1000 - tokens("hello".len()));
        assert_eq!(context.turns[0].tokens, tokens("hello".len()) + 500);
        assert_eq!(context.turns[1].tokens, 100 + tokens("ok".len()));
        // 300 of the reply's 500 are thinking, counted once though two records carry it.
        assert_eq!(context.turns[0].thinking, 300);
        assert_eq!(context.turns[1].thinking, 0);
    }

    #[test]
    fn a_compacted_conversation_starts_at_its_summary_with_preserved_messages_after_it() {
        let records = vec![
            user("q1", None, json!("before the compaction")),
            reply(
                "kept",
                "q1",
                "m0",
                json!([{"type": "text", "text": "kept verbatim"}]),
                5000,
            ),
            json!({"type": "system", "subtype": "compact_boundary", "uuid": "b", "parentUuid": null,
                   "compactMetadata": {"preservedSegment": {"headUuid": "kept", "anchorUuid": "sum", "tailUuid": "kept"}}}),
            json!({"type": "user", "uuid": "sum", "parentUuid": "b", "isCompactSummary": true,
                   "message": {"role": "user", "content": "The summary."}}),
            user("p1", Some("sum"), json!("next")),
            reply(
                "r1",
                "p1",
                "m1",
                json!([{"type": "text", "text": "ok"}]),
                3000,
            ),
        ];
        let chain: Vec<&str> = live_chain(&records)
            .unwrap()
            .0
            .iter()
            .map(|r| r["uuid"].as_str().unwrap())
            .collect();
        assert_eq!(chain, ["sum", "kept", "p1", "r1"]);

        // The kept reply's usage was measured before the compaction: only the
        // new reply counts.
        let context = from_records(&records).unwrap();
        assert_eq!(context.measured, Some(3000));
        let sent_before_r1 = ["The summary.", "kept verbatim", "next"]
            .map(|text| tokens(text.len()))
            .iter()
            .sum::<u64>();
        assert_eq!(context.fixed, 3000 - sent_before_r1);
        assert!(context.compacted);
        assert_eq!(context.turns.len(), 2);
        assert_eq!(context.turns[0].prompt, None);
        assert_eq!(context.turns[1].prompt.as_deref(), Some("next"));
    }

    #[test]
    fn refuses_a_compaction_it_cant_follow() {
        let records = vec![
            json!({"type": "system", "subtype": "compact_boundary", "uuid": "b", "parentUuid": null,
                   "compactMetadata": {"preservedSegment": {"headUuid": "gone", "anchorUuid": "sum", "tailUuid": "gone"}}}),
            json!({"type": "user", "uuid": "sum", "parentUuid": "b", "isCompactSummary": true,
                   "message": {"role": "user", "content": "The summary."}}),
        ];
        assert!(from_records(&records).is_err());
    }

    #[test]
    fn sizes_images_from_their_dimensions() {
        let png = |w: u32, h: u32| {
            let mut bytes = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR".to_vec();
            bytes.extend(w.to_be_bytes());
            bytes.extend(h.to_be_bytes());
            bytes.extend([8, 6, 0, 0, 0]);
            base64::engine::general_purpose::STANDARD.encode(bytes)
        };
        let image =
            |data: String| json!({"type": "image", "source": {"type": "base64", "data": data}});
        assert_eq!(image_size(&png(1920, 1080)), Some((1920, 1080)));
        // Images cost what they hold, up to the size the API shrinks them to.
        assert_eq!(image_tokens(&image(png(300, 250))), 100);
        assert_eq!(image_tokens(&image(png(1920, 1080))), 2765);
        assert_eq!(image_tokens(&image(png(5000, 4000))), MAX_IMAGE_TOKENS);
        assert_eq!(
            image_tokens(&image("not an image".into())),
            MAX_IMAGE_TOKENS
        );

        let jpeg = base64::engine::general_purpose::STANDARD.encode([
            0xFF, 0xD8, 0xFF, 0xE0, 0, 4, 0, 0, // an APP0 segment to skip
            0xFF, 0xC0, 0, 11, 8, 0x01, 0xE0, 0x02, 0x80, 3, 0, 0, 0,
        ]);
        assert_eq!(image_size(&jpeg), Some((640, 480)));
    }

    #[test]
    fn a_turn_starts_only_at_a_prompt_the_user_wrote() {
        let caveat = json!({"type": "user", "uuid": "c", "isMeta": true,
                            "message": {"role": "user", "content": "<local-command-caveat>…"}});
        assert!(!is_prompt(&caveat));
        assert!(!is_prompt(&user("t", None, tool_result("t1", "ok"))));
        assert!(is_prompt(&user(
            "p",
            None,
            json!([{"type": "text", "text": "hi"}])
        )));
        // A command's output belongs to the command's turn.
        let output = json!("<local-command-stdout>Compacted</local-command-stdout>");
        assert!(!is_prompt(&user("o", None, output)));

        let shown = |content: &str| prompt_text(&user("p", None, json!(content)));
        assert_eq!(shown("<bash-input>git status</bash-input>"), "! git status");
        assert_eq!(
            shown("<task-notification> <summary>Build finished</summary> </task-notification>"),
            "Build finished"
        );
        assert_eq!(shorten(&"word ".repeat(100), 12), "word word wo…");
    }
}
