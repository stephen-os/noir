//! Which Claude session each card is in, known without noir's status hooks (#31).
//!
//! noir picks a new agent card's session id and starts claude under it. After a
//! `/clear` the same claude moves to a new session, and in a Terminal card you can
//! start claude yourself. Each running claude keeps `~/.claude/sessions/<pid>.json`
//! up to date with its process id and session, and a card's claude is the one
//! running under the card's shell in the process tree. That folder is internal to
//! Claude Code and undocumented: a file noir can't read is skipped, and the card
//! keeps the session it has. A claude that was killed leaves its file behind, but
//! its process is gone, so it's under no card.

use std::collections::HashMap;
use std::path::Path;

use serde_json::Value;

/// A running claude: its process id and the session it's in.
#[derive(Debug, Clone, PartialEq)]
pub struct RunningClaude {
    pub pid: u32,
    pub session_id: String,
}

/// An open card: its id, the session it has (a terminal has none), and its shell's
/// process id.
pub struct CardShell {
    pub id: String,
    pub session: Option<String>,
    pub shell: u32,
}

/// How many processes deep a card's claude can be under its shell: an npm install
/// runs `node.exe` under `cmd.exe` for `claude.cmd`.
const MAX_DEPTH: usize = 6;

/// How many earlier sessions a card remembers (its history menu); the frontend
/// keeps the same number.
const MAX_EARLIER: usize = 10;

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
    let pid = u32::try_from(v.get("pid")?.as_u64()?).ok()?;
    let session = v
        .get("sessionId")
        .or_else(|| v.get("session_id"))?
        .as_str()?;
    is_session_id(session).then(|| RunningClaude {
        pid,
        session_id: session.to_string(),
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

/// The claude running under `shell`, given each running process's parent. The one
/// closest to the shell wins, so a claude that claude itself started doesn't count.
pub fn claude_under<'a>(
    shell: u32,
    running: &'a [RunningClaude],
    parents: &HashMap<u32, u32>,
) -> Option<&'a RunningClaude> {
    running
        .iter()
        .filter_map(|r| Some((depth_under(r.pid, shell, parents)?, r)))
        .min_by_key(|(depth, _)| *depth)
        .map(|(_, r)| r)
}

/// How many levels below `shell` the running process `pid` is, if it's under it.
fn depth_under(pid: u32, shell: u32, parents: &HashMap<u32, u32>) -> Option<usize> {
    let mut current = pid;
    for depth in 1..=MAX_DEPTH {
        // A process that isn't running (a killed claude's file) is under no card.
        let parent = *parents.get(&current)?;
        if parent == shell {
            return Some(depth);
        }
        if parent == 0 || parent == current {
            return None;
        }
        current = parent;
    }
    None
}

/// Notices a card's claude being in another session than the card has: after a
/// `/clear`, or claude started by hand in a Terminal card.
#[derive(Default)]
pub struct SessionTracker {
    /// card id -> the session last reported for it, until the card has it.
    reported: HashMap<String, String>,
}

impl SessionTracker {
    /// Returns the cards whose claude is in another session, with that session.
    pub fn update(
        &mut self,
        cards: &[CardShell],
        running: &[RunningClaude],
        parents: &HashMap<u32, u32>,
    ) -> Vec<(String, String)> {
        // Closed cards, and cards that now have what was reported, are done with.
        self.reported.retain(|card, session| {
            cards
                .iter()
                .any(|c| c.id == *card && c.session.as_ref() != Some(session))
        });
        let mut moved = Vec::new();
        for card in cards {
            let Some(claude) = claude_under(card.shell, running, parents) else {
                continue;
            };
            if card.session.as_ref() == Some(&claude.session_id)
                || self.reported.get(&card.id) == Some(&claude.session_id)
            {
                continue;
            }
            self.reported
                .insert(card.id.clone(), claude.session_id.clone());
            moved.push((card.id.clone(), claude.session_id.clone()));
        }
        moved
    }
}

/// Records `session` for card `card_id` in the frontend's saved cards (`noir:agents`,
/// an array of `{ id, sessionId, kind, earlierSessions, … }`) as the frontend's
/// `setCardSession` would: a terminal running claude becomes an agent card, and the
/// session it had joins its earlier ones. Used when noir quits, as the page won't
/// save again. Returns whether it changed anything.
pub fn record_session(cards: &mut Value, card_id: &str, session: &str) -> bool {
    let Some(card) = cards
        .as_array_mut()
        .and_then(|cards| {
            cards
                .iter_mut()
                .find(|c| c.get("id").and_then(Value::as_str) == Some(card_id))
        })
        .and_then(Value::as_object_mut)
    else {
        return false;
    };
    let previous = card
        .get("sessionId")
        .and_then(Value::as_str)
        .map(str::to_string);
    if previous.as_deref() == Some(session) {
        return false;
    }
    if let Some(previous) = previous {
        let mut earlier = vec![previous.clone()];
        let kept = card.get("earlierSessions").and_then(Value::as_array);
        earlier.extend(
            kept.into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .filter(|s| *s != session && *s != previous)
                .map(str::to_string),
        );
        earlier.truncate(MAX_EARLIER);
        card.insert("earlierSessions".into(), earlier.into());
    }
    card.insert("sessionId".into(), session.into());
    card.remove("kind");
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::TempDir;

    const A: &str = "2eb77ef0-48dd-4b77-8188-0e15f052a279";
    const B: &str = "a06d99a3-e35a-437f-8367-e0bc94db6792";

    /// `~/.claude/sessions/8556.json` as Claude Code 2.1.332 wrote it, for a card's claude.
    const SAMPLE: &str = r#"{"pid":8556,"sessionId":"2eb77ef0-48dd-4b77-8188-0e15f052a279","cwd":"C:\\Users\\NoirDev\\dev\\demo-app","startedAt":1797527802830,"procStart":"134420014018676107","version":"2.1.332","peerProtocol":1,"peerFeatures":["notify_idle","artifact_yield"],"kind":"interactive","entrypoint":"cli","pidDomain":"win32:nds","asksForConvertedSkills":false,"messagingSocketPath":"\\\\.\\pipe\\LOCAL\\cc-msg-06b3fc6fb3d483128a0d30da5b49845a","name":"demo-app-17","nameSource":"derived","nameSince":1797527802830,"updatedAt":1797527804599,"status":"idle","statusUpdatedAt":1797527804599}"#;

    /// The card's shell, as noir starts it.
    const SHELL: u32 = 100;

    fn running(pid: u32, session: &str) -> RunningClaude {
        RunningClaude {
            pid,
            session_id: session.to_string(),
        }
    }

    /// A process tree, as (pid, parent) pairs.
    fn tree(pairs: &[(u32, u32)]) -> HashMap<u32, u32> {
        pairs.iter().copied().collect()
    }

    fn card(id: &str, session: Option<&str>) -> CardShell {
        CardShell {
            id: id.to_string(),
            session: session.map(str::to_string),
            shell: SHELL,
        }
    }

    #[test]
    fn reads_a_real_sessions_file() {
        assert_eq!(parse_running(SAMPLE), Some(running(8556, A)));
    }

    #[test]
    fn skips_what_it_cannot_read() {
        assert_eq!(
            parse_running(&format!(r#"{{"pid":7,"session_id":"{A}"}}"#)),
            Some(running(7, A)),
            "a renamed field still reads"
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
        assert_eq!(read_running(dir.path()), [running(8556, A)]);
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
    fn a_cards_claude_is_the_one_under_its_shell() {
        // claude.exe under the shell; an npm install's node.exe under cmd.exe under it.
        let parents = tree(&[(1, SHELL), (2, 50), (3, 4), (4, 5), (5, SHELL)]);
        let native = [running(1, A), running(2, B)];
        assert_eq!(claude_under(SHELL, &native, &parents), Some(&native[0]));
        let npm = [running(3, A)];
        assert_eq!(claude_under(SHELL, &npm, &parents), Some(&npm[0]));
        assert_eq!(claude_under(SHELL, &[running(2, B)], &parents), None);
    }

    #[test]
    fn a_killed_claudes_file_is_under_no_card() {
        // Its pid isn't running any more, or was reused by a process elsewhere.
        assert_eq!(claude_under(SHELL, &[running(9, A)], &tree(&[])), None);
        let reused = tree(&[(9, 4000)]);
        assert_eq!(claude_under(SHELL, &[running(9, A)], &reused), None);
    }

    #[test]
    fn the_claude_nearest_the_shell_wins_over_one_it_started() {
        // claude 1 ran `claude -p` (11) through a shell of its own (10).
        let parents = tree(&[(1, SHELL), (10, 1), (11, 10)]);
        let both = [running(11, B), running(1, A)];
        assert_eq!(claude_under(SHELL, &both, &parents), Some(&both[1]));
    }

    #[test]
    fn follows_a_cards_claude_through_a_clear_once() {
        let parents = tree(&[(1, SHELL)]);
        let mut tracker = SessionTracker::default();
        let open = [card("c1", Some(A))];
        assert!(tracker.update(&open, &[running(1, A)], &parents).is_empty());

        // /clear: the same claude, a new session, reported once until the card has it.
        let moved = tracker.update(&open, &[running(1, B)], &parents);
        assert_eq!(moved, [("c1".to_string(), B.to_string())]);
        assert!(tracker.update(&open, &[running(1, B)], &parents).is_empty());
        assert!(tracker
            .update(&[card("c1", Some(B))], &[running(1, B)], &parents)
            .is_empty());
    }

    #[test]
    fn claude_started_by_hand_in_a_terminal_card_is_found() {
        let parents = tree(&[(1, SHELL)]);
        let moved =
            SessionTracker::default().update(&[card("t1", None)], &[running(1, A)], &parents);
        assert_eq!(moved, [("t1".to_string(), A.to_string())]);
    }

    #[test]
    fn a_card_keeps_its_session_when_its_claude_is_gone() {
        let mut tracker = SessionTracker::default();
        assert!(tracker
            .update(&[card("c1", Some(A))], &[], &tree(&[]))
            .is_empty());
    }

    #[test]
    fn records_a_session_in_the_saved_cards_as_the_frontend_would() {
        let mut cards = json!([
            { "id": "c1", "name": "Jak", "sessionId": A, "earlierSessions": [B] },
            { "id": "t1", "name": "Terminal", "kind": "terminal" },
        ]);
        let c = "c0000000-0000-0000-0000-000000000000";
        assert!(record_session(&mut cards, "c1", c));
        assert_eq!(cards[0]["sessionId"], c);
        assert_eq!(cards[0]["earlierSessions"], json!([A, B]));

        assert!(record_session(&mut cards, "t1", A));
        assert_eq!(cards[1]["sessionId"], A);
        assert!(cards[1].get("kind").is_none(), "an agent card now");

        assert!(!record_session(&mut cards, "t1", A), "already there");
        assert!(!record_session(&mut cards, "gone", A));
    }

    #[test]
    fn remembers_at_most_ten_earlier_sessions() {
        let earlier: Vec<String> = (0..12).map(|i| format!("e{i}")).collect();
        let mut cards = json!([{ "id": "c1", "sessionId": A, "earlierSessions": earlier }]);
        record_session(&mut cards, "c1", B);
        let kept = cards[0]["earlierSessions"].as_array().unwrap();
        assert_eq!(kept.len(), MAX_EARLIER);
        assert_eq!(kept[0], A);
    }
}
