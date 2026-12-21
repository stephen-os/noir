//! Commands for `~/.claude` projects and their sessions. File work runs on the
//! blocking pool so it never stalls the async runtime.

use super::blocking;
use crate::domain::context::SessionContext;
use crate::domain::projects::{self, Project, Session};
use crate::domain::trim::Trim;
use crate::error::AppError;
use crate::infra::paths;

/// Gets the user's home directory path
#[tauri::command]
pub async fn home_directory_get() -> Result<String, AppError> {
    Ok(paths::home()?.to_string_lossy().into_owned())
}

/// Lists all projects in the ~/.claude/projects directory
#[tauri::command]
pub async fn projects_list() -> Result<Vec<Project>, AppError> {
    blocking("list projects", projects::list).await
}

/// Returns the subset of `paths` that are existing directories, so the UI can
/// drop workspaces whose folder was deleted or moved.
#[tauri::command]
pub async fn folders_existing(paths: Vec<String>) -> Result<Vec<String>, AppError> {
    // A missing network drive can stall `is_dir`.
    blocking("check paths", move || Ok(projects::existing_dirs(paths))).await
}

/// Deletes a project's entire history — the ~/.claude/projects/<id> directory
/// and all its session transcripts. Irreversible.
#[tauri::command]
pub async fn projects_delete(project_id: String) -> Result<(), AppError> {
    blocking("delete project", move || {
        projects::delete_project(project_id)
    })
    .await
}

/// Gets sessions for a specific project
#[tauri::command]
pub async fn sessions_list(project_id: String) -> Result<Vec<Session>, AppError> {
    blocking("get project sessions", move || {
        projects::sessions(project_id)
    })
    .await
}

/// The sessions with these ids that are still on disk: a card's earlier conversations.
#[tauri::command]
pub async fn sessions_describe(ids: Vec<String>) -> Result<Vec<Session>, AppError> {
    blocking("describe sessions", move || projects::sessions_by_id(&ids)).await
}

/// Deletes a single session: its <id>.jsonl transcript and, best-effort, the
/// matching ~/.claude/todos/<id>.json. Irreversible.
#[tauri::command]
pub async fn sessions_delete(project_id: String, session_id: String) -> Result<(), AppError> {
    blocking("delete session", move || {
        projects::delete_session(project_id, session_id)
    })
    .await
}

/// Names a session the way Claude Code's rename does, so `claude --resume` shows it too.
#[tauri::command]
pub async fn sessions_rename(
    project_id: String,
    session_id: String,
    title: String,
) -> Result<(), AppError> {
    blocking("rename session", move || {
        projects::rename_session(project_id, session_id, title)
    })
    .await
}

/// What a session sends the model on its next turn: its turns and their sizes.
#[tauri::command]
pub async fn sessions_context(
    project_id: String,
    session_id: String,
) -> Result<SessionContext, AppError> {
    blocking("read session context", move || {
        projects::session_context(project_id, session_id)
    })
    .await
}

/// Saves a trimmed copy of a session beside it as the new session
/// `new_session_id`, named `title`. The original is left as it was.
#[tauri::command]
pub async fn sessions_trim(
    project_id: String,
    session_id: String,
    trim: Trim,
    new_session_id: String,
    title: String,
) -> Result<Session, AppError> {
    blocking("trim session", move || {
        projects::trim_session(project_id, session_id, trim, new_session_id, title)
    })
    .await
}

/// Loads the JSONL history for a specific session
#[tauri::command]
pub async fn sessions_history(
    session_id: String,
    project_id: String,
) -> Result<Vec<serde_json::Value>, AppError> {
    blocking("load session history", move || {
        projects::session_history(session_id, project_id)
    })
    .await
}
