//! Opt-in install of Claude Code status hooks.
//!
//! When enabled (user-triggered), this writes a small PowerShell helper and
//! merges hook entries into ~/.claude/settings.json for the Notification / Stop /
//! SubagentStop / UserPromptSubmit events. Each hook appends the event JSON to
//! ~/.noir/hook-events.jsonl, which `status::spawn_hook_watcher` tails to light
//! up the needs-you/finished status. Merge/remove is non-destructive to any
//! existing user hooks (noir only touches entries whose command runs its helper).

use serde_json::{json, Value};

const NOIR_HOOK_PS1: &str = r#"$ErrorActionPreference = 'SilentlyContinue'
$payload = [Console]::In.ReadToEnd()
if ($payload) {
    $dir = Join-Path $HOME '.noir'
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    try {
        $obj = $payload | ConvertFrom-Json
        if ($env:NOIR_AGENT_ID) {
            $obj | Add-Member -NotePropertyName noir_agent_id -NotePropertyValue $env:NOIR_AGENT_ID -Force
        }
        $line = $obj | ConvertTo-Json -Compress -Depth 25
    } catch {
        $line = ($payload -replace "`r?`n", ' ')
    }
    Add-Content -Path (Join-Path $dir 'hook-events.jsonl') -Value $line
}
"#;

const HOOK_EVENTS: [&str; 4] = ["Notification", "Stop", "SubagentStop", "UserPromptSubmit"];

pub(crate) fn is_noir_group(group: &Value) -> bool {
    group
        .get("hooks")
        .and_then(|h| h.as_array())
        .map(|hs| {
            hs.iter().any(|h| {
                h.get("command")
                    .and_then(|c| c.as_str())
                    .map(|c| c.contains("noir-hook"))
                    .unwrap_or(false)
            })
        })
        .unwrap_or(false)
}

#[tauri::command]
pub fn install_status_hooks() -> Result<(), String> {
    let home = dirs::home_dir().ok_or("could not resolve home directory")?;

    // 1. Write the helper script.
    let hooks_dir = home.join(".noir").join("hooks");
    std::fs::create_dir_all(&hooks_dir).map_err(|e| e.to_string())?;
    let script_path = hooks_dir.join("noir-hook.ps1");
    std::fs::write(&script_path, NOIR_HOOK_PS1).map_err(|e| e.to_string())?;

    // 2. Merge hook entries into ~/.claude/settings.json.
    let settings_path = home.join(".claude").join("settings.json");
    let mut root: Value = if settings_path.exists() {
        let s = std::fs::read_to_string(&settings_path).map_err(|e| e.to_string())?;
        if s.trim().is_empty() {
            json!({})
        } else {
            // Never clobber a settings file we can't parse — refuse instead.
            serde_json::from_str(&s).map_err(|e| {
                format!(
                    "~/.claude/settings.json is not valid JSON ({e}); fix it before enabling hooks."
                )
            })?
        }
    } else {
        json!({})
    };
    if !root.is_object() {
        root = json!({});
    }

    let command = format!(
        "powershell -NoProfile -ExecutionPolicy Bypass -File \"{}\"",
        script_path.to_string_lossy()
    );

    let obj = root.as_object_mut().unwrap();
    let hooks = obj.entry("hooks").or_insert_with(|| json!({}));
    if !hooks.is_object() {
        *hooks = json!({});
    }
    let hooks_obj = hooks.as_object_mut().unwrap();

    for event in HOOK_EVENTS {
        let arr = hooks_obj.entry(event.to_string()).or_insert_with(|| json!([]));
        if !arr.is_array() {
            *arr = json!([]);
        }
        let a = arr.as_array_mut().unwrap();
        if !a.iter().any(is_noir_group) {
            a.push(json!({ "hooks": [ { "type": "command", "command": command.clone() } ] }));
        }
    }

    if let Some(parent) = settings_path.parent() {
        std::fs::create_dir_all(parent).ok();
    }
    // Back up the existing settings before touching it.
    if settings_path.exists() {
        let _ = std::fs::copy(
            &settings_path,
            settings_path.with_file_name("settings.json.noir-bak"),
        );
    }
    let out = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?;
    std::fs::write(&settings_path, out).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn uninstall_status_hooks() -> Result<(), String> {
    let home = dirs::home_dir().ok_or("could not resolve home directory")?;
    let settings_path = home.join(".claude").join("settings.json");
    if !settings_path.exists() {
        return Ok(());
    }
    let s = std::fs::read_to_string(&settings_path).map_err(|e| e.to_string())?;
    let mut root: Value = serde_json::from_str(&s).map_err(|e| e.to_string())?;

    if let Some(hooks) = root.get_mut("hooks").and_then(|h| h.as_object_mut()) {
        let events: Vec<String> = hooks.keys().cloned().collect();
        for event in events {
            if let Some(arr) = hooks.get_mut(&event).and_then(|a| a.as_array_mut()) {
                arr.retain(|group| !is_noir_group(group));
                if arr.is_empty() {
                    hooks.remove(&event);
                }
            }
        }
    }

    let out = serde_json::to_string_pretty(&root).map_err(|e| e.to_string())?;
    std::fs::write(&settings_path, out).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn status_hooks_installed() -> Result<bool, String> {
    let home = dirs::home_dir().ok_or("could not resolve home directory")?;
    let settings_path = home.join(".claude").join("settings.json");
    if !settings_path.exists() {
        return Ok(false);
    }
    let s = std::fs::read_to_string(&settings_path).map_err(|e| e.to_string())?;
    Ok(s.contains("noir-hook"))
}
