//! Commands for agent status (the dashboard, the cards, the floating widget).
//! The rules live in `domain::status`; the background watchers in `app`.

use crate::error::AppError;
use serde::Deserialize;
use tauri::{AppHandle, State};

use crate::app::status_watch::snapshot;
use crate::app::tray::refresh_tray;
use crate::domain::status::{SessionStatus, StatusState};

#[derive(Deserialize, specta::Type)]
pub struct AgentInfo {
    pub id: String,
    pub name: String,
}

/// Every Claude session's status, newest first.
#[tauri::command]
pub async fn status_list(state: State<'_, StatusState>) -> Result<Vec<SessionStatus>, AppError> {
    Ok(snapshot(&state).await)
}

/// Frontend registers the current agent cards so notifications can use their names.
/// Cards that are gone leave the activity map, so the tray stops counting them.
#[tauri::command]
pub fn register_agents(
    app: AppHandle,
    state: State<'_, StatusState>,
    agents: Vec<AgentInfo>,
) -> Result<(), AppError> {
    state.register_cards(agents.into_iter().map(|a| (a.id, a.name)).collect());
    refresh_tray(&app, &state);
    Ok(())
}
