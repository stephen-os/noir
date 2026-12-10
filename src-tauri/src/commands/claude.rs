use super::hooks::split_noir_groups;
use crate::infra::{paths, settings_file};
use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

/// Represents the settings from ~/.claude/settings.json
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClaudeSettings {
    #[serde(flatten)]
    pub data: serde_json::Value,
}

impl Default for ClaudeSettings {
    fn default() -> Self {
        Self {
            data: serde_json::json!({}),
        }
    }
}

/// Represents a file or directory entry
#[derive(Debug, Clone, Serialize, Deserialize)]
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

/// Reads the Claude settings file
#[tauri::command]
pub async fn get_claude_settings() -> Result<ClaudeSettings, String> {
    log::info!("Reading Claude settings");

    let claude_dir = paths::existing_claude_dir()?;
    let settings_path = claude_dir.join("settings.json");

    if !settings_path.exists() {
        log::warn!("Settings file not found, returning empty settings");
        return Ok(ClaudeSettings {
            data: serde_json::json!({}),
        });
    }

    let content = fs::read_to_string(&settings_path)
        .map_err(|e| format!("Failed to read settings file: {}", e))?;

    let data: serde_json::Value = serde_json::from_str(&content)
        .map_err(|e| format!("Failed to parse settings JSON: {}", e))?;

    Ok(ClaudeSettings { data })
}

/// Applies an editor patch to settings.json's object. Top-level keys are replaced
/// and `null` removes a key. `permissions` merges one level deeper, so entries the
/// editor doesn't manage (`ask`, `defaultMode`, `additionalDirectories`) survive.
fn merge_settings_patch(
    settings: &mut serde_json::Map<String, serde_json::Value>,
    patch: serde_json::Map<String, serde_json::Value>,
) {
    for (key, value) in patch {
        match value {
            serde_json::Value::Null => {
                settings.shift_remove(&key);
            }
            serde_json::Value::Object(sub) if key == "permissions" => {
                let entry = settings.entry(key).or_insert_with(|| serde_json::json!({}));
                if !entry.is_object() {
                    *entry = serde_json::json!({});
                }
                let perms = entry.as_object_mut().expect("ensured object above");
                for (k, v) in sub {
                    if v.is_null() {
                        perms.shift_remove(&k);
                    } else {
                        perms.insert(k, v);
                    }
                }
            }
            value => {
                settings.insert(key, value);
            }
        }
    }
}

/// Merges the keys the user changed into ~/.claude/settings.json and returns the
/// merged settings. The file is re-read first, so changes made since the editor
/// loaded it (by Claude Code or noir's hooks) are kept.
#[tauri::command]
pub async fn save_claude_settings(
    patch: serde_json::Map<String, serde_json::Value>,
) -> Result<serde_json::Value, String> {
    log::info!("Saving Claude settings");
    let path = paths::claude_settings_file()?;
    Ok(settings_file::update(&path, |settings| {
        merge_settings_patch(settings, patch);
        Ok(())
    })?)
}

/// Reads a specific CLAUDE.md file by its absolute path
#[tauri::command]
pub async fn read_claude_md_file(file_path: String) -> Result<String, String> {
    log::info!("Reading CLAUDE.md file: {}", file_path);

    let path = PathBuf::from(&file_path);
    if !path.exists() {
        return Err(format!("File does not exist: {}", file_path));
    }

    fs::read_to_string(&path).map_err(|e| format!("Failed to read file: {}", e))
}

/// Saves a specific CLAUDE.md file by its absolute path
#[tauri::command]
pub async fn save_claude_md_file(file_path: String, content: String) -> Result<String, String> {
    log::info!("Saving CLAUDE.md file: {}", file_path);

    let path = PathBuf::from(&file_path);

    // Ensure the parent directory exists
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create parent directory: {}", e))?;
    }

    fs::write(&path, content).map_err(|e| format!("Failed to write file: {}", e))?;

    Ok("File saved successfully".to_string())
}

/// Lists files and directories in a given path
#[tauri::command]
pub async fn list_directory_contents(directory_path: String) -> Result<Vec<FileEntry>, String> {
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
#[tauri::command]
pub async fn search_files(base_path: String, query: String) -> Result<Vec<FileEntry>, String> {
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

/// The settings file that holds hooks for a scope: `user` is ~/.claude,
/// `project` and `local` are the project's `.claude/settings[.local].json`.
fn hooks_settings_path(scope: &str, project_path: Option<String>) -> Result<PathBuf, String> {
    let project = |what: &str| {
        project_path
            .clone()
            .map(|p| PathBuf::from(p).join(".claude"))
            .ok_or(format!("Project path required for {what} scope"))
    };
    match scope {
        "user" => Ok(paths::claude_settings_file()?),
        "project" => Ok(project("project")?.join("settings.json")),
        "local" => Ok(project("local")?.join("settings.local.json")),
        _ => Err("Invalid scope".to_string()),
    }
}

/// Gets hooks configuration from settings at specified scope
#[tauri::command]
pub async fn get_hooks_config(
    scope: String,
    project_path: Option<String>,
) -> Result<serde_json::Value, String> {
    log::info!(
        "Getting hooks config for scope: {}, project: {:?}",
        scope,
        project_path
    );
    let path = hooks_settings_path(&scope, project_path)?;
    let settings = settings_file::read(&path)?;
    Ok(settings
        .get("hooks")
        .cloned()
        .unwrap_or_else(|| serde_json::json!({})))
}

/// Merges the events the hooks editor sends into the existing `hooks` object.
/// Events it doesn't send are kept, an event left with no groups is removed, and
/// noir's own status-hook commands stay exactly as they are on disk (the
/// Dashboard toggle owns them), even inside a group shared with user commands.
fn merge_hooks_config(
    existing: Option<&serde_json::Value>,
    incoming: serde_json::Map<String, serde_json::Value>,
) -> serde_json::Value {
    let mut merged = existing
        .and_then(|h| h.as_object())
        .cloned()
        .unwrap_or_default();
    for (event, groups) in incoming {
        let on_disk = merged
            .get(&event)
            .and_then(|g| g.as_array())
            .cloned()
            .unwrap_or_default();
        let (_, noir_groups) = split_noir_groups(&on_disk);
        let (mut next, _) = split_noir_groups(groups.as_array().map(Vec::as_slice).unwrap_or(&[]));
        next.extend(noir_groups);
        if next.is_empty() {
            merged.shift_remove(&event);
        } else {
            merged.insert(event, serde_json::Value::Array(next));
        }
    }
    serde_json::Value::Object(merged)
}

/// Updates hooks configuration in settings at specified scope
#[tauri::command]
pub async fn update_hooks_config(
    scope: String,
    hooks: serde_json::Map<String, serde_json::Value>,
    project_path: Option<String>,
) -> Result<String, String> {
    log::info!(
        "Updating hooks config for scope: {}, project: {:?}",
        scope,
        project_path
    );
    let path = hooks_settings_path(&scope, project_path)?;
    settings_file::update(&path, |settings| {
        let merged = merge_hooks_config(settings.get("hooks"), hooks);
        settings.insert("hooks".to_string(), merged);
        Ok(())
    })?;
    Ok("Hooks configuration updated successfully".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn patch(v: serde_json::Value) -> serde_json::Map<String, serde_json::Value> {
        v.as_object().unwrap().clone()
    }

    /// Applies a patch to a settings value in place (the real function takes the object).
    fn merge_settings_patch(
        s: &mut serde_json::Value,
        p: serde_json::Map<String, serde_json::Value>,
    ) -> Result<(), ()> {
        super::merge_settings_patch(s.as_object_mut().ok_or(())?, p);
        Ok(())
    }

    #[test]
    fn settings_patch_keeps_keys_it_does_not_mention() {
        let mut s = json!({ "model": "opus", "hooks": { "Stop": [] }, "verbose": false });
        merge_settings_patch(&mut s, patch(json!({ "verbose": true }))).unwrap();
        assert_eq!(
            s,
            json!({ "model": "opus", "hooks": { "Stop": [] }, "verbose": true })
        );
    }

    #[test]
    fn settings_patch_merges_permissions_one_level_deep() {
        let mut s = json!({ "permissions": {
            "allow": ["Read"], "deny": [], "ask": ["Bash"],
            "defaultMode": "plan", "additionalDirectories": ["C:/work"]
        }});
        merge_settings_patch(
            &mut s,
            patch(json!({ "permissions": { "allow": ["Read", "Edit"] } })),
        )
        .unwrap();
        assert_eq!(
            s["permissions"],
            json!({ "allow": ["Read", "Edit"], "deny": [], "ask": ["Bash"],
                    "defaultMode": "plan", "additionalDirectories": ["C:/work"] })
        );
    }

    #[test]
    fn settings_patch_null_removes_key() {
        let mut s =
            json!({ "apiKeyHelper": "x", "permissions": { "allow": [], "deny": ["Bash"] } });
        merge_settings_patch(
            &mut s,
            patch(json!({ "apiKeyHelper": null, "permissions": { "deny": null } })),
        )
        .unwrap();
        assert_eq!(s, json!({ "permissions": { "allow": [] } }));
    }

    #[test]
    fn settings_patch_replaces_env_wholesale() {
        let mut s = json!({ "env": { "OLD": "1", "KEEP": "2" } });
        merge_settings_patch(
            &mut s,
            patch(json!({ "env": { "KEEP": "2", "EMPTY": "" } })),
        )
        .unwrap();
        assert_eq!(s["env"], json!({ "KEEP": "2", "EMPTY": "" }));
    }

    #[test]
    fn settings_patch_creates_permissions_when_missing() {
        let mut s = json!({});
        merge_settings_patch(
            &mut s,
            patch(json!({ "permissions": { "allow": ["Read"] } })),
        )
        .unwrap();
        assert_eq!(s, json!({ "permissions": { "allow": ["Read"] } }));
    }

    fn noir_group(event: &str) -> serde_json::Value {
        json!({ "hooks": [{ "type": "command",
            "command": format!("powershell -File C:/Users/x/.noir/hooks/noir-hook.ps1 {}", event) }] })
    }

    fn user_group(cmd: &str) -> serde_json::Value {
        json!({ "hooks": [{ "type": "command", "command": cmd }] })
    }

    #[test]
    fn hooks_merge_keeps_events_the_editor_does_not_send() {
        let existing = json!({
            "UserPromptSubmit": [noir_group("UserPromptSubmit")],
            "SessionStart": [user_group("echo hi")],
            "Stop": [user_group("old")]
        });
        let merged = merge_hooks_config(
            Some(&existing),
            patch(json!({ "Stop": [user_group("new")] })),
        );
        assert_eq!(
            merged["UserPromptSubmit"],
            json!([noir_group("UserPromptSubmit")])
        );
        assert_eq!(merged["SessionStart"], json!([user_group("echo hi")]));
        assert_eq!(merged["Stop"], json!([user_group("new")]));
    }

    #[test]
    fn hooks_merge_keeps_noir_groups_the_editor_dropped() {
        let existing = json!({ "Stop": [user_group("mine"), noir_group("Stop")] });
        let merged = merge_hooks_config(Some(&existing), patch(json!({ "Stop": [] })));
        assert_eq!(merged["Stop"], json!([noir_group("Stop")]));
    }

    #[test]
    fn hooks_merge_does_not_duplicate_noir_groups_sent_back() {
        let existing = json!({ "Stop": [noir_group("Stop")] });
        let merged = merge_hooks_config(
            Some(&existing),
            patch(json!({ "Stop": [user_group("mine"), noir_group("Stop")] })),
        );
        assert_eq!(
            merged["Stop"],
            json!([user_group("mine"), noir_group("Stop")])
        );
    }

    #[test]
    fn hooks_merge_does_not_resurrect_uninstalled_noir_groups() {
        let existing = json!({ "Stop": [user_group("mine")] });
        let merged = merge_hooks_config(
            Some(&existing),
            patch(json!({ "Stop": [user_group("mine"), noir_group("Stop")] })),
        );
        assert_eq!(merged["Stop"], json!([user_group("mine")]));
    }

    #[test]
    fn hooks_merge_follows_the_editor_inside_mixed_groups() {
        let noir_cmd = noir_group("Stop")["hooks"][0].clone();
        let existing = json!({ "Stop": [
            { "matcher": "m", "hooks": [noir_cmd.clone(), { "type": "command", "command": "userX" }] }
        ]});
        // The editor hides noir's command; the user deleted userX.
        let deleted = merge_hooks_config(Some(&existing), patch(json!({ "Stop": [] })));
        assert_eq!(
            deleted["Stop"],
            json!([{ "matcher": "m", "hooks": [noir_cmd.clone()] }])
        );
        // The user edited userX instead: no duplicate of the old command.
        let edited = merge_hooks_config(
            Some(&existing),
            patch(
                json!({ "Stop": [{ "matcher": "m", "hooks": [{ "type": "command", "command": "userY" }] }] }),
            ),
        );
        assert_eq!(
            edited["Stop"],
            json!([
                { "matcher": "m", "hooks": [{ "type": "command", "command": "userY" }] },
                { "matcher": "m", "hooks": [noir_cmd] }
            ])
        );
    }

    #[test]
    fn hooks_merge_removes_events_left_empty() {
        let existing = json!({ "PreToolUse": [user_group("x")], "Stop": [user_group("y")] });
        let merged = merge_hooks_config(Some(&existing), patch(json!({ "PreToolUse": [] })));
        assert_eq!(merged, json!({ "Stop": [user_group("y")] }));
    }

    #[test]
    fn settings_patch_keeps_the_files_key_order() {
        let mut s: serde_json::Value =
            serde_json::from_str(r#"{"zeta":1,"env":{"B":"1","A":"2"},"alpha":2}"#).unwrap();
        merge_settings_patch(&mut s, patch(json!({ "mid": 3 }))).unwrap();
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            r#"{"zeta":1,"env":{"B":"1","A":"2"},"alpha":2,"mid":3}"#
        );
    }

    #[test]
    fn settings_patch_removal_keeps_the_remaining_order() {
        let mut s: serde_json::Value =
            serde_json::from_str(r#"{"a":1,"b":2,"c":3,"permissions":{"x":1,"y":2,"z":3}}"#)
                .unwrap();
        merge_settings_patch(
            &mut s,
            patch(json!({ "a": null, "permissions": { "x": null } })),
        )
        .unwrap();
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            r#"{"b":2,"c":3,"permissions":{"y":2,"z":3}}"#
        );
    }
}
