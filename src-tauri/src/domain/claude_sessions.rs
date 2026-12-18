//! Which Claude session each card is in, known without noir's status hooks (#31).
//!
//! noir picks a new card's session id and starts claude under it, so the card
//! knows its session from the start. After a `/clear` the same claude moves to a
//! new session. Each running claude keeps `~/.claude/sessions/<pid>.json` up to
//! date with its process id and session, so noir follows a card's claude by its
//! pid. That folder is internal to Claude Code and undocumented: a file noir can't
//! read is skipped, and the card keeps the session it has. A claude that was killed
//! leaves its file behind, so only claudes started since noir started count.

use std::collections::HashMap;
use std::path::Path;

use serde_json::Value;

/// A running claude: its process id, the session it's in, and when it started.
#[derive(Debug, Clone, PartialEq)]
pub struct RunningClaude {
    pub pid: u64,
    pub session_id: String,
    /// Milliseconds since the Unix epoch.
    pub started_at: u64,
}

/// Every running claude listed in `dir` (`~/.claude/sessions`).
pub fn read_running(dir: &Path) -> Vec<RunningClaude> {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return Vec::new();
    };
    entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "json"))
        .filter_map(|p| std::fs::read_to_string(p).ok())
        .filter_map(|json| parse_running(&json))
        .collect()
}

/// One sessions file. `session_id` is accepted too, in case Claude Code renames the field.
fn parse_running(json: &str) -> Option<RunningClaude> {
    let v: Value = serde_json::from_str(json).ok()?;
    let pid = v.get("pid")?.as_u64()?;
    let session = v
        .get("sessionId")
        .or_else(|| v.get("session_id"))?
        .as_str()?;
    is_session_id(session).then(|| RunningClaude {
        pid,
        session_id: session.to_string(),
        // Unknown: it may be a card's claude.
        started_at: v
            .get("startedAt")
            .and_then(Value::as_u64)
            .unwrap_or(u64::MAX),
    })
}

/// Whether `s` is a session id (a UUID). It's typed into a card's shell, so nothing
/// else may pass.
pub fn is_session_id(s: &str) -> bool {
    s.len() == 36
        && s.char_indices().all(|(i, c)| match i {
            8 | 13 | 18 | 23 => c == '-',
            _ => c.is_ascii_hexdigit(),
        })
}

/// Whether the conversation `session_id` has a transcript in a project under `projects`.
pub fn transcript_exists(projects: &Path, session_id: &str) -> bool {
    let file = format!("{session_id}.jsonl");
    std::fs::read_dir(projects)
        .map(|dirs| dirs.flatten().any(|d| d.path().join(&file).is_file()))
        .unwrap_or(false)
}

/// What a card types to start claude in `session_id`: it resumes the conversation,
/// or starts one under that id when there's none yet (the card was never used).
pub fn launch_command(session_id: &str, exists: bool) -> String {
    if exists {
        format!("claude --resume {session_id}")
    } else {
        format!("claude --session-id {session_id}")
    }
}

/// Follows each card's claude by its process id, to see it move to another session.
pub struct SessionTracker {
    /// When noir started, in ms since the Unix epoch: a claude started before then
    /// isn't in one of its cards.
    since: u64,
    /// card id -> the pid of its claude, and the session it was last seen in.
    following: HashMap<String, (u64, String)>,
}

impl SessionTracker {
    pub fn new(since: u64) -> Self {
        SessionTracker {
            since,
            following: HashMap::new(),
        }
    }

    /// Takes the open cards, as (card id, session id), and the running claudes.
    /// Returns the cards whose claude moved to another session, with the new id.
    pub fn update(
        &mut self,
        cards: &[(String, String)],
        running: &[RunningClaude],
    ) -> Vec<(String, String)> {
        // A card that closed, or whose claude exited, is no longer followed.
        self.following.retain(|card, (pid, _)| {
            cards.iter().any(|(c, _)| c == card) && running.iter().any(|r| r.pid == *pid)
        });
        let mut moved = Vec::new();
        for (card, (pid, session)) in &mut self.following {
            if let Some(r) = running.iter().find(|r| r.pid == *pid) {
                if r.session_id != *session {
                    session.clone_from(&r.session_id);
                    moved.push((card.clone(), r.session_id.clone()));
                }
            }
        }
        // A card's claude is found by the session the card started it in: the newest
        // one started since noir did that no other card follows.
        for (card, session) in cards {
            if self.following.contains_key(card) {
                continue;
            }
            let claude = running
                .iter()
                .filter(|r| {
                    r.session_id == *session
                        && r.started_at >= self.since
                        && !self.following.values().any(|(pid, _)| *pid == r.pid)
                })
                .max_by_key(|r| r.started_at);
            if let Some(r) = claude {
                self.following
                    .insert(card.clone(), (r.pid, session.clone()));
            }
        }
        moved
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    const A: &str = "2eb77ef0-48dd-4b77-8188-0e15f052a279";
    const B: &str = "a06d99a3-e35a-437f-8367-e0bc94db6792";

    /// `~/.claude/sessions/8556.json` as Claude Code 2.1.332 wrote it, for a card's claude.
    const SAMPLE: &str = r#"{"pid":8556,"sessionId":"2eb77ef0-48dd-4b77-8188-0e15f052a279","cwd":"C:\\Users\\NoirDev\\dev\\demo-app","startedAt":1797527802830,"procStart":"134420014018676107","version":"2.1.332","peerProtocol":1,"peerFeatures":["notify_idle","artifact_yield"],"kind":"interactive","entrypoint":"cli","pidDomain":"win32:nds","asksForConvertedSkills":false,"messagingSocketPath":"\\\\.\\pipe\\LOCAL\\cc-msg-06b3fc6fb3d483128a0d30da5b49845a","name":"demo-app-17","nameSource":"derived","nameSince":1797527802830,"updatedAt":1797527804599,"status":"idle","statusUpdatedAt":1797527804599}"#;

    /// When noir started, in the tests.
    const NOIR_START: u64 = 1_000;

    /// A claude started after noir; a higher pid started later.
    fn running(pid: u64, session: &str) -> RunningClaude {
        RunningClaude {
            pid,
            session_id: session.to_string(),
            started_at: NOIR_START + pid,
        }
    }

    fn cards(list: &[(&str, &str)]) -> Vec<(String, String)> {
        list.iter()
            .map(|(c, s)| (c.to_string(), s.to_string()))
            .collect()
    }

    #[test]
    fn reads_a_real_sessions_file() {
        let sample = RunningClaude {
            pid: 8556,
            session_id: A.to_string(),
            started_at: 1797527802830,
        };
        assert_eq!(parse_running(SAMPLE), Some(sample));
    }

    #[test]
    fn skips_what_it_cannot_read() {
        let renamed = RunningClaude {
            pid: 7,
            session_id: A.to_string(),
            started_at: u64::MAX,
        };
        assert_eq!(
            parse_running(&format!(r#"{{"pid":7,"session_id":"{A}"}}"#)),
            Some(renamed),
            "a renamed field still reads, and a missing start counts as recent"
        );
        assert_eq!(parse_running(&format!(r#"{{"sessionId":"{A}"}}"#)), None);
        assert_eq!(
            parse_running(r#"{"pid":7,"sessionId":"not-a-session"}"#),
            None
        );
        assert_eq!(parse_running("{not json"), None);
    }

    #[test]
    fn only_a_uuid_is_a_session_id() {
        assert!(is_session_id(A));
        assert!(!is_session_id(&A[1..]));
        assert!(!is_session_id("2eb77ef0-48dd-4b77-8188-0e15f052a27; rm"));
        assert!(!is_session_id("2eb77ef0x48dd-4b77-8188-0e15f052a279"));
    }

    #[test]
    fn lists_the_running_claudes_in_a_folder() {
        let dir = TempDir::new().unwrap();
        std::fs::write(dir.path().join("8556.json"), SAMPLE).unwrap();
        std::fs::write(dir.path().join("8556.abc.key"), r#"{"peerToken":"x"}"#).unwrap();
        std::fs::write(dir.path().join("9.json"), "{broken").unwrap();
        assert_eq!(read_running(dir.path()), [parse_running(SAMPLE).unwrap()]);
        assert!(read_running(&dir.path().join("missing")).is_empty());
    }

    #[test]
    fn resumes_a_conversation_only_when_its_transcript_exists() {
        let projects = TempDir::new().unwrap();
        let project = projects.path().join("C--Users-NoirDev-dev-demo-app");
        std::fs::create_dir(&project).unwrap();
        std::fs::write(project.join(format!("{A}.jsonl")), "").unwrap();

        assert!(transcript_exists(projects.path(), A));
        assert!(!transcript_exists(projects.path(), B));
        assert_eq!(launch_command(A, true), format!("claude --resume {A}"));
        assert_eq!(launch_command(B, false), format!("claude --session-id {B}"));
    }

    #[test]
    fn follows_a_cards_claude_through_a_clear() {
        let mut tracker = SessionTracker::new(NOIR_START);
        let open = cards(&[("c1", A)]);
        assert!(tracker.update(&open, &[running(8556, A)]).is_empty());

        // /clear: the same claude, a new session.
        let moved = tracker.update(&open, &[running(8556, B)]);
        assert_eq!(moved, [("c1".to_string(), B.to_string())]);
        assert!(tracker.update(&open, &[running(8556, B)]).is_empty());
    }

    #[test]
    fn a_card_keeps_its_session_when_its_claude_is_gone_or_unreadable() {
        let mut tracker = SessionTracker::new(NOIR_START);
        let open = cards(&[("c1", A)]);
        tracker.update(&open, &[running(8556, A)]);
        assert!(tracker.update(&open, &[]).is_empty());

        // Another claude later takes that pid, in another session: not the card's.
        assert!(tracker.update(&open, &[running(8556, B)]).is_empty());
    }

    #[test]
    fn two_cards_on_one_session_follow_their_own_claudes() {
        let mut tracker = SessionTracker::new(NOIR_START);
        let open = cards(&[("c1", A), ("c2", A)]);
        tracker.update(&open, &[running(1, A), running(2, A)]);

        // Cards take the newest claude no other card follows: c1 has pid 2, c2 pid 1.
        let moved = tracker.update(&open, &[running(1, A), running(2, B)]);
        assert_eq!(moved, [("c1".to_string(), B.to_string())]);
    }

    #[test]
    fn a_claude_killed_before_noir_started_is_not_a_cards() {
        // A killed claude leaves its file behind; seen in the VM, its pid by then
        // reused by another process.
        let stale = RunningClaude {
            pid: 2876,
            session_id: A.to_string(),
            started_at: NOIR_START - 1,
        };
        let mut tracker = SessionTracker::new(NOIR_START);
        let open = cards(&[("c1", A)]);
        tracker.update(&open, std::slice::from_ref(&stale));

        // The card's own claude writes its file a moment later, and is the one followed.
        tracker.update(&open, &[stale.clone(), running(8556, A)]);
        let moved = tracker.update(&open, &[stale, running(8556, B)]);
        assert_eq!(moved, [("c1".to_string(), B.to_string())]);
    }

    #[test]
    fn a_closed_card_is_no_longer_followed() {
        let mut tracker = SessionTracker::new(NOIR_START);
        tracker.update(&cards(&[("c1", A)]), &[running(8556, A)]);
        assert!(tracker.update(&[], &[running(8556, B)]).is_empty());
    }
}
