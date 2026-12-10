//! Every event the backend broadcasts to the windows, with its payload. They're
//! registered in `lib.rs`, so bindings.ts gets a typed listener for each one.
//!
//! Saved-agent runs still emit per-run events by name (`agent-output:{id}`, …);
//! a typed event has one fixed name, so those stay in `commands::agents`.

use serde::Serialize;

use crate::commands::status::SessionStatus;
use crate::domain::prefs::Appearance;

/// The session-status snapshot: sent when it changes and on every periodic scan.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "status:update")]
pub struct StatusUpdate(pub Vec<SessionStatus>);

/// An agent card started or stopped waiting for the user.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
#[tauri_specta(event_name = "agent:attention")]
pub struct AgentAttention {
    pub agent_id: String,
    pub needs: bool,
}

/// The Claude session running in an agent card, so the card can resume it later.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[serde(rename_all = "camelCase")]
#[tauri_specta(event_name = "agent:session")]
pub struct AgentSession {
    pub agent_id: String,
    pub session_id: String,
}

/// The tray's "Go to a waiting agent": the id of the card to show.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "tray:focus-needs-you")]
pub struct TrayFocusAgent(pub String);

/// The appearance changed in Settings, so every window applies it.
#[derive(Clone, Serialize, specta::Type, tauri_specta::Event)]
#[tauri_specta(event_name = "prefs:appearance")]
pub struct AppearanceChanged(pub Appearance);
