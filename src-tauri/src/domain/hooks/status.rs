//! Opt-in install of Claude Code status hooks.
//!
//! When enabled (user-triggered), this writes a small PowerShell helper and
//! merges hook entries into ~/.claude/settings.json for the Notification / Stop /
//! SubagentStop / UserPromptSubmit events. Each hook appends the event JSON to
//! ~/.noir/hook-events.jsonl, which `commands::status::spawn_hook_watcher` tails to light
//! up the needs-you/finished status. Merge/remove is non-destructive to any
//! existing user hooks (noir only touches entries whose command runs its helper).

use serde_json::{json, Value};

use crate::infra::{paths, settings_file};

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

fn is_noir_command(hook: &Value) -> bool {
    hook.get("command")
        .and_then(|c| c.as_str())
        .map(|c| c.contains("noir-hook"))
        .unwrap_or(false)
}

fn is_noir_group(group: &Value) -> bool {
    group
        .get("hooks")
        .and_then(|h| h.as_array())
        .map(|hs| hs.iter().any(is_noir_command))
        .unwrap_or(false)
}

/// Splits an event's matcher groups into the user's part and noir's part,
/// command by command, so a group mixing both keeps its user commands. Each
/// half keeps the group's other fields (e.g. `matcher`); emptied groups are
/// dropped. Entries that aren't matcher groups count as the user's.
pub(crate) fn split_noir_groups(groups: &[Value]) -> (Vec<Value>, Vec<Value>) {
    let mut user = Vec::new();
    let mut noir = Vec::new();
    for group in groups {
        let Some(hooks) = group.get("hooks").and_then(|h| h.as_array()) else {
            user.push(group.clone());
            continue;
        };
        let (noir_hooks, user_hooks): (Vec<Value>, Vec<Value>) =
            hooks.iter().cloned().partition(is_noir_command);
        for (part, out) in [(user_hooks, &mut user), (noir_hooks, &mut noir)] {
            if !part.is_empty() {
                let mut g = group.clone();
                g["hooks"] = Value::Array(part);
                out.push(g);
            }
        }
    }
    (user, noir)
}

pub fn install() -> Result<(), String> {
    // 1. Write the helper script.
    let hooks_dir = paths::noir_hooks_dir()?;
    std::fs::create_dir_all(&hooks_dir).map_err(|e| e.to_string())?;
    let script_path = hooks_dir.join("noir-hook.ps1");
    std::fs::write(&script_path, NOIR_HOOK_PS1).map_err(|e| e.to_string())?;

    // 2. Add noir's hook to each event in ~/.claude/settings.json.
    let command = format!(
        "powershell -NoProfile -ExecutionPolicy Bypass -File \"{}\"",
        script_path.to_string_lossy()
    );
    settings_file::update(&paths::claude_settings_file()?, |root| {
        let hooks = root.entry("hooks").or_insert_with(|| json!({}));
        if !hooks.is_object() {
            *hooks = json!({});
        }
        let hooks_obj = hooks.as_object_mut().expect("ensured object above");
        for event in HOOK_EVENTS {
            let arr = hooks_obj
                .entry(event.to_string())
                .or_insert_with(|| json!([]));
            if !arr.is_array() {
                *arr = json!([]);
            }
            let a = arr.as_array_mut().expect("ensured array above");
            if !a.iter().any(is_noir_group) {
                a.push(json!({ "hooks": [ { "type": "command", "command": command.clone() } ] }));
            }
        }
        Ok(())
    })?;
    Ok(())
}

pub fn uninstall() -> Result<(), String> {
    let settings_path = paths::claude_settings_file()?;
    if !settings_path.exists() {
        return Ok(());
    }
    settings_file::update(&settings_path, |root| {
        if let Some(hooks) = root.get_mut("hooks").and_then(|h| h.as_object_mut()) {
            let events: Vec<String> = hooks.keys().cloned().collect();
            for event in events {
                if let Some(arr) = hooks.get_mut(&event).and_then(|a| a.as_array_mut()) {
                    let (user, _) = split_noir_groups(arr);
                    if user.is_empty() {
                        hooks.shift_remove(&event);
                    } else {
                        *arr = user;
                    }
                }
            }
        }
        Ok(())
    })?;
    Ok(())
}

/// Whether any event in ~/.claude/settings.json has noir's hook, checked the same
/// way install and uninstall find it (not by searching the raw text).
pub fn installed() -> Result<bool, String> {
    let settings = settings_file::read(&paths::claude_settings_file()?)?;
    Ok(has_noir_hook(&settings))
}

fn has_noir_hook(settings: &serde_json::Map<String, Value>) -> bool {
    settings
        .get("hooks")
        .and_then(|h| h.as_object())
        .is_some_and(|events| {
            events
                .values()
                .filter_map(|groups| groups.as_array())
                .any(|groups| groups.iter().any(is_noir_group))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cmd(c: &str) -> Value {
        json!({ "type": "command", "command": c })
    }

    #[test]
    fn split_keeps_user_commands_from_a_mixed_group() {
        let noir = cmd("powershell -File C:/x/.noir/hooks/noir-hook.ps1");
        let groups = vec![
            json!({ "matcher": "m", "hooks": [noir.clone(), cmd("userX")] }),
            json!({ "hooks": [cmd("userY")] }),
            json!({ "hooks": [noir.clone()] }),
        ];
        let (user, noir_part) = split_noir_groups(&groups);
        assert_eq!(
            user,
            vec![
                json!({ "matcher": "m", "hooks": [cmd("userX")] }),
                json!({ "hooks": [cmd("userY")] }),
            ]
        );
        assert_eq!(
            noir_part,
            vec![
                json!({ "matcher": "m", "hooks": [noir.clone()] }),
                json!({ "hooks": [noir] })
            ]
        );
    }

    #[test]
    fn installed_looks_for_noir_hook_commands_not_text() {
        let noir = cmd("powershell -File C:/x/.noir/hooks/noir-hook.ps1");
        let with = json!({ "hooks": { "Stop": [{ "hooks": [noir] }] } });
        assert!(has_noir_hook(with.as_object().unwrap()));
        // Only mentioned in some other key: not installed.
        let mention = json!({ "note": "noir-hook", "hooks": { "Stop": [] } });
        assert!(!has_noir_hook(mention.as_object().unwrap()));
        assert!(!has_noir_hook(&serde_json::Map::new()));
    }

    #[test]
    fn split_treats_non_group_entries_as_the_users() {
        let flat = cmd("echo legacy");
        let (user, noir) = split_noir_groups(&[flat.clone()]);
        assert_eq!(user, vec![flat]);
        assert!(noir.is_empty());
    }
}
