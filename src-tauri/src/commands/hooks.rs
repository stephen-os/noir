//! Commands for Claude Code hooks: the hooks editor and noir's own status hooks.

use super::blocking;
use crate::domain::hooks::{editor, status};

/// Gets hooks configuration from settings at specified scope
#[tauri::command]
pub async fn get_hooks_config(
    scope: String,
    project_path: Option<String>,
) -> Result<serde_json::Value, String> {
    blocking("read hooks", move || editor::read(scope, project_path)).await
}

/// Updates hooks configuration in settings at specified scope
#[tauri::command]
pub async fn update_hooks_config(
    scope: String,
    hooks: serde_json::Map<String, serde_json::Value>,
    project_path: Option<String>,
) -> Result<String, String> {
    blocking("save hooks", move || {
        editor::update(scope, hooks, project_path)
    })
    .await
}

/// Installs noir's status hooks into ~/.claude/settings.json.
#[tauri::command]
pub fn status_hooks_install() -> Result<(), String> {
    status::install()
}

/// Removes noir's status hooks and their helper script, leaving every other hook in place.
#[tauri::command]
pub fn status_hooks_uninstall() -> Result<(), String> {
    status::uninstall()
}

/// Whether noir's status hooks are in ~/.claude/settings.json.
#[tauri::command]
pub fn status_hooks_installed() -> Result<bool, String> {
    status::installed()
}
