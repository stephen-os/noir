//! What an agent is doing, read from Claude Code's hook events: working, blocked
//! until you act ("needs you"), or done with its turn and waiting for your next
//! message ("your turn").

use serde::Serialize;
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, specta::Type)]
#[serde(rename_all = "kebab-case")]
pub enum Activity {
    Working,
    /// Blocked mid-task: a permission prompt, a question, an input dialog.
    NeedsYou,
    /// Finished its turn; your move.
    YourTurn,
}

/// Notification types that mean Claude can't go on until you act.
const BLOCKING_NOTIFICATIONS: [&str; 5] = [
    "permission_prompt",
    "worker_permission_prompt",
    "elicitation_dialog",
    "elicitation_url_dialog",
    "agent_needs_input",
];

/// The activity a hook event puts its session in, or `None` when it doesn't
/// change it (subagents finishing, sign-in notices, other notifications).
pub fn activity_for(event: &Value) -> Option<Activity> {
    match event.get("hook_event_name")?.as_str()? {
        "UserPromptSubmit" => Some(Activity::Working),
        "PermissionRequest" => Some(Activity::NeedsYou),
        // Installed for the question tool only; it blocks until you pick an answer.
        "PreToolUse" => {
            (event.get("tool_name")?.as_str()? == "AskUserQuestion").then_some(Activity::NeedsYou)
        }
        "Stop" => Some(Activity::YourTurn),
        "Notification" => match event.get("notification_type").and_then(Value::as_str) {
            // Older Claude Code didn't say why; it only notified when it needed you.
            None => Some(Activity::NeedsYou),
            Some(t) if BLOCKING_NOTIFICATIONS.contains(&t) => Some(Activity::NeedsYou),
            Some("idle_prompt") => Some(Activity::YourTurn),
            Some(_) => None,
        },
        _ => None,
    }
}

/// What a `SessionEnd` or `SessionStart` event says about its session, `None` for
/// any other event.
#[derive(Debug, PartialEq)]
pub enum SessionChange {
    /// You left claude (`/exit`, Ctrl+C at the prompt, `/logout`): its card goes
    /// back to being a plain terminal.
    Ended,
    /// claude was closed from outside: noir quitting, Windows shutting down, a
    /// crash. The card keeps its session, to resume it next time (#28).
    Closed,
    /// `/clear` ends one session and starts another in the same claude, so the
    /// card stays an agent; the next session's events link it.
    Cleared,
}

pub fn session_change(event: &Value) -> Option<SessionChange> {
    if event.get("hook_event_name")?.as_str()? != "SessionEnd" {
        return None;
    }
    match event.get("reason").and_then(Value::as_str) {
        Some("clear") => Some(SessionChange::Cleared),
        Some("prompt_input_exit" | "logout") => Some(SessionChange::Ended),
        // "other", or no reason: losing the session would be worse than keeping one.
        _ => Some(SessionChange::Closed),
    }
}

/// While blocked, the transcript may still be written for a moment by the turn
/// that asked (the tool call itself); later writes mean it moved on.
const BLOCK_GRACE_MS: u64 = 2_000;

/// Whether a session blocked at `blocked_at_ms` has moved on: its transcript was
/// written after the block, so you answered and it's working again. No hook
/// reports that, and one on every tool call would slow Claude down.
pub fn moved_on(blocked_at_ms: u64, transcript_modified_ms: u64) -> bool {
    transcript_modified_ms > blocked_at_ms + BLOCK_GRACE_MS
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn event(name: &str) -> Value {
        json!({ "hook_event_name": name })
    }

    #[test]
    fn exiting_ends_a_session_but_clear_does_not() {
        let end = |reason: &str| json!({ "hook_event_name": "SessionEnd", "reason": reason });
        assert_eq!(
            session_change(&end("prompt_input_exit")),
            Some(SessionChange::Ended)
        );
        assert_eq!(session_change(&end("logout")), Some(SessionChange::Ended));
        assert_eq!(session_change(&end("clear")), Some(SessionChange::Cleared));
        // Killed or closed from outside (noir quitting, Windows shutting down): resumable (#28).
        assert_eq!(session_change(&end("other")), Some(SessionChange::Closed));
        let no_reason = json!({ "hook_event_name": "SessionEnd" });
        assert_eq!(session_change(&no_reason), Some(SessionChange::Closed));
        assert_eq!(session_change(&event("SessionStart")), None);
        assert_eq!(activity_for(&end("other")), None);
    }

    #[test]
    fn prompts_and_turns() {
        assert_eq!(
            activity_for(&event("UserPromptSubmit")),
            Some(Activity::Working)
        );
        assert_eq!(activity_for(&event("Stop")), Some(Activity::YourTurn));
        assert_eq!(activity_for(&event("SubagentStop")), None);
    }

    #[test]
    fn permission_requests_and_questions_need_you() {
        assert_eq!(
            activity_for(&event("PermissionRequest")),
            Some(Activity::NeedsYou)
        );
        let question = json!({ "hook_event_name": "PreToolUse", "tool_name": "AskUserQuestion" });
        assert_eq!(activity_for(&question), Some(Activity::NeedsYou));
        let other = json!({ "hook_event_name": "PreToolUse", "tool_name": "Bash" });
        assert_eq!(activity_for(&other), None);
    }

    #[test]
    fn notifications_by_type() {
        let note = |t: &str| json!({ "hook_event_name": "Notification", "notification_type": t });
        assert_eq!(
            activity_for(&note("permission_prompt")),
            Some(Activity::NeedsYou)
        );
        assert_eq!(
            activity_for(&note("elicitation_dialog")),
            Some(Activity::NeedsYou)
        );
        assert_eq!(activity_for(&note("idle_prompt")), Some(Activity::YourTurn));
        assert_eq!(activity_for(&note("auth_success")), None);
        assert_eq!(
            activity_for(&event("Notification")),
            Some(Activity::NeedsYou)
        );
    }

    #[test]
    fn moved_on_only_after_the_grace_period() {
        assert!(!moved_on(10_000, 10_500));
        assert!(!moved_on(10_000, 12_000));
        assert!(moved_on(10_000, 12_001));
    }
}
