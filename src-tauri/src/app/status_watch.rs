//! The two background loops behind agent status: a periodic scan of the
//! transcripts, and a tail of noir's hook events. Each emits what changed
//! (`status:update`, `agent:activity`, `agent:session`, `agent:session-ended`,
//! `agent:session-closed`),
//! notifies per the prefs, and keeps the tray badge current. The rules live in
//! `domain::status`.

use std::time::Duration;

use tauri::{AppHandle, Manager};
use tauri_specta::Event;

use super::tray::refresh_tray;
use crate::domain::activity::Activity;
use crate::domain::prefs::SharedPrefs;
use crate::domain::status::{now_ms, SessionStatus, StatusState};
use crate::domain::transcripts::read_new_lines;
use crate::events::{
    AgentActivity, AgentSession, AgentSessionClosed, AgentSessionEnded, StatusUpdate,
};
use crate::infra::paths;

const SCAN_INTERVAL: Duration = Duration::from_secs(4);
const HOOK_POLL_INTERVAL: Duration = Duration::from_millis(600);

/// Every session's status, scanned on the blocking pool.
pub async fn snapshot(state: &StatusState) -> Vec<SessionStatus> {
    let state = state.clone();
    tauri::async_runtime::spawn_blocking(move || state.snapshot())
        .await
        .unwrap_or_default()
}

/// Periodic scanner: refreshes status every few seconds and emits `status:update`.
/// Cards blocked on you whose session has since moved on go back to working.
pub fn spawn_status_watcher(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            if let Some(state) = app.try_state::<StatusState>() {
                let mut snap = snapshot(&state).await;
                let released = state.release_moved_on(&mut snap);
                for card in &released {
                    let _ = AgentActivity {
                        agent_id: card.clone(),
                        activity: Activity::Working,
                    }
                    .emit(&app);
                }
                if !released.is_empty() {
                    refresh_tray(&app, &state);
                }
                let _ = StatusUpdate(snap).emit(&app);
            }
            tokio::time::sleep(SCAN_INTERVAL).await;
        }
    });
}

/// Watches ~/.noir/hook-events.jsonl: emits each card's activity and session, and
/// notifies and updates the tray per the prefs when a card starts needing you or
/// finishes its turn.
pub fn spawn_hook_watcher(app: AppHandle) {
    use tauri_plugin_notification::NotificationExt;
    tauri::async_runtime::spawn(async move {
        let Ok(path) = paths::noir_hook_events_file() else {
            return;
        };
        let mut offset: u64 = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        loop {
            tokio::time::sleep(HOOK_POLL_INTERVAL).await;
            let Some(lines) = read_new_lines(&path, &mut offset) else {
                continue;
            };
            let Some(state) = app.try_state::<StatusState>() else {
                continue;
            };
            let batch = state.apply_hook_events(&lines, now_ms());

            for (card, session) in batch.session_links {
                let _ = AgentSession {
                    agent_id: card,
                    session_id: session,
                }
                .emit(&app);
            }

            // Before the new activity, which a later event in the batch may have set.
            for card in &batch.closed_cards {
                let _ = AgentSessionClosed(card.clone()).emit(&app);
            }

            let prefs = app.state::<SharedPrefs>().get().notifications;
            for event in &batch.card_events {
                let _ = AgentActivity {
                    agent_id: event.card_id.clone(),
                    activity: event.activity,
                }
                .emit(&app);
                // One notification per change: a permission prompt sends two events.
                let notice = match event.activity {
                    Activity::NeedsYou if event.changed && prefs.notify_on_attention => {
                        Some(("Noir — agent needs you", "needs your input"))
                    }
                    Activity::YourTurn if event.changed && prefs.notify_on_finish => {
                        Some(("Noir — agent finished", "finished its turn"))
                    }
                    _ => None,
                };
                if let Some((title, what)) = notice {
                    let _ = app
                        .notification()
                        .builder()
                        .title(title)
                        .body(format!("{} {what}", state.card_name(&event.card_id)))
                        .show();
                }
            }

            for card in &batch.ended_cards {
                let _ = AgentSessionEnded(card.clone()).emit(&app);
            }

            if !batch.card_events.is_empty()
                || !batch.ended_cards.is_empty()
                || !batch.closed_cards.is_empty()
            {
                refresh_tray(&app, &state);
            }
            if batch.sessions_changed {
                let _ = StatusUpdate(snapshot(&state).await).emit(&app);
            }
        }
    });
}
