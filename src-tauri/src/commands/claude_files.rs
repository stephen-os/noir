//! Commands for files under `~/.claude` (the Files view) and file search.

use super::blocking;
use crate::domain::claude_files::{self, FileEntry};

/// Reads a specific CLAUDE.md file by its absolute path
#[tauri::command]
pub async fn read_claude_md_file(file_path: String) -> Result<String, String> {
    blocking("read file", move || claude_files::read_file(file_path)).await
}

/// Saves a specific CLAUDE.md file by its absolute path
#[tauri::command]
pub async fn save_claude_md_file(file_path: String, content: String) -> Result<String, String> {
    blocking("save file", move || {
        claude_files::write_file(file_path, content)
    })
    .await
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
