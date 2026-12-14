//! Files under `~/.claude` as the Files view sees them: list a folder, read and
//! write a file, and search by name.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::infra::{paths, settings_file};

/// Represents a file or directory entry
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
pub struct FileEntry {
    /// The name of the file or directory
    pub name: String,
    /// The full path
    pub path: String,
    /// Whether this is a directory
    pub is_directory: bool,
    /// File size in bytes (0 for directories)
    pub size: u64,
    /// File extension (if applicable)
    pub extension: Option<String>,
}

/// Reads a text file inside `~/.claude`.
pub fn read(path: &str) -> Result<String, String> {
    read_in(&paths::existing_claude_dir()?, path)
}

/// Overwrites an existing file inside `~/.claude`.
pub fn write(path: &str, content: &str) -> Result<(), String> {
    write_in(&paths::existing_claude_dir()?, path, content)
}

fn read_in(root: &Path, path: &str) -> Result<String, String> {
    let file = file_inside(root, path)?;
    let bytes = fs::read(&file).map_err(|e| format!("Could not read {path}: {e}"))?;
    String::from_utf8(bytes)
        .map_err(|_| "This file isn't UTF-8 text, so it can't be edited here.".to_string())
}

fn write_in(root: &Path, path: &str, content: &str) -> Result<(), String> {
    let file = file_inside(root, path)?;
    settings_file::replace(&file, content).map_err(|e| format!("Could not save {path}: {e}"))
}

/// `path` resolved (`..` and links followed) if it's an existing file under
/// `root`, which must itself be canonical.
fn file_inside(root: &Path, path: &str) -> Result<PathBuf, String> {
    let file = Path::new(path)
        .canonicalize()
        .map_err(|e| format!("Could not open {path}: {e}"))?;
    if !file.starts_with(root) || !file.is_file() {
        return Err(format!("{path} isn't a file inside ~/.claude."));
    }
    Ok(file)
}

/// Lists files and directories in a given path
pub fn list_directory(directory_path: String) -> Result<Vec<FileEntry>, String> {
    log::info!("Listing directory contents: '{}'", directory_path);

    // Check if path is empty
    if directory_path.trim().is_empty() {
        log::error!("Directory path is empty or whitespace");
        return Err("Directory path cannot be empty".to_string());
    }

    let path = PathBuf::from(&directory_path);
    log::debug!("Resolved path: {:?}", path);

    if !path.exists() {
        log::error!("Path does not exist: {:?}", path);
        return Err(format!("Path does not exist: {}", directory_path));
    }

    if !path.is_dir() {
        log::error!("Path is not a directory: {:?}", path);
        return Err(format!("Path is not a directory: {}", directory_path));
    }

    let mut entries = Vec::new();

    let dir_entries =
        fs::read_dir(&path).map_err(|e| format!("Failed to read directory: {}", e))?;

    for entry in dir_entries {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let entry_path = entry.path();
        let metadata = entry
            .metadata()
            .map_err(|e| format!("Failed to read metadata: {}", e))?;

        // Skip hidden files/directories unless they are .claude directories
        if let Some(name) = entry_path.file_name().and_then(|n| n.to_str()) {
            if name.starts_with('.') && name != ".claude" {
                continue;
            }
        }

        let name = entry_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("")
            .to_string();

        let extension = if metadata.is_file() {
            entry_path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.to_string())
        } else {
            None
        };

        entries.push(FileEntry {
            name,
            path: entry_path.to_string_lossy().to_string(),
            is_directory: metadata.is_dir(),
            size: metadata.len(),
            extension,
        });
    }

    // Sort: directories first, then files, alphabetically within each group
    entries.sort_by(|a, b| match (a.is_directory, b.is_directory) {
        (true, false) => std::cmp::Ordering::Less,
        (false, true) => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });

    Ok(entries)
}

/// Search for files and directories matching a pattern
pub fn search(base_path: String, query: String) -> Result<Vec<FileEntry>, String> {
    log::info!("Searching files in '{}' for: '{}'", base_path, query);

    // Check if path is empty
    if base_path.trim().is_empty() {
        log::error!("Base path is empty or whitespace");
        return Err("Base path cannot be empty".to_string());
    }

    // Check if query is empty
    if query.trim().is_empty() {
        log::warn!("Search query is empty, returning empty results");
        return Ok(Vec::new());
    }

    let path = PathBuf::from(&base_path);
    log::debug!("Resolved search base path: {:?}", path);

    if !path.exists() {
        log::error!("Base path does not exist: {:?}", path);
        return Err(format!("Path does not exist: {}", base_path));
    }

    let query_lower = query.to_lowercase();
    let mut results = Vec::new();

    search_files_recursive(&path, &path, &query_lower, &mut results, 0)?;

    // Sort by relevance: exact matches first, then by name
    results.sort_by(|a, b| {
        let a_exact = a.name.to_lowercase() == query_lower;
        let b_exact = b.name.to_lowercase() == query_lower;

        match (a_exact, b_exact) {
            (true, false) => std::cmp::Ordering::Less,
            (false, true) => std::cmp::Ordering::Greater,
            _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
        }
    });

    // Limit results to prevent overwhelming the UI
    results.truncate(50);

    Ok(results)
}

fn search_files_recursive(
    current_path: &PathBuf,
    base_path: &PathBuf,
    query: &str,
    results: &mut Vec<FileEntry>,
    depth: usize,
) -> Result<(), String> {
    // Limit recursion depth to prevent excessive searching
    if depth > 5 || results.len() >= 50 {
        return Ok(());
    }

    let entries = fs::read_dir(current_path)
        .map_err(|e| format!("Failed to read directory {:?}: {}", current_path, e))?;

    for entry in entries {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let entry_path = entry.path();

        // Skip hidden files/directories
        if let Some(name) = entry_path.file_name().and_then(|n| n.to_str()) {
            if name.starts_with('.') {
                continue;
            }

            // Check if name matches query
            if name.to_lowercase().contains(query) {
                let metadata = entry
                    .metadata()
                    .map_err(|e| format!("Failed to read metadata: {}", e))?;

                let extension = if metadata.is_file() {
                    entry_path
                        .extension()
                        .and_then(|e| e.to_str())
                        .map(|e| e.to_string())
                } else {
                    None
                };

                results.push(FileEntry {
                    name: name.to_string(),
                    path: entry_path.to_string_lossy().to_string(),
                    is_directory: metadata.is_dir(),
                    size: metadata.len(),
                    extension,
                });
            }
        }

        // Recurse into directories
        if entry_path.is_dir() {
            // Skip common directories that shouldn't be searched
            if let Some(dir_name) = entry_path.file_name().and_then(|n| n.to_str()) {
                if matches!(
                    dir_name,
                    "node_modules" | "target" | ".git" | "dist" | "build" | ".next" | "__pycache__"
                ) {
                    continue;
                }
            }

            search_files_recursive(&entry_path, base_path, query, results, depth + 1)?;
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    /// A canonical `.claude` root holding `CLAUDE.md`, plus a file beside it.
    fn setup() -> (TempDir, PathBuf) {
        let tmp = TempDir::new().unwrap();
        let root = tmp.path().join(".claude");
        fs::create_dir(&root).unwrap();
        fs::write(root.join("CLAUDE.md"), "# rules").unwrap();
        fs::write(tmp.path().join("secret.txt"), "outside").unwrap();
        let root = root.canonicalize().unwrap();
        (tmp, root)
    }

    fn s(p: &Path) -> String {
        p.to_string_lossy().into_owned()
    }

    #[test]
    fn reads_and_writes_inside_the_root() {
        let (_tmp, root) = setup();
        let file = s(&root.join("CLAUDE.md"));
        assert_eq!(read_in(&root, &file).unwrap(), "# rules");
        write_in(&root, &file, "# new").unwrap();
        assert_eq!(read_in(&root, &file).unwrap(), "# new");
        // Replaced in one step, leaving nothing beside it.
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
    }

    #[test]
    fn refuses_files_outside_the_root() {
        let (tmp, root) = setup();
        let outside = s(&tmp.path().join("secret.txt"));
        let escape = s(&root.join("..").join("secret.txt"));
        for path in [&outside, &escape] {
            assert!(read_in(&root, path).is_err());
            assert!(write_in(&root, path, "x").is_err());
        }
        assert_eq!(
            fs::read_to_string(tmp.path().join("secret.txt")).unwrap(),
            "outside"
        );
    }

    #[test]
    fn refuses_folders_and_missing_files() {
        let (_tmp, root) = setup();
        assert!(read_in(&root, &s(&root)).is_err());
        let missing = s(&root.join("new.md"));
        assert!(write_in(&root, &missing, "x").is_err());
        assert!(!root.join("new.md").exists());
    }

    #[test]
    fn explains_files_that_are_not_text() {
        let (_tmp, root) = setup();
        let file = root.join("image.bin");
        fs::write(&file, [0xff, 0xfe, 0x00, 0x80]).unwrap();
        let err = read_in(&root, &s(&file)).unwrap_err();
        assert!(err.contains("isn't UTF-8"), "{err}");
    }
}
