//! Commands for `~/.claude` projects and their sessions. File work runs on the
//! blocking pool so it never stalls the async runtime.

use crate::domain::projects::{self, Project, Session};
use crate::infra::paths;

/// Runs blocking file work off the async runtime.
async fn blocking<T: Send + 'static>(
    doing: &str,
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| format!("Failed to {doing}: {e}"))?
}

/// Gets the user's home directory path
#[tauri::command]
pub async fn get_home_directory() -> Result<String, String> {
    Ok(paths::home()?.to_string_lossy().into_owned())
}

/// Lists all projects in the ~/.claude/projects directory
#[tauri::command]
pub async fn list_projects() -> Result<Vec<Project>, String> {
    blocking("list projects", projects::list).await
}

/// Returns the subset of `paths` that are existing directories, so the UI can
/// drop workspaces whose folder was deleted or moved.
#[tauri::command]
pub async fn existing_dirs(paths: Vec<String>) -> Result<Vec<String>, String> {
    // A missing network drive can stall `is_dir`.
    blocking("check paths", move || Ok(projects::existing_dirs(paths))).await
}

/// Gets sessions for a specific project
#[tauri::command]
pub async fn get_project_sessions(project_id: String) -> Result<Vec<Session>, String> {
    blocking("get project sessions", move || {
        projects::sessions(project_id)
    })
    .await
}

/// Deletes a project's entire history — the ~/.claude/projects/<id> directory
/// and all its session transcripts. Irreversible.
#[tauri::command]
pub async fn delete_project(project_id: String) -> Result<(), String> {
    blocking("delete project", move || {
        projects::delete_project(project_id)
    })
    .await
}

/// Deletes a single session: its <id>.jsonl transcript and, best-effort, the
/// matching ~/.claude/todos/<id>.json. Irreversible.
#[tauri::command]
pub async fn delete_session(project_id: String, session_id: String) -> Result<(), String> {
    blocking("delete session", move || {
        projects::delete_session(project_id, session_id)
    })
    .await
}

/// Loads the JSONL history for a specific session
#[tauri::command]
pub async fn load_session_history(
    session_id: String,
    project_id: String,
) -> Result<Vec<serde_json::Value>, String> {
    blocking("load session history", move || {
        projects::session_history(session_id, project_id)
    })
    .await
}
