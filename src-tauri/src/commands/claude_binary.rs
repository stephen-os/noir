//! Commands for which Claude Code install noir uses (Settings > General).

use crate::error::AppError;
use tauri::State;

use crate::domain::claude_binary::{self, ClaudeInstallation};
use crate::domain::prefs::SharedPrefs;

/// Get the stored Claude binary path from settings
#[tauri::command]
pub async fn get_claude_binary_path(
    prefs: State<'_, SharedPrefs>,
) -> Result<Option<String>, AppError> {
    Ok(prefs.get().claude_binary_path)
}

/// Set the Claude binary path in settings
#[tauri::command]
pub async fn set_claude_binary_path(
    prefs: State<'_, SharedPrefs>,
    path: String,
) -> Result<(), AppError> {
    if !std::path::Path::new(&path).is_file() {
        return Err(AppError::NotFound(format!("File does not exist: {}", path)));
    }
    prefs.update(|p| p.claude_binary_path = Some(path))?;
    Ok(())
}

/// List all available Claude installations on the system. Discovery runs `where`
/// and `claude --version` for each one, so it runs off the async runtime.
#[tauri::command]
pub async fn list_claude_installations() -> Result<Vec<ClaudeInstallation>, AppError> {
    let installations = super::blocking("find Claude installations", || {
        Ok(claude_binary::discover_claude_installations())
    })
    .await?;
    if installations.is_empty() {
        return Err(AppError::NotFound(
            "No Claude Code installations found on the system".to_string(),
        ));
    }
    Ok(installations)
}
