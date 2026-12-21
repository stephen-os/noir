//! Trimming a conversation (#32): a copy of what it sends the model, without
//! the turns and tool results you pick, saved beside it as a new conversation.
//! The original is never touched.
//!
//! The copy is the live chain (`domain/context`) written as one straight line:
//! new uuids, each message's parent the one before it, and the new session id.
//! Thinking is dropped from the first changed turn on: the API binds a thinking
//! block to everything before it and refuses one whose history was edited. The
//! context Claude Code attaches to set up a conversation (CLAUDE.md, skills,
//! tools) stays even from a turn left out, since Claude Code would only attach
//! it again.
//! Replies keep their output tokens but not what their requests measured, which
//! was the original's context, not the copy's.

use std::collections::{HashMap, HashSet};
use std::fs::{self, OpenOptions};
use std::hash::{DefaultHasher, Hash, Hasher};
use std::io::Write;
use std::ops::Range;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use serde_json::Value;

use crate::domain::context::{self, blocks, live_chain, turn_ranges};
use crate::domain::projects::titles;

/// What to leave out of the copy.
#[derive(Debug, Default, Deserialize, specta::Type)]
pub struct Trim {
    /// Tool results to empty, by tool call id. The call stays, and its result
    /// becomes a short note saying it was removed.
    pub empty_results: Vec<String>,
    /// Turns to leave out, by id.
    pub remove_turns: Vec<String>,
    /// Leave out every turn before this one.
    pub start_from: Option<String>,
}

/// What an emptied tool result says instead.
const EMPTIED: &str = "[This tool result was removed with noir to save context.]";

/// Writes the trimmed copy of the transcript at `source` beside it as
/// `<new_id>.jsonl`, named `title`, then reads it back to check it. Returns its
/// path. Nothing is left behind if the check fails.
pub fn write_copy(
    source: &Path,
    trim: &Trim,
    new_id: &str,
    title: &str,
) -> Result<PathBuf, String> {
    let records = context::read_records(source)?;
    let copy = trimmed(&records, trim, new_id)?;
    let path = source.with_file_name(format!("{new_id}.jsonl"));
    let text: String = copy.iter().map(|record| format!("{record}\n")).collect();
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .and_then(|mut file| file.write_all(text.as_bytes()))
        .map_err(|e| format!("Couldn't write {}: {e}", path.display()))?;
    let checked = titles::rename(&path, new_id, title).and_then(|()| check(&path, copy.len()));
    if let Err(e) = checked {
        let _ = fs::remove_file(&path);
        return Err(e);
    }
    Ok(path)
}

/// The copy must read back as one chain of every message written, with the
/// context it was meant to have.
fn check(path: &Path, messages: usize) -> Result<(), String> {
    let records = context::read_records(path)?;
    let (chain, _) = live_chain(&records)?;
    if chain.len() != messages {
        return Err(format!(
            "The trimmed copy read back as {} messages, not {messages}",
            chain.len()
        ));
    }
    context::read(path).map(|_| ())
}

/// The copy's records: the turns kept, with their emptied results and without
/// the thinking that can't be kept, relinked under `new_id`.
fn trimmed(records: &[Value], trim: &Trim, new_id: &str) -> Result<Vec<Value>, String> {
    let (chain, _) = live_chain(records)?;
    let turns = turn_ranges(&chain);
    let id_of = |range: &Range<usize>| chain[range.start]["uuid"].as_str().unwrap_or_default();
    let turn = |id: &str| {
        turns
            .iter()
            .position(|range| id_of(range) == id)
            .ok_or_else(|| "That turn isn't in this conversation any more".to_string())
    };

    let first = trim
        .start_from
        .as_deref()
        .map(turn)
        .transpose()?
        .unwrap_or(0);
    let removed: HashSet<usize> = trim
        .remove_turns
        .iter()
        .map(|id| turn(id))
        .collect::<Result<_, _>>()?;
    let emptied: HashSet<&str> = trim.empty_results.iter().map(String::as_str).collect();
    let result_turns: HashMap<&str, usize> = turns
        .iter()
        .enumerate()
        .flat_map(|(t, range)| chain[range.clone()].iter().map(move |r| (t, r)))
        .flat_map(|(t, record)| result_ids(record).map(move |id| (id, t)))
        .collect();
    let emptied_turns = emptied
        .iter()
        .map(|id| {
            result_turns
                .get(id)
                .copied()
                .ok_or_else(|| "That tool result isn't in this conversation any more".to_string())
        })
        .collect::<Result<Vec<usize>, String>>()?;

    // The first turn whose history changes: everything after a removed turn,
    // every turn kept after leaving out the start, and a turn with an emptied
    // result.
    let first_change = [
        (first > 0).then_some(first),
        removed.iter().min().map(|&t| t + 1),
        emptied_turns.into_iter().min(),
    ]
    .into_iter()
    .flatten()
    .min()
    .ok_or_else(|| "Pick something to trim first".to_string())?;

    let mut kept: Vec<Value> = Vec::new();
    let mut kept_turns = 0;
    for (t, range) in turns.iter().enumerate() {
        let left_out = t < first || removed.contains(&t);
        kept_turns += usize::from(!left_out);
        for &record in &chain[range.clone()] {
            // What a left-out turn set up stays (CLAUDE.md, the skills and
            // tools on offer): Claude Code would only attach it again.
            if left_out && !context::is_standing(record) {
                continue;
            }
            let mut record = record.clone();
            if t >= first_change && !drop_thinking(&mut record) {
                continue; // a reply that was only thinking
            }
            empty_results(&mut record, &emptied);
            kept.push(record);
        }
    }
    if kept_turns == 0 {
        return Err("That would leave nothing of the conversation".to_string());
    }
    check_tool_pairs(&chain, &kept)?;
    Ok(relink(kept, new_id))
}

/// The ids of the tool results in a message.
fn result_ids(record: &Value) -> impl Iterator<Item = &str> {
    blocks(record)
        .filter(|b| b["type"] == "tool_result")
        .filter_map(|b| b["tool_use_id"].as_str())
}

/// The ids of the tool calls in a message.
fn call_ids(record: &Value) -> impl Iterator<Item = &str> {
    blocks(record)
        .filter(|b| b["type"] == "tool_use")
        .filter_map(|b| b["id"].as_str())
}

/// Takes the thinking out of a reply. False when nothing else is left of it.
fn drop_thinking(record: &mut Value) -> bool {
    if record["type"] != "assistant" {
        return true;
    }
    let Some(content) = content_mut(record) else {
        return true;
    };
    content.retain(|b| !matches!(b["type"].as_str(), Some("thinking" | "redacted_thinking")));
    !content.is_empty()
}

/// Puts the note in place of the emptied results in a message. Claude Code
/// keeps its own copy of a result for its screen (`toolUseResult`), so that
/// goes too.
fn empty_results(record: &mut Value, emptied: &HashSet<&str>) {
    let Some(content) = content_mut(record) else {
        return;
    };
    let mut changed = false;
    for block in content.iter_mut().filter(|b| b["type"] == "tool_result") {
        if emptied.contains(block["tool_use_id"].as_str().unwrap_or_default()) {
            block["content"] = Value::from(EMPTIED);
            changed = true;
        }
    }
    if changed {
        if let Some(record) = record.as_object_mut() {
            record.remove("toolUseResult");
        }
    }
}

/// A message's content blocks, to change. (Indexing with `[]` would add the
/// keys to a record that lacks them.)
fn content_mut(record: &mut Value) -> Option<&mut Vec<Value>> {
    record
        .get_mut("message")?
        .get_mut("content")?
        .as_array_mut()
}

/// A tool call and its result must stay together, or the next request fails.
/// Calls the original left without a result (a turn cut short) don't count.
fn check_tool_pairs(chain: &[&Value], kept: &[Value]) -> Result<(), String> {
    let all_calls: HashSet<&str> = chain.iter().flat_map(|r| call_ids(r)).collect();
    let all_results: HashSet<&str> = chain.iter().flat_map(|r| result_ids(r)).collect();
    let calls: HashSet<&str> = kept.iter().flat_map(call_ids).collect();
    let results: HashSet<&str> = kept.iter().flat_map(result_ids).collect();
    let split = calls
        .iter()
        .any(|id| all_results.contains(id) && !results.contains(id))
        || results
            .iter()
            .any(|id| all_calls.contains(id) && !calls.contains(id));
    if split {
        return Err("That would separate a tool call from its result".to_string());
    }
    Ok(())
}

/// The kept messages as one straight chain under `new_id`, with new uuids.
fn relink(records: Vec<Value>, new_id: &str) -> Vec<Value> {
    let uuids: HashMap<String, String> = records
        .iter()
        .filter_map(|r| r["uuid"].as_str())
        .map(|old| (old.to_string(), derived_uuid(new_id, old)))
        .collect();
    let mut parent = Value::Null;
    records
        .into_iter()
        .map(|mut record| {
            let Some(fields) = record.as_object_mut() else {
                return record;
            };
            let uuid = fields
                .get("uuid")
                .and_then(Value::as_str)
                .and_then(|old| uuids.get(old))
                .cloned()
                .unwrap_or_else(|| derived_uuid(new_id, &parent.to_string()));
            fields.insert("uuid".into(), Value::from(uuid.clone()));
            fields.insert(
                "parentUuid".into(),
                std::mem::replace(&mut parent, Value::from(uuid)),
            );
            fields.insert("sessionId".into(), Value::from(new_id));
            if fields.contains_key("session_id") {
                fields.insert("session_id".into(), Value::from(new_id));
            }
            fields.remove("logicalParentUuid");
            let source = fields
                .get("sourceToolAssistantUUID")
                .and_then(Value::as_str);
            match source.and_then(|old| uuids.get(old)).cloned() {
                Some(new) => {
                    fields.insert("sourceToolAssistantUUID".into(), Value::from(new));
                }
                None => {
                    fields.remove("sourceToolAssistantUUID");
                }
            }
            if let Some(usage) = fields
                .get_mut("message")
                .and_then(|m| m.get_mut("usage"))
                .and_then(Value::as_object_mut)
            {
                forget_input(usage);
            }
            record
        })
        .collect()
}

/// Zeroes what a reply's request measured, keeping its output.
fn forget_input(usage: &mut serde_json::Map<String, Value>) {
    for key in [
        "input_tokens",
        "cache_read_input_tokens",
        "cache_creation_input_tokens",
    ] {
        if usage.contains_key(key) {
            usage.insert(key.into(), Value::from(0));
        }
    }
    if let Some(Value::Object(cache)) = usage.get_mut("cache_creation") {
        cache
            .values_mut()
            .filter(|v| v.is_number())
            .for_each(|v| *v = Value::from(0));
    }
}

/// A uuid for the copy of message `old`: the same each time for the same copy,
/// different for every message and every copy.
fn derived_uuid(new_id: &str, old: &str) -> String {
    let half = |salt: u8| {
        let mut hasher = DefaultHasher::new();
        (new_id, old, salt).hash(&mut hasher);
        hasher.finish()
    };
    // Marked as a random (version 4) uuid, like Claude Code's own.
    let a = (half(0) & 0xffff_ffff_ffff_0fff) | 0x4000;
    let b = (half(1) & 0x3fff_ffff_ffff_ffff) | 0x8000_0000_0000_0000;
    format!(
        "{:08x}-{:04x}-{:04x}-{:04x}-{:012x}",
        a >> 32,
        (a >> 16) & 0xffff,
        a & 0xffff,
        b >> 48,
        b & 0xffff_ffff_ffff
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const NEW_ID: &str = "11111111-2222-4333-8444-555555555555";

    fn user(uuid: &str, parent: Option<&str>, content: Value) -> Value {
        json!({"type": "user", "uuid": uuid, "parentUuid": parent, "sessionId": "old",
               "message": {"role": "user", "content": content}})
    }

    fn reply(uuid: &str, parent: &str, block: Value) -> Value {
        json!({"type": "assistant", "uuid": uuid, "parentUuid": parent, "sessionId": "old",
               "message": {"id": format!("m-{uuid}"), "role": "assistant", "content": [block],
                           "usage": {"input_tokens": 5, "cache_read_input_tokens": 9000,
                                     "cache_creation_input_tokens": 100,
                                     "cache_creation": {"ephemeral_1h_input_tokens": 100},
                                     "output_tokens": 50}}})
    }

    fn thinking() -> Value {
        json!({"type": "thinking", "thinking": "", "signature": "sig"})
    }

    /// Three turns: a and b each call a tool, c only answers. Each reply thinks first.
    fn conversation() -> Vec<Value> {
        let call = |id: &str| json!({"type": "tool_use", "id": id, "name": "Read", "input": {}});
        let result = |id: &str| json!([{"type": "tool_result", "tool_use_id": id, "content": "x".repeat(400)}]);
        let mut result_a = user("ra", Some("ca"), result("t1"));
        result_a["toolUseResult"] = json!({"file": {"content": "x".repeat(400)}});
        result_a["sourceToolAssistantUUID"] = json!("ca");
        vec![
            user("a", None, json!("first")),
            reply("ka", "a", thinking()),
            reply("ca", "ka", call("t1")),
            result_a,
            reply("xa", "ra", json!({"type": "text", "text": "read it"})),
            user("b", Some("xa"), json!("second")),
            json!({"type": "attachment", "uuid": "sb", "parentUuid": "b", "attachment": {"type": "skill_listing"},
                   "rendered": "skills", "sessionId": "old"}),
            json!({"type": "attachment", "uuid": "fb", "parentUuid": "sb", "attachment": {"type": "file"},
                   "rendered": "a file", "sessionId": "old"}),
            reply("kb", "fb", thinking()),
            reply("cb", "kb", call("t2")),
            user("rb", Some("cb"), result("t2")),
            reply("xb", "rb", json!({"type": "text", "text": "read that too"})),
            user("c", Some("xb"), json!("third")),
            reply("kc", "c", thinking()),
            reply("xc", "kc", json!({"type": "text", "text": "done"})),
        ]
    }

    fn trim(empty: &[&str], remove: &[&str], start: Option<&str>) -> Trim {
        Trim {
            empty_results: empty.iter().map(|s| s.to_string()).collect(),
            remove_turns: remove.iter().map(|s| s.to_string()).collect(),
            start_from: start.map(str::to_string),
        }
    }

    /// The copy's messages by what they were: the text of a prompt or reply,
    /// or the kind of block.
    fn shape(copy: &[Value]) -> Vec<String> {
        copy.iter()
            .map(|r| match &r["message"]["content"] {
                Value::String(text) => text.clone(),
                Value::Array(blocks) => blocks
                    .iter()
                    .map(|b| {
                        b["text"]
                            .as_str()
                            .unwrap_or(b["type"].as_str().unwrap())
                            .to_string()
                    })
                    .collect::<Vec<_>>()
                    .join(","),
                _ => r["attachment"]["type"]
                    .as_str()
                    .unwrap_or_default()
                    .to_string(),
            })
            .collect()
    }

    #[test]
    fn removing_a_turn_keeps_the_thinking_before_it_and_drops_it_after() {
        let copy = trimmed(&conversation(), &trim(&[], &["b"], None), NEW_ID).unwrap();
        // b's skill listing stays, its file goes with it.
        assert_eq!(
            shape(&copy),
            [
                "first",
                "thinking",
                "tool_use",
                "tool_result",
                "read it",
                "skill_listing",
                "third",
                "done"
            ]
        );
    }

    #[test]
    fn an_emptied_result_keeps_its_call_and_says_it_was_removed() {
        let copy = trimmed(&conversation(), &trim(&["t2"], &[], None), NEW_ID).unwrap();
        // Turn a is untouched; b and c lose their thinking.
        assert_eq!(
            shape(&copy),
            [
                "first",
                "thinking",
                "tool_use",
                "tool_result",
                "read it",
                "second",
                "skill_listing",
                "file",
                "tool_use",
                "tool_result",
                "read that too",
                "third",
                "done"
            ]
        );
        let result = &copy[9]["message"]["content"][0];
        assert_eq!(result["tool_use_id"], "t2");
        assert_eq!(result["content"], EMPTIED);
        // The untouched result keeps Claude Code's own copy of it.
        assert!(copy[3].get("toolUseResult").is_some());

        let copy = trimmed(&conversation(), &trim(&["t1"], &[], None), NEW_ID).unwrap();
        assert!(copy[2].get("toolUseResult").is_none());
    }

    #[test]
    fn starting_from_a_turn_drops_everything_before_it_and_all_thinking() {
        let copy = trimmed(&conversation(), &trim(&[], &[], Some("c")), NEW_ID).unwrap();
        assert_eq!(shape(&copy), ["skill_listing", "third", "done"]);
    }

    #[test]
    fn the_copy_is_one_chain_under_new_ids() {
        let copy = trimmed(&conversation(), &trim(&[], &["b"], None), NEW_ID).unwrap();
        let originals: HashSet<String> = conversation()
            .iter()
            .map(|r| r["uuid"].as_str().unwrap().to_string())
            .collect();
        let mut seen = HashSet::new();
        for (i, record) in copy.iter().enumerate() {
            let uuid = record["uuid"].as_str().unwrap();
            assert!(
                crate::domain::claude_sessions::is_session_id(uuid),
                "{uuid}"
            );
            assert!(!originals.contains(uuid) && seen.insert(uuid.to_string()));
            let parent = if i == 0 {
                Value::Null
            } else {
                copy[i - 1]["uuid"].clone()
            };
            assert_eq!(record["parentUuid"], parent);
            assert_eq!(record["sessionId"], NEW_ID);
        }
        // A result still points at the reply that called it.
        assert_eq!(copy[3]["sourceToolAssistantUUID"], copy[2]["uuid"]);
        // Replies keep their output but not the original's measurements.
        let usage = &copy[1]["message"]["usage"];
        assert_eq!(usage["output_tokens"], 50);
        assert_eq!(usage["cache_read_input_tokens"], 0);
        assert_eq!(usage["cache_creation"]["ephemeral_1h_input_tokens"], 0);
        // The same trim makes the same copy.
        assert_eq!(
            copy,
            trimmed(&conversation(), &trim(&[], &["b"], None), NEW_ID).unwrap()
        );
    }

    #[test]
    fn refuses_what_it_cant_do() {
        let records = conversation();
        let err = |t: Trim| trimmed(&records, &t, NEW_ID).unwrap_err();
        assert!(err(trim(&[], &[], None)).contains("Pick something"));
        assert!(err(trim(&[], &["gone"], None)).contains("isn't in this conversation"));
        assert!(err(trim(&["gone"], &[], None)).contains("isn't in this conversation"));
        assert!(err(trim(&[], &["a", "b", "c"], None)).contains("nothing"));

        // A prompt that arrived between a call and its result (Claude Code
        // doesn't do that, but if it did): b's call is answered in turn c.
        let mut split = conversation()[..10].to_vec(); // up to b's call
        split.push(user("c", Some("cb"), json!("third")));
        split.push(user(
            "rb",
            Some("c"),
            json!([{"type": "tool_result", "tool_use_id": "t2", "content": "ok"}]),
        ));
        let e = trimmed(&split, &trim(&[], &["c"], None), NEW_ID).unwrap_err();
        assert!(e.contains("separate a tool call"), "{e}");
    }

    #[test]
    fn writes_the_copy_beside_the_original_and_reads_it_back() {
        let tmp = tempfile::TempDir::new().unwrap();
        let source = tmp.path().join("orig.jsonl");
        let text: String = conversation().iter().map(|r| format!("{r}\n")).collect();
        fs::write(&source, &text).unwrap();

        let path = write_copy(
            &source,
            &trim(&["t1"], &["b"], None),
            NEW_ID,
            "Notes (trimmed)",
        )
        .unwrap();
        assert_eq!(path, tmp.path().join(format!("{NEW_ID}.jsonl")));
        assert_eq!(
            fs::read_to_string(&source).unwrap(),
            text,
            "the original is untouched"
        );
        assert_eq!(
            titles::custom_title(&path).as_deref(),
            Some("Notes (trimmed)")
        );
        let context = context::read(&path).unwrap();
        assert_eq!(context.turns.len(), 2);
        // The copy's replies don't claim the original's measurements.
        assert_eq!(context.measured, None);

        // It never writes over a conversation that's already there.
        assert!(write_copy(&source, &trim(&["t1"], &[], None), NEW_ID, "Again").is_err());
    }
}
