//! Commands for files under `~/.claude` (the Files view) and file search.

use super::blocking;
use crate::domain::claude_files::{self, FileEntry};
use crate::infra::paths;

/// `~/.claude`, the root of the Files view.
#[tauri::command]
pub fn files_root() -> Result<String, String> {
    Ok(paths::claude_dir()?.to_string_lossy().into_owned())
}

/// Reads a text file inside `~/.claude`.
#[tauri::command]
pub async fn files_read(path: String) -> Result<String, String> {
    blocking("read file", move || claude_files::read(&path)).await
}

/// Overwrites an existing file inside `~/.claude`.
#[tauri::command]
pub async fn files_write(path: String, content: String) -> Result<(), String> {
    blocking("save file", move || claude_files::write(&path, &content)).await
}

/// Lists files and directories in a given path
#[tauri::command]
pub async fn list_directory_contents(directory_path: String) -> Result<Vec<FileEntry>, String> {
    blocking("list folder", move || {
        claude_files::list_directory(directory_path)
    })
    .await
}

/// Search for files and directories matching a pattern
#[tauri::command]
pub async fn search_files(base_path: String, query: String) -> Result<Vec<FileEntry>, String> {
    blocking("search files", move || {
        claude_files::search(base_path, query)
    })
    .await
}
