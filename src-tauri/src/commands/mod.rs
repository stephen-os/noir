//! The `#[tauri::command]` adapters: argument and state plumbing over `domain/`.

pub mod agents;
pub mod claude_binary;
pub mod claude_files;
pub mod claude_settings;
pub mod hooks;
pub mod mcp;
pub mod prefs;
pub mod projects;
pub mod proxy;
pub mod screenshot;
pub mod slash_commands;
pub mod status;
pub mod storage;
pub mod terminal;
pub mod ui_state;
pub mod usage;

use crate::error::AppError;

/// Runs blocking file or process work off the async runtime.
pub(crate) async fn blocking<T: Send + 'static>(
    doing: &str,
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, AppError> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| AppError::Failed(format!("Failed to {doing}: {e}")))?
        .map_err(AppError::from)
}
