//! Commands for `~/.claude/settings.json` (the Settings view).

use super::blocking;
use crate::domain::claude_settings::{self, ClaudeSettings};
use crate::error::AppError;

/// Reads the Claude settings file
#[tauri::command]
pub async fn get_claude_settings() -> Result<ClaudeSettings, AppError> {
    blocking("read settings", claude_settings::read).await
}

/// Merges the keys the user changed into ~/.claude/settings.json and returns the
/// merged settings. The file is re-read first, so changes made since the editor
/// loaded it (by Claude Code or noir's hooks) are kept.
#[tauri::command]
pub async fn save_claude_settings(
    patch: serde_json::Map<String, serde_json::Value>,
) -> Result<serde_json::Value, AppError> {
    blocking("save settings", move || claude_settings::save(patch)).await
}
