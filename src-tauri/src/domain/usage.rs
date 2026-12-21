//! Token and cost usage of Claude Code on this computer. Usage is recorded from the
//! transcripts under ~/.claude/projects into noir's own ledger (`~/.noir/usage.jsonl`),
//! so it still counts after a transcript is deleted (by you, or by Claude Code's
//! `cleanupPeriodDays`). Costs are estimates at API list prices, worked out when
//! reported; a transcript's own `costUSD` wins when present.

use chrono::{DateTime, Local, NaiveDate};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::domain::transcripts;
use crate::infra::paths;

/// One API response's usage as the ledger keeps it: tokens, not cost, so a price
/// added or changed later applies to it too.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
struct LedgerEntry {
    /// `message id:request id`, the same in every transcript the response appears in.
    key: String,
    timestamp: String,
    model: String,
    input_tokens: u64,
    output_tokens: u64,
    cache_creation_tokens: u64,
    cache_read_tokens: u64,
    /// The cost the transcript gave, if it gave one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    cost_usd: Option<f64>,
    session_id: String,
    project_path: String,
}

/// One API response's usage, ready to report.
#[derive(Debug, Clone)]
struct UsageEntry {
    timestamp: String,
    /// The local calendar day it happened on.
    date: NaiveDate,
    model: String,
    input_tokens: u64,
    output_tokens: u64,
    cache_creation_tokens: u64,
    cache_read_tokens: u64,
    cost: f64,
    /// Whether `cost` is known: the transcript gave it, or the model has a price.
    priced: bool,
    session_id: String,
    project_path: String,
}

#[derive(Debug, Serialize, Deserialize, specta::Type)]
pub struct UsageStats {
    total_cost: f64,
    total_tokens: u64,
    total_input_tokens: u64,
    total_output_tokens: u64,
    total_cache_creation_tokens: u64,
    total_cache_read_tokens: u64,
    /// Distinct sessions with usage in the range.
    total_sessions: u64,
    /// The local day of the earliest usage noir has recorded (`YYYY-MM-DD`).
    tracked_since: Option<String>,
    /// Most expensive first.
    by_model: Vec<ModelUsage>,
    /// Newest day first.
    by_date: Vec<DailyUsage>,
    /// Most expensive first.
    by_project: Vec<ProjectUsage>,
}

#[derive(Debug, Serialize, Deserialize, specta::Type)]
pub struct ModelUsage {
    model: String,
    total_cost: f64,
    /// False when noir has no price for the model, so its cost isn't known.
    priced: bool,
    total_tokens: u64,
    input_tokens: u64,
    output_tokens: u64,
    cache_creation_tokens: u64,
    cache_read_tokens: u64,
    session_count: u64,
}

#[derive(Debug, Serialize, Deserialize, specta::Type)]
pub struct DailyUsage {
    /// The local day, `YYYY-MM-DD`.
    date: String,
    total_cost: f64,
    total_tokens: u64,
    models_used: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, specta::Type)]
pub struct ProjectUsage {
    project_path: String,
    project_name: String,
    total_cost: f64,
    total_tokens: u64,
    session_count: u64,
    last_used: String,
}

/// US dollars per million tokens. Cache writes are priced at the 5-minute rate:
/// transcripts don't say which cache a write went to, and 5 minutes is the default.
#[derive(Debug, Clone, Copy, PartialEq)]
struct Price {
    input: f64,
    cache_write: f64,
    cache_read: f64,
    output: f64,
}

const fn price(input: f64, cache_write: f64, cache_read: f64, output: f64) -> Price {
    Price {
        input,
        cache_write,
        cache_read,
        output,
    }
}

/// List prices from https://platform.claude.com/docs/en/about-claude/pricing
/// (checked 2026-12-13), matched against the model id's segments. More specific
/// ids come first: `opus-4-5` before `opus-4`.
const PRICES: &[(&str, Price)] = &[
    ("fable-5-2", price(8.0, 10.0, 0.20, 40.0)),
    ("mythos-5-2", price(8.0, 10.0, 0.20, 40.0)),
    ("fable-5-1", price(10.0, 12.5, 0.25, 50.0)),
    ("mythos-5-1", price(10.0, 12.5, 0.25, 50.0)),
    ("fable-5", price(10.0, 12.5, 1.0, 50.0)),
    ("mythos-5", price(10.0, 12.5, 1.0, 50.0)),
    ("opus-5-5", price(4.0, 5.0, 0.20, 20.0)),
    ("opus-5", price(5.0, 6.25, 0.50, 25.0)),
    ("opus-4-8", price(5.0, 6.25, 0.50, 25.0)),
    ("opus-4-7", price(5.0, 6.25, 0.50, 25.0)),
    ("opus-4-6", price(5.0, 6.25, 0.50, 25.0)),
    ("opus-4-5", price(5.0, 6.25, 0.50, 25.0)),
    ("opus-4-1", price(15.0, 18.75, 1.50, 75.0)),
    ("opus-4", price(15.0, 18.75, 1.50, 75.0)),
    ("sonnet-5-5", price(2.0, 2.5, 0.10, 10.0)),
    ("sonnet-5", price(2.0, 2.5, 0.20, 10.0)),
    ("sonnet-4", price(3.0, 3.75, 0.30, 15.0)),
    ("haiku-5-5", price(0.10, 0.125, 0.01, 0.50)),
    ("haiku-4-5", price(1.0, 1.25, 0.10, 5.0)),
];

/// Claude Haiku 5.5 for prompts over 100,000 tokens.
const HAIKU_5_5_LONG: Price = price(0.50, 0.625, 0.05, 2.50);

/// Whether `pattern`'s segments appear whole in the model id, so `fable-5-2`
/// doesn't match a dated `claude-fable-5-20260101`.
fn id_has(model: &str, pattern: &str) -> bool {
    let segments: Vec<&str> = model.split(['-', '[']).collect();
    let wanted: Vec<&str> = pattern.split('-').collect();
    segments.windows(wanted.len()).any(|w| w == wanted)
}

/// The price for a model and prompt size, if noir knows it.
fn price_for(model: &str, prompt_tokens: u64) -> Option<Price> {
    let (pattern, price) = PRICES.iter().find(|(pattern, _)| id_has(model, pattern))?;
    Some(if *pattern == "haiku-5-5" && prompt_tokens > 100_000 {
        HAIKU_5_5_LONG
    } else {
        *price
    })
}

/// What a model charges for a prompt's tokens, in US dollars per million: fresh
/// input and cache reads. A 1-hour cache write costs twice the input price.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, specta::Type)]
pub struct PromptPrices {
    pub input: f64,
    pub cache_read: f64,
}

/// A model's prompt prices for a prompt of `prompt_tokens`, if noir knows them.
pub fn prompt_prices(model: &str, prompt_tokens: u64) -> Option<PromptPrices> {
    price_for(model, prompt_tokens).map(|p| PromptPrices {
        input: p.input,
        cache_read: p.cache_read,
    })
}

/// What one response cost, or None for a model without a known price.
fn cost_of(model: &str, input: u64, output: u64, cache_write: u64, cache_read: u64) -> Option<f64> {
    let p = price_for(model, input + cache_write + cache_read)?;
    let dollars = |tokens: u64, per_million: f64| tokens as f64 * per_million / 1_000_000.0;
    Some(
        dollars(input, p.input)
            + dollars(output, p.output)
            + dollars(cache_write, p.cache_write)
            + dollars(cache_read, p.cache_read),
    )
}

#[derive(Debug, Deserialize)]
struct JsonlEntry {
    timestamp: String,
    message: Option<MessageData>,
    #[serde(rename = "sessionId")]
    session_id: Option<String>,
    #[serde(rename = "requestId")]
    request_id: Option<String>,
    #[serde(rename = "costUSD")]
    cost_usd: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct MessageData {
    id: Option<String>,
    model: Option<String>,
    usage: Option<UsageData>,
}

#[derive(Debug, Deserialize)]
struct UsageData {
    input_tokens: Option<u64>,
    output_tokens: Option<u64>,
    cache_creation_input_tokens: Option<u64>,
    cache_read_input_tokens: Option<u64>,
}

fn parse_jsonl_file(
    path: &Path,
    encoded_project_name: &str,
    processed_hashes: &mut HashSet<String>,
) -> Vec<LedgerEntry> {
    let mut entries = Vec::new();
    let mut actual_project_path: Option<String> = None;
    let Ok(content) = fs::read_to_string(path) else {
        return entries;
    };
    // A transcript is named after its session.
    let file_session = path
        .file_stem()
        .and_then(|n| n.to_str())
        .unwrap_or("unknown")
        .to_string();

    for line in content.lines().filter(|l| !l.trim().is_empty()) {
        let Ok(json_value) = serde_json::from_str::<serde_json::Value>(line) else {
            continue;
        };
        if actual_project_path.is_none() {
            if let Some(cwd) = json_value.get("cwd").and_then(|v| v.as_str()) {
                actual_project_path = Some(cwd.to_string());
            }
        }
        let Ok(entry) = serde_json::from_value::<JsonlEntry>(json_value) else {
            continue;
        };
        let Some(message) = &entry.message else {
            continue;
        };
        let Some(usage) = &message.usage else {
            continue;
        };
        let input = usage.input_tokens.unwrap_or(0);
        let output = usage.output_tokens.unwrap_or(0);
        let cache_write = usage.cache_creation_input_tokens.unwrap_or(0);
        let cache_read = usage.cache_read_input_tokens.unwrap_or(0);
        if input + output + cache_write + cache_read == 0 {
            continue;
        }
        if DateTime::parse_from_rfc3339(&entry.timestamp).is_err() {
            continue;
        }
        let session_id = entry.session_id.unwrap_or_else(|| file_session.clone());
        let key = match (&message.id, &entry.request_id) {
            (Some(msg_id), Some(req_id)) => format!("{msg_id}:{req_id}"),
            _ => format!("{session_id}:{}", entry.timestamp),
        };
        // The same response can appear in more than one transcript (resumed sessions).
        if !processed_hashes.insert(key.clone()) {
            continue;
        }
        entries.push(LedgerEntry {
            key,
            timestamp: entry.timestamp,
            model: message
                .model
                .clone()
                .unwrap_or_else(|| "unknown".to_string()),
            input_tokens: input,
            output_tokens: output,
            cache_creation_tokens: cache_write,
            cache_read_tokens: cache_read,
            cost_usd: entry.cost_usd,
            session_id,
            project_path: actual_project_path
                .clone()
                .unwrap_or_else(|| encoded_project_name.to_string()),
        });
    }
    entries
}

/// A ledger entry priced and dated for reporting; None if its timestamp can't be read.
fn to_usage(e: &LedgerEntry) -> Option<UsageEntry> {
    let when = DateTime::parse_from_rfc3339(&e.timestamp).ok()?;
    let cost = e.cost_usd.or_else(|| {
        cost_of(
            &e.model,
            e.input_tokens,
            e.output_tokens,
            e.cache_creation_tokens,
            e.cache_read_tokens,
        )
    });
    Some(UsageEntry {
        timestamp: e.timestamp.clone(),
        date: when.with_timezone(&Local).date_naive(),
        model: e.model.clone(),
        input_tokens: e.input_tokens,
        output_tokens: e.output_tokens,
        cache_creation_tokens: e.cache_creation_tokens,
        cache_read_tokens: e.cache_read_tokens,
        cost: cost.unwrap_or(0.0),
        priced: cost.is_some(),
        session_id: e.session_id.clone(),
        project_path: e.project_path.clone(),
    })
}

/// One reader or writer of the ledger at a time, so a response is never added twice.
static LEDGER_LOCK: Mutex<()> = Mutex::new(());

/// The ledger's entries, each response once; lines that can't be read are skipped.
/// A missing ledger is empty, but any other read error is returned: treating it as
/// empty would add every transcript's usage to the ledger a second time.
fn read_ledger(path: &Path) -> std::io::Result<Vec<LedgerEntry>> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e),
    };
    let mut seen = HashSet::new();
    Ok(String::from_utf8_lossy(&bytes)
        .lines()
        .filter_map(|line| serde_json::from_str::<LedgerEntry>(line).ok())
        .filter(|e| seen.insert(e.key.clone()))
        .collect())
}

fn append_to_ledger(path: &Path, entries: &[LedgerEntry]) -> std::io::Result<()> {
    if entries.is_empty() {
        return Ok(());
    }
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let mut text = String::new();
    for entry in entries {
        text.push_str(&serde_json::to_string(entry).map_err(std::io::Error::other)?);
        text.push('\n');
    }
    fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)?
        .write_all(text.as_bytes())
}

/// Adds what the transcripts in `claude_dir` have that the ledger doesn't, and
/// returns the whole ledger. Fails when the ledger can't be read or added to.
fn record_in(ledger: &Path, claude_dir: &Path) -> Result<Vec<LedgerEntry>, String> {
    let _lock = LEDGER_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let failed = |e: std::io::Error| format!("Usage ledger {}: {e}", ledger.display());
    let mut entries = read_ledger(ledger).map_err(failed)?;
    let known: HashSet<String> = entries.iter().map(|e| e.key.clone()).collect();
    let new: Vec<LedgerEntry> = get_all_usage_entries(claude_dir)
        .into_iter()
        .filter(|e| !known.contains(&e.key))
        .collect();
    append_to_ledger(ledger, &new).map_err(failed)?;
    entries.extend(new);
    Ok(entries)
}

/// Records the usage in Claude Code's transcripts that the ledger doesn't have yet.
/// Done before a transcript is deleted, and at startup, so its usage still counts.
pub fn record() -> Result<(), String> {
    record_in(&paths::noir_usage_ledger()?, &paths::claude_dir()?).map(|_| ())
}

fn get_earliest_timestamp(path: &Path) -> Option<String> {
    let content = fs::read_to_string(path).ok()?;
    content
        .lines()
        .filter_map(|line| serde_json::from_str::<serde_json::Value>(line).ok())
        .filter_map(|v| v.get("timestamp")?.as_str().map(str::to_string))
        .min()
}

fn get_all_usage_entries(claude_path: &Path) -> Vec<LedgerEntry> {
    let mut all_entries = Vec::new();
    let mut processed_hashes = HashSet::new();
    let projects_dir = claude_path.join("projects");

    let mut files_to_process: Vec<(PathBuf, String)> = Vec::new();
    if let Ok(projects) = transcripts::project_dirs(&projects_dir) {
        for (project_name, project_dir) in projects {
            // Recursively: subagents' transcripts sit in folders under the project's.
            walkdir::WalkDir::new(project_dir)
                .into_iter()
                .filter_map(Result::ok)
                .filter(|e| e.path().extension().and_then(|s| s.to_str()) == Some("jsonl"))
                .for_each(|entry| {
                    files_to_process.push((entry.path().to_path_buf(), project_name.clone()));
                });
        }
    }

    // Oldest transcript first, so deduplication keeps each response's first appearance.
    files_to_process.sort_by_cached_key(|(path, _)| get_earliest_timestamp(path));
    for (path, project_name) in files_to_process {
        all_entries.extend(parse_jsonl_file(
            &path,
            &project_name,
            &mut processed_hashes,
        ));
    }
    all_entries
}

/// Usage between two local days (inclusive, `YYYY-MM-DD`); open-ended when omitted.
pub fn stats(from: Option<String>, to: Option<String>) -> Result<UsageStats, String> {
    let day = |s: Option<String>| -> Result<Option<NaiveDate>, String> {
        s.map(|s| {
            NaiveDate::parse_from_str(&s, "%Y-%m-%d").map_err(|e| format!("Invalid date {s}: {e}"))
        })
        .transpose()
    };
    let (from, to) = (day(from)?, day(to)?);
    let recorded: Vec<UsageEntry> = record_in(&paths::noir_usage_ledger()?, &paths::claude_dir()?)?
        .iter()
        .filter_map(to_usage)
        .collect();
    let tracked_since = recorded.iter().map(|e| e.date).min();
    let in_range: Vec<UsageEntry> = recorded
        .into_iter()
        .filter(|e| from.is_none_or(|f| e.date >= f) && to.is_none_or(|t| e.date <= t))
        .collect();
    let mut stats = aggregate(&in_range);
    stats.tracked_since = tracked_since.map(|d| d.format("%Y-%m-%d").to_string());
    Ok(stats)
}

/// The last segment of a Windows or POSIX path.
fn folder_name(path: &str) -> String {
    path.trim_end_matches(['/', '\\'])
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(path)
        .to_string()
}

fn aggregate(entries: &[UsageEntry]) -> UsageStats {
    struct Group<'a> {
        cost: f64,
        priced: bool,
        input: u64,
        output: u64,
        cache_write: u64,
        cache_read: u64,
        sessions: HashSet<&'a str>,
        models: Vec<String>,
        last_used: &'a str,
    }
    impl<'a> Group<'a> {
        fn new() -> Self {
            Group {
                cost: 0.0,
                priced: true,
                input: 0,
                output: 0,
                cache_write: 0,
                cache_read: 0,
                sessions: HashSet::new(),
                models: Vec::new(),
                last_used: "",
            }
        }
        fn add(&mut self, e: &'a UsageEntry) {
            self.cost += e.cost;
            self.priced &= e.priced;
            self.input += e.input_tokens;
            self.output += e.output_tokens;
            self.cache_write += e.cache_creation_tokens;
            self.cache_read += e.cache_read_tokens;
            self.sessions.insert(&e.session_id);
            if !self.models.contains(&e.model) {
                self.models.push(e.model.clone());
            }
            self.last_used = self.last_used.max(&e.timestamp);
        }
        fn tokens(&self) -> u64 {
            self.input + self.output + self.cache_write + self.cache_read
        }
    }

    let mut total = Group::new();
    let mut models: HashMap<&str, Group> = HashMap::new();
    let mut days: HashMap<NaiveDate, Group> = HashMap::new();
    let mut projects: HashMap<&str, Group> = HashMap::new();
    for e in entries {
        total.add(e);
        models.entry(&e.model).or_insert_with(Group::new).add(e);
        days.entry(e.date).or_insert_with(Group::new).add(e);
        projects
            .entry(&e.project_path)
            .or_insert_with(Group::new)
            .add(e);
    }

    let by_cost = |a: f64, b: f64| b.total_cmp(&a);
    let mut by_model: Vec<ModelUsage> = models
        .into_iter()
        .map(|(model, g)| ModelUsage {
            model: model.to_string(),
            total_cost: g.cost,
            priced: g.priced,
            total_tokens: g.tokens(),
            input_tokens: g.input,
            output_tokens: g.output,
            cache_creation_tokens: g.cache_write,
            cache_read_tokens: g.cache_read,
            session_count: g.sessions.len() as u64,
        })
        .collect();
    by_model.sort_by(|a, b| by_cost(a.total_cost, b.total_cost));

    let mut by_date: Vec<DailyUsage> = days
        .into_iter()
        .map(|(date, g)| DailyUsage {
            date: date.format("%Y-%m-%d").to_string(),
            total_cost: g.cost,
            total_tokens: g.tokens(),
            models_used: g.models,
        })
        .collect();
    by_date.sort_by(|a, b| b.date.cmp(&a.date));

    let mut by_project: Vec<ProjectUsage> = projects
        .into_iter()
        .map(|(path, g)| ProjectUsage {
            project_path: path.to_string(),
            project_name: folder_name(path),
            total_cost: g.cost,
            total_tokens: g.tokens(),
            session_count: g.sessions.len() as u64,
            last_used: g.last_used.to_string(),
        })
        .collect();
    by_project.sort_by(|a, b| by_cost(a.total_cost, b.total_cost));

    UsageStats {
        total_cost: total.cost,
        total_tokens: total.tokens(),
        total_input_tokens: total.input,
        total_output_tokens: total.output,
        total_cache_creation_tokens: total.cache_write,
        total_cache_read_tokens: total.cache_read,
        total_sessions: total.sessions.len() as u64,
        tracked_since: None,
        by_model,
        by_date,
        by_project,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: f64, b: f64) -> bool {
        (a - b).abs() < 1e-9
    }

    #[test]
    fn prices_current_and_older_models() {
        let million = 1_000_000;
        // Opus 5.5: $4 in, $20 out.
        assert!(close(
            cost_of("claude-opus-5-5", million, million, 0, 0).unwrap(),
            24.0
        ));
        // Dated ids of older models.
        assert!(close(
            cost_of("claude-opus-4-1-20250805", million, 0, 0, 0).unwrap(),
            15.0
        ));
        assert!(close(
            cost_of("claude-opus-4-5-20251101", million, 0, 0, 0).unwrap(),
            5.0
        ));
        assert!(close(
            cost_of("claude-opus-4-20250514", million, 0, 0, 0).unwrap(),
            15.0
        ));
        assert!(close(
            cost_of("claude-sonnet-4-5-20250929", 0, million, 0, 0).unwrap(),
            15.0
        ));
        // Cache writes and reads at their own rates (Sonnet 5.5: $2.50 and $0.10).
        assert!(close(
            cost_of("claude-sonnet-5-5", 0, 0, million, million).unwrap(),
            2.6
        ));
        // A context-window suffix doesn't hide the model.
        assert!(close(
            cost_of("claude-opus-5-5[1m]", million, 0, 0, 0).unwrap(),
            4.0
        ));
    }

    #[test]
    fn haiku_5_5_costs_more_past_100k_prompt_tokens() {
        assert!(close(
            cost_of("claude-haiku-5-5", 100_000, 0, 0, 0).unwrap(),
            0.01
        ));
        assert!(close(
            cost_of("claude-haiku-5-5", 50_000, 0, 0, 60_000).unwrap(),
            0.025 + 0.003
        ));
    }

    #[test]
    fn matches_whole_segments_only() {
        assert_eq!(
            price_for("claude-fable-5-20260101", 0),
            price_for("claude-fable-5", 0)
        );
        assert_ne!(
            price_for("claude-fable-5-2", 0),
            price_for("claude-fable-5", 0)
        );
        assert!(price_for("claude-3-5-sonnet-20241022", 0).is_none());
        assert!(price_for("<synthetic>", 0).is_none());
    }

    fn entry(session: &str, project: &str, model: &str, day: u32, cost: Option<f64>) -> UsageEntry {
        UsageEntry {
            timestamp: format!("2026-12-{day:02}T10:00:00Z"),
            date: NaiveDate::from_ymd_opt(2026, 12, day).unwrap(),
            model: model.into(),
            input_tokens: 10,
            output_tokens: 5,
            cache_creation_tokens: 2,
            cache_read_tokens: 3,
            cost: cost.unwrap_or(0.0),
            priced: cost.is_some(),
            session_id: session.into(),
            project_path: project.into(),
        }
    }

    #[test]
    fn counts_sessions_not_responses() {
        let entries = [
            entry("s1", r"C:\dev\app", "claude-opus-5-5", 1, Some(1.0)),
            entry("s1", r"C:\dev\app", "claude-opus-5-5", 1, Some(2.0)),
            entry("s2", r"C:\dev\app", "claude-opus-5-5", 2, Some(4.0)),
            entry("s3", "/home/me/other", "mystery-model", 2, None),
        ];
        let stats = aggregate(&entries);
        assert_eq!(stats.total_sessions, 3);
        assert!(close(stats.total_cost, 7.0));
        assert_eq!(stats.total_tokens, 80);

        let opus = &stats.by_model[0];
        assert_eq!(
            (opus.model.as_str(), opus.session_count, opus.priced),
            ("claude-opus-5-5", 2, true)
        );
        assert_eq!(opus.total_tokens, 60, "model tokens include the cache");
        assert!(!stats.by_model[1].priced);

        let app = &stats.by_project[0];
        assert_eq!((app.project_name.as_str(), app.session_count), ("app", 2));
        assert_eq!(app.last_used, "2026-12-02T10:00:00Z");
        assert_eq!(stats.by_project[1].project_name, "other");

        let days: Vec<_> = stats
            .by_date
            .iter()
            .map(|d| (d.date.as_str(), d.total_cost))
            .collect();
        assert_eq!(days, [("2026-12-02", 4.0), ("2026-12-01", 3.0)]);
    }

    /// A transcript with one API response per `(message id, request id)`.
    fn write_transcript(claude: &Path, session: &str, responses: &[(&str, &str)]) {
        let dir = claude.join("projects").join("C--dev-app");
        fs::create_dir_all(&dir).unwrap();
        let lines: Vec<String> = responses
            .iter()
            .map(|(msg, req)| {
                serde_json::json!({
                    "type": "assistant",
                    "timestamp": "2026-12-10T10:00:00Z",
                    "sessionId": session,
                    "requestId": req,
                    "cwd": "C:\\dev\\app",
                    "message": {
                        "id": msg,
                        "model": "claude-opus-5-5",
                        "usage": { "input_tokens": 1_000_000, "output_tokens": 0 }
                    }
                })
                .to_string()
            })
            .collect();
        fs::write(dir.join(format!("{session}.jsonl")), lines.join("\n")).unwrap();
    }

    #[test]
    fn the_ledger_keeps_usage_after_its_transcript_is_deleted() {
        let tmp = tempfile::TempDir::new().unwrap();
        let claude = tmp.path().join(".claude");
        let ledger = tmp.path().join("usage.jsonl");
        write_transcript(&claude, "s1", &[("m1", "r1"), ("m2", "r2")]);
        write_transcript(&claude, "s2", &[("m3", "r3")]);
        assert_eq!(record_in(&ledger, &claude).unwrap().len(), 3);

        // Reading again adds nothing; a response repeated in a resumed session counts once.
        write_transcript(&claude, "s3", &[("m1", "r1")]);
        assert_eq!(record_in(&ledger, &claude).unwrap().len(), 3);
        assert_eq!(read_ledger(&ledger).unwrap().len(), 3);

        // The transcript goes; its usage stays.
        fs::remove_file(claude.join("projects").join("C--dev-app").join("s1.jsonl")).unwrap();
        let entries: Vec<UsageEntry> = record_in(&ledger, &claude)
            .unwrap()
            .iter()
            .filter_map(to_usage)
            .collect();
        let stats = aggregate(&entries);
        assert_eq!(stats.total_sessions, 2);
        assert!(
            close(stats.total_cost, 12.0),
            "3 responses of 1M input at $4/M"
        );
    }

    #[test]
    fn the_ledger_skips_lines_it_cannot_read() {
        let tmp = tempfile::TempDir::new().unwrap();
        let ledger = tmp.path().join("usage.jsonl");
        let good = serde_json::json!({
            "key": "m:r", "timestamp": "2026-12-10T10:00:00Z", "model": "claude-opus-5-5",
            "input_tokens": 1, "output_tokens": 0, "cache_creation_tokens": 0,
            "cache_read_tokens": 0, "session_id": "s", "project_path": "p"
        });
        fs::write(&ledger, format!("not json\n{good}\n{{\"half\": ")).unwrap();
        assert_eq!(read_ledger(&ledger).unwrap().len(), 1);

        // Bytes that aren't UTF-8 don't hide the other lines, and a response written
        // twice counts once.
        let mut bytes = b"{\"key\": \"\xff\"}\n".to_vec();
        bytes.extend(format!("{good}\n{good}\n").as_bytes());
        fs::write(&ledger, bytes).unwrap();
        assert_eq!(read_ledger(&ledger).unwrap().len(), 1);
    }

    #[test]
    fn a_ledger_that_cannot_be_read_is_not_written_again() {
        let tmp = tempfile::TempDir::new().unwrap();
        let claude = tmp.path().join(".claude");
        write_transcript(&claude, "s1", &[("m1", "r1")]);

        // Missing is fine: it's a new ledger.
        let ledger = tmp.path().join("usage.jsonl");
        assert_eq!(record_in(&ledger, &claude).unwrap().len(), 1);

        // Unreadable (here: a folder) is an error, and nothing is appended.
        let unreadable = tmp.path().join("folder.jsonl");
        fs::create_dir(&unreadable).unwrap();
        assert!(record_in(&unreadable, &claude).is_err());
    }

    #[test]
    fn costs_are_worked_out_when_reported() {
        let mut e = LedgerEntry {
            key: "m:r".into(),
            timestamp: "2026-12-10T10:00:00Z".into(),
            model: "claude-opus-5-5".into(),
            input_tokens: 1_000_000,
            output_tokens: 0,
            cache_creation_tokens: 0,
            cache_read_tokens: 0,
            cost_usd: None,
            session_id: "s".into(),
            project_path: "p".into(),
        };
        assert!(
            close(to_usage(&e).unwrap().cost, 4.0),
            "at today's list price"
        );
        e.cost_usd = Some(1.5);
        assert!(
            close(to_usage(&e).unwrap().cost, 1.5),
            "the transcript's own cost wins"
        );
    }
}
