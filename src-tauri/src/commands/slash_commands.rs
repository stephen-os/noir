//! Commands for Claude Code's custom slash commands (the Commands view).

use super::blocking;
use crate::domain::slash_commands::{self, SlashCommand};
use crate::error::AppError;

/// The built-in, user and (with `project_path`) project commands.
#[tauri::command]
pub async fn slash_commands_list(
    project_path: Option<String>,
) -> Result<Vec<SlashCommand>, AppError> {
    blocking("list commands", move || {
        slash_commands::list(project_path.as_deref())
    })
    .await
}

/// Creates or updates a command; `previous_id` is the command being edited.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn slash_command_save(
    scope: String,
    name: String,
    namespace: Option<String>,
    content: String,
    description: Option<String>,
    allowed_tools: Vec<String>,
    project_path: Option<String>,
    previous_id: Option<String>,
) -> Result<SlashCommand, AppError> {
    blocking("save command", move || {
        slash_commands::save(
            scope,
            name,
            namespace,
            content,
            description,
            allowed_tools,
            project_path,
            previous_id,
        )
    })
    .await
}

/// Deletes a command's file and the namespace folders it leaves empty.
#[tauri::command]
pub async fn slash_command_delete(
    command_id: String,
    project_path: Option<String>,
) -> Result<String, AppError> {
    blocking("delete command", move || {
        slash_commands::delete(command_id, project_path)
    })
    .await
}
