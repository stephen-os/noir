//! What every Claude session and agent card is doing.
//!
//! Sessions come from scanning `~/.claude/projects` (read-only); what they're
//! doing right now comes from noir's status hooks (`domain::hooks::status`),
//! whose events name the session and, through the `NOIR_AGENT_ID` each card's
//! PTY carries, the card. [`StatusState`] keeps both and drives the dashboard,
//! the card highlights, notifications and the tray badge.

use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use serde::Serialize;

use crate::domain::activity::{self, Activity, SessionChange};
use crate::domain::projects::first_prompt;
use crate::domain::projects::path_decode::resolve_project_path;
use crate::domain::projects::titles::custom_title;
use crate::domain::transcripts;
use crate::infra::paths;

/// A transcript written to within this long counts as active.
const ACTIVE_WINDOW_MS: u64 = 15_000;

#[derive(Clone, Serialize, PartialEq, specta::Type)]
#[serde(rename_all = "lowercase")]
pub enum AgentState {
    Active,
    Idle,
}

#[derive(Clone, Serialize, PartialEq, specta::Type)]
pub struct SessionStatus {
    pub session_id: String,
    /// The `~/.claude/projects` folder the transcript is in.
    pub project_id: String,
    /// The directory the session ran in, resolved from that folder (not a lossy decode).
    pub project_path: String,
    pub title: String,
    pub last_modified_ms: u64,
    pub message_count: usize,
    pub state: AgentState,
    /// What its agent is doing, from noir's status hooks; `None` until a hook reports.
    pub activity: Option<Activity>,
}

/// Title and message count of each transcript, keyed by path and recomputed only
/// when the file's modified time or size changes.
type ScanCache = HashMap<PathBuf, (u64, u64, String, usize)>;

/// A card's activity changing, from one hook event.
pub struct CardEvent {
    pub card_id: String,
    pub activity: Activity,
    /// Whether it differs from what the card was doing before.
    pub changed: bool,
}

/// What a batch of hook events changed.
#[derive(Default)]
pub struct HookBatch {
    /// A session's activity changed, so the dashboard needs a new snapshot.
    pub sessions_changed: bool,
    pub card_events: Vec<CardEvent>,
    /// (card id, session id) for each event from a card: resume and jump use them.
    pub session_links: Vec<(String, String)>,
    /// Cards whose claude exited, so they're plain terminals again.
    pub ended_cards: Vec<String>,
    /// Cards whose claude was closed from outside: what they were doing is over,
    /// but they keep their session to resume it (#28).
    pub closed_cards: Vec<String>,
}

/// The sessions, the cards and what each is doing. Cloning shares the same state.
#[derive(Default, Clone)]
pub struct StatusState {
    scan_cache: Arc<Mutex<ScanCache>>,
    /// session_id -> its activity and when it began (the dashboard; all sessions).
    activity: Arc<Mutex<HashMap<String, (Activity, u64)>>>,
    /// card id -> its activity and session (the cards, the tray).
    card_activity: Arc<Mutex<HashMap<String, (Activity, String)>>>,
    /// card id -> display name (for notifications).
    card_names: Arc<Mutex<HashMap<String, String>>>,
    /// The open cards and their sessions, to follow their claudes.
    card_sessions: Arc<Mutex<Vec<CardSession>>>,
}

/// An open card's id, and its session (a terminal has none).
pub type CardSession = (String, Option<String>);

/// A card the frontend has open.
pub struct OpenCard {
    pub id: String,
    pub name: String,
    /// The Claude session it's in; a terminal has none.
    pub session_id: Option<String>,
}

/// A lock that a panic elsewhere doesn't make unusable: the maps stay valid.
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl StatusState {
    /// Every session's status, newest first, with what the hooks said each one is
    /// doing. Reads the transcripts, so call it off the async runtime.
    pub fn snapshot(&self) -> Vec<SessionStatus> {
        let mut snap = match paths::claude_projects_dir() {
            Ok(projects) => scan_projects(&projects, &self.scan_cache),
            Err(_) => Vec::new(),
        };
        let activity = lock(&self.activity);
        for s in &mut snap {
            s.activity = activity.get(&s.session_id).map(|(a, _)| *a);
        }
        snap
    }

    /// Sessions blocked on you whose transcript has since moved on (you answered and
    /// they kept working) go back to working, here and in `snap`. Returns the cards
    /// that changed.
    pub fn release_moved_on(&self, snap: &mut [SessionStatus]) -> Vec<String> {
        let mut released_sessions = Vec::new();
        let mut activity = lock(&self.activity);
        for s in snap.iter_mut() {
            if let Some((a, since)) = activity.get_mut(&s.session_id) {
                if *a == Activity::NeedsYou && activity::moved_on(*since, s.last_modified_ms) {
                    *a = Activity::Working;
                    *since = s.last_modified_ms;
                    s.activity = Some(Activity::Working);
                    released_sessions.push(s.session_id.clone());
                }
            }
        }
        let mut released_cards = Vec::new();
        for (id, (a, sid)) in lock(&self.card_activity).iter_mut() {
            if *a == Activity::NeedsYou && released_sessions.contains(sid) {
                *a = Activity::Working;
                released_cards.push(id.clone());
            }
        }
        released_cards
    }

    /// Takes in hook events, one JSON object per line, that arrived at `now`.
    pub fn apply_hook_events(&self, lines: &str, now: u64) -> HookBatch {
        let mut batch = HookBatch::default();
        let mut sessions = lock(&self.activity);
        let mut cards = lock(&self.card_activity);
        for line in lines.lines() {
            let Ok(v) = serde_json::from_str::<serde_json::Value>(line.trim()) else {
                continue;
            };
            let sid = v.get("session_id").and_then(|x| x.as_str()).unwrap_or("");
            let card = v
                .get("noir_agent_id")
                .and_then(|x| x.as_str())
                .unwrap_or("");
            match activity::session_change(&v) {
                // The next session's events link the card.
                Some(SessionChange::Cleared) => continue,
                Some(change @ (SessionChange::Ended | SessionChange::Closed)) => {
                    if sessions.remove(sid).is_some() {
                        batch.sessions_changed = true;
                    }
                    if !card.is_empty() {
                        cards.remove(card);
                        if change == SessionChange::Ended {
                            // Each card's last word in the batch wins.
                            batch.session_links.retain(|(c, _)| c != card);
                            if !batch.ended_cards.iter().any(|c| c == card) {
                                batch.ended_cards.push(card.to_string());
                            }
                        } else if !batch.closed_cards.iter().any(|c| c == card) {
                            batch.closed_cards.push(card.to_string());
                        }
                    }
                    continue;
                }
                None => {}
            }
            if !card.is_empty() && !sid.is_empty() {
                batch.ended_cards.retain(|c| c != card);
                batch.closed_cards.retain(|c| c != card);
                batch
                    .session_links
                    .push((card.to_string(), sid.to_string()));
            }
            let Some(activity) = activity::activity_for(&v) else {
                continue;
            };
            if !sid.is_empty() {
                sessions.insert(sid.to_string(), (activity, now));
                batch.sessions_changed = true;
            }
            if !card.is_empty() {
                let before = cards.insert(card.to_string(), (activity, sid.to_string()));
                batch.card_events.push(CardEvent {
                    card_id: card.to_string(),
                    activity,
                    changed: before.map(|(a, _)| a) != Some(activity),
                });
            }
        }
        batch
    }

    /// The cards the frontend has open. Their names are used in notifications, their
    /// sessions to follow their claudes; cards that are gone leave the activity map.
    pub fn register_cards(&self, cards: Vec<OpenCard>) {
        lock(&self.card_activity).retain(|id, _| cards.iter().any(|c| &c.id == id));
        *lock(&self.card_sessions) = cards
            .iter()
            .map(|c| (c.id.clone(), c.session_id.clone()))
            .collect();
        *lock(&self.card_names) = cards.into_iter().map(|c| (c.id, c.name)).collect();
    }

    /// The open cards, as (card id, its session if it has one).
    pub fn card_sessions(&self) -> Vec<CardSession> {
        lock(&self.card_sessions).clone()
    }

    /// A card's name for a notification.
    pub fn card_name(&self, id: &str) -> String {
        lock(&self.card_names)
            .get(id)
            .cloned()
            .unwrap_or_else(|| "An agent".to_string())
    }

    /// How many cards need you (the tray badge).
    pub fn needs_you_count(&self) -> usize {
        lock(&self.card_activity)
            .values()
            .filter(|(a, _)| *a == Activity::NeedsYou)
            .count()
    }

    /// A card that needs you, if any (the tray's "Go to a waiting agent").
    pub fn first_needing_you(&self) -> Option<String> {
        lock(&self.card_activity)
            .iter()
            .find(|(_, (a, _))| *a == Activity::NeedsYou)
            .map(|(id, _)| id.clone())
    }
}

pub fn now_ms() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// The number of complete lines between byte `from` and byte `to` of `path`.
fn count_lines(path: &Path, from: u64, to: u64) -> usize {
    let Ok(mut file) = std::fs::File::open(path) else {
        return 0;
    };
    if file.seek(SeekFrom::Start(from)).is_err() {
        return 0;
    }
    let mut part = file.take(to.saturating_sub(from));
    let mut buf = vec![0u8; 64 * 1024];
    let mut lines = 0;
    while let Ok(n @ 1..) = part.read(&mut buf) {
        lines += buf[..n].iter().filter(|&&b| b == b'\n').count();
    }
    lines
}

fn scan_projects(projects: &Path, cache: &Mutex<ScanCache>) -> Vec<SessionStatus> {
    let mut out = Vec::new();
    let now = now_ms();
    let Ok(project_dirs) = transcripts::project_dirs(projects) else {
        return out;
    };
    let mut cache = lock(cache);
    let mut seen = ScanCache::new();
    for (project_name, proj_path) in project_dirs {
        let project_path = resolve_project_path(&proj_path, &project_name);
        let Ok(files) = transcripts::session_files(&proj_path) else {
            continue;
        };
        for (session_id, p) in files {
            let meta = std::fs::metadata(&p).ok();
            let len = meta.as_ref().map(|m| m.len()).unwrap_or(0);
            let modified_ms = meta
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let state = if now.saturating_sub(modified_ms) < ACTIVE_WINDOW_MS {
                AgentState::Active
            } else {
                AgentState::Idle
            };
            // Its name if it has one, else its first prompt: the same rule as Workspaces.
            let title_of = |p: &Path| {
                custom_title(p)
                    .or_else(|| first_prompt(p).0)
                    .unwrap_or_else(|| session_id.clone())
            };
            let (title, message_count) = match cache.get(&p) {
                Some((m, l, title, count)) if *m == modified_ms && *l == len => {
                    (title.clone(), *count)
                }
                // Transcripts only grow, so count just the lines added since the last scan.
                Some((_, l, _, count)) if *l < len => {
                    (title_of(&p), count + count_lines(&p, *l, len))
                }
                _ => (title_of(&p), count_lines(&p, 0, len)),
            };
            seen.insert(p.clone(), (modified_ms, len, title.clone(), message_count));
            out.push(SessionStatus {
                session_id,
                project_id: project_name.clone(),
                project_path: project_path.clone(),
                title,
                last_modified_ms: modified_ms,
                message_count,
                state,
                activity: None,
            });
        }
    }
    *cache = seen;
    out.sort_by_key(|s| std::cmp::Reverse(s.last_modified_ms));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn write_session(dir: &Path, lines: &[&str]) {
        let mut f = std::fs::File::create(dir.join("s1.jsonl")).unwrap();
        for l in lines {
            writeln!(f, "{l}").unwrap();
        }
    }

    #[test]
    fn scan_reads_title_and_count_and_rereads_changed_files() {
        let tmp = tempfile::TempDir::new().unwrap();
        let proj = tmp.path().join("C--work-app");
        std::fs::create_dir_all(&proj).unwrap();
        let first = r#"{"message":{"role":"user","content":"Fix the build"}}"#;
        write_session(&proj, &[first, "{}"]);

        let cache = Mutex::new(ScanCache::new());
        let s = &scan_projects(tmp.path(), &cache)[0];
        assert_eq!(
            (s.session_id.as_str(), s.title.as_str(), s.message_count),
            ("s1", "Fix the build", 2)
        );

        // A changed file (here: a different size) is read again, not served from the cache.
        write_session(&proj, &[first, "{}", "{}"]);
        assert_eq!(scan_projects(tmp.path(), &cache)[0].message_count, 3);
    }

    #[test]
    fn a_session_is_titled_by_its_first_prompt_like_in_workspaces() {
        let tmp = tempfile::TempDir::new().unwrap();
        let proj = tmp.path().join("p");
        std::fs::create_dir_all(&proj).unwrap();
        write_session(
            &proj,
            &[
                r#"{"message":{"role":"user","content":"Caveat: The messages below were generated by the user while running local commands."}}"#,
                r#"{"message":{"role":"user","content":"<command-name>/model</command-name>"}}"#,
                r#"{"message":{"role":"assistant","content":[{"type":"text","text":"Hello"}]}}"#,
                r#"{"message":{"role":"user","content":"Fix the build"}}"#,
            ],
        );
        let cache = Mutex::new(ScanCache::new());
        assert_eq!(scan_projects(tmp.path(), &cache)[0].title, "Fix the build");

        // No prompt yet: the session id, as Workspaces shows it.
        write_session(&proj, &["{}"]);
        assert_eq!(scan_projects(tmp.path(), &cache)[0].title, "s1");
    }

    #[test]
    fn a_growing_transcript_is_counted_from_where_the_last_scan_stopped() {
        let tmp = tempfile::TempDir::new().unwrap();
        let proj = tmp.path().join("p");
        std::fs::create_dir_all(&proj).unwrap();
        let path = proj.join("s1.jsonl");
        // The second line is still being written.
        std::fs::write(&path, "{}\n{\"a\":").unwrap();
        let cache = Mutex::new(ScanCache::new());
        assert_eq!(scan_projects(tmp.path(), &cache)[0].message_count, 1);

        let mut f = std::fs::OpenOptions::new()
            .append(true)
            .open(&path)
            .unwrap();
        f.write_all(b"1}\n{}\n").unwrap();
        drop(f);
        assert_eq!(scan_projects(tmp.path(), &cache)[0].message_count, 3);
    }

    #[test]
    fn scan_forgets_deleted_transcripts() {
        let tmp = tempfile::TempDir::new().unwrap();
        let proj = tmp.path().join("p");
        std::fs::create_dir_all(&proj).unwrap();
        write_session(&proj, &["{}"]);
        let cache = Mutex::new(ScanCache::new());
        assert_eq!(scan_projects(tmp.path(), &cache).len(), 1);
        std::fs::remove_file(proj.join("s1.jsonl")).unwrap();
        assert!(scan_projects(tmp.path(), &cache).is_empty());
        assert!(cache.lock().unwrap().is_empty());
    }

    fn event(name: &str, session: &str, card: &str) -> String {
        serde_json::json!({ "hook_event_name": name, "session_id": session, "noir_agent_id": card })
            .to_string()
    }

    #[test]
    fn hook_events_set_card_activity_and_closed_cards_are_forgotten() {
        let state = StatusState::default();
        let lines = [
            event("PermissionRequest", "s1", "c1"),
            event("PermissionRequest", "s1", "c1"),
            event("Stop", "s2", "c2"),
            "not json".to_string(),
        ]
        .join("\n");
        let batch = state.apply_hook_events(&lines, 1_000);
        assert!(batch.sessions_changed);
        assert_eq!(batch.session_links.len(), 3);
        // A permission prompt sends two events; only the first is a change.
        let changed: Vec<bool> = batch.card_events.iter().map(|e| e.changed).collect();
        assert_eq!(changed, [true, false, true]);
        assert_eq!(state.needs_you_count(), 1);
        assert_eq!(state.first_needing_you().as_deref(), Some("c1"));

        state.register_cards(vec![
            OpenCard {
                id: "c2".into(),
                name: "Daxter".into(),
                session_id: Some("s2".into()),
            },
            OpenCard {
                id: "t1".into(),
                name: "Terminal".into(),
                session_id: None,
            },
        ]);
        assert_eq!(state.needs_you_count(), 0, "c1 was closed");
        assert_eq!(state.card_name("c2"), "Daxter");
        assert_eq!(state.card_name("c1"), "An agent");
        assert_eq!(
            state.card_sessions(),
            [
                ("c2".to_string(), Some("s2".to_string())),
                ("t1".to_string(), None)
            ]
        );
    }

    fn end(session: &str, card: &str, reason: &str) -> String {
        serde_json::json!({
            "hook_event_name": "SessionEnd", "session_id": session,
            "noir_agent_id": card, "reason": reason,
        })
        .to_string()
    }

    #[test]
    fn exiting_claude_ends_its_card_session_but_clear_does_not() {
        let state = StatusState::default();
        state.apply_hook_events(&event("PermissionRequest", "s1", "c1"), 1_000);

        let cleared = state.apply_hook_events(&end("s1", "c1", "clear"), 2_000);
        assert!(cleared.ended_cards.is_empty() && cleared.session_links.is_empty());
        assert_eq!(state.needs_you_count(), 1);

        let exited = state.apply_hook_events(&end("s1", "c1", "prompt_input_exit"), 3_000);
        assert_eq!(exited.ended_cards, ["c1"]);
        assert!(
            exited.session_links.is_empty(),
            "an ending doesn't link the card"
        );
        assert_eq!(state.needs_you_count(), 0);

        // Exit and start again in one batch: the card ends up running the new session.
        let lines = [
            end("s1", "c2", "prompt_input_exit"),
            event("SessionStart", "s2", "c2"),
        ]
        .join("\n");
        let again = state.apply_hook_events(&lines, 4_000);
        assert!(again.ended_cards.is_empty());
        assert_eq!(again.session_links, [("c2".to_string(), "s2".to_string())]);

        // Closed and resumed in one batch (a reload): nothing to clear on the running card.
        let lines = [end("s2", "c2", "other"), event("SessionStart", "s2", "c2")].join("\n");
        let resumed = state.apply_hook_events(&lines, 5_000);
        assert!(resumed.ended_cards.is_empty() && resumed.closed_cards.is_empty());
    }

    #[test]
    fn claude_closed_from_outside_keeps_its_card_session_to_resume() {
        let state = StatusState::default();
        state.apply_hook_events(&event("PermissionRequest", "s1", "c1"), 1_000);

        // noir quitting, Windows shutting down or a crash ends the session while noir still reads
        // the hooks (#28): the card must keep s1, or it reopens as a plain terminal next time.
        let closed = state.apply_hook_events(&end("s1", "c1", "other"), 2_000);
        assert!(closed.ended_cards.is_empty(), "the card keeps its session");
        assert_eq!(
            closed.closed_cards,
            ["c1"],
            "and stops showing what it was doing"
        );
        assert_eq!(
            state.needs_you_count(),
            0,
            "so the closed session needs no one"
        );
    }

    #[test]
    fn a_session_that_moved_on_after_needing_you_is_working_again() {
        let state = StatusState::default();
        state.apply_hook_events(&event("PermissionRequest", "s1", "c1"), 1_000);
        let mut snap = vec![SessionStatus {
            session_id: "s1".into(),
            project_id: "p".into(),
            project_path: "C:\\p".into(),
            title: "t".into(),
            last_modified_ms: 60_000,
            message_count: 1,
            state: AgentState::Active,
            activity: Some(Activity::NeedsYou),
        }];
        assert_eq!(state.release_moved_on(&mut snap), ["c1"]);
        assert_eq!(snap[0].activity, Some(Activity::Working));
        assert_eq!(state.needs_you_count(), 0);
    }
}
