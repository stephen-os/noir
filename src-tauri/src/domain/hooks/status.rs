//! Opt-in install of Claude Code status hooks.
//!
//! When enabled (user-triggered), this writes a small PowerShell helper and
//! merges hook entries into ~/.claude/settings.json for the events in
//! [`NOIR_HOOKS`]. Each hook appends the event JSON to ~/.noir/hook-events.jsonl,
//! which `app::status_watch::spawn_hook_watcher` tails to tell when an agent is
//! working, needs you, or has finished its turn (`domain::activity`). Merge/remove is non-destructive to any
//! existing user hooks (noir only touches entries whose command runs its helper).

use serde_json::{json, Value};

use crate::infra::{paths, settings_file};

// Windows PowerShell 5.1 reads stdin in the console code page and `Add-Content`
// writes ANSI, which would mangle any non-ASCII text, so both sides use UTF-8.
const NOIR_HOOK_PS1: &str = r#"$ErrorActionPreference = 'SilentlyContinue'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$payload = (New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)).ReadToEnd()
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
    [System.IO.File]::AppendAllText((Join-Path $dir 'hook-events.jsonl'), $line + "`r`n", $utf8)
}
"#;

/// The events noir's hook runs on, with a tool matcher where it needs one. See
/// `domain::activity` for what each one means.
const NOIR_HOOKS: [(&str, Option<&str>); 7] = [
    // Claude starting and exiting in a card: a terminal becomes an agent and back.
    ("SessionStart", None),
    ("SessionEnd", None),
    ("UserPromptSubmit", None),
    ("PermissionRequest", None),
    // Only the question tool: a hook on every tool call would slow Claude down.
    ("PreToolUse", Some("AskUserQuestion")),
    ("Notification", None),
    ("Stop", None),
];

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

/// Writes the helper script; returns the hook command that runs it.
fn write_helper() -> Result<String, String> {
    let hooks_dir = paths::noir_hooks_dir()?;
    std::fs::create_dir_all(&hooks_dir).map_err(|e| e.to_string())?;
    let script_path = hooks_dir.join("noir-hook.ps1");
    std::fs::write(&script_path, NOIR_HOOK_PS1).map_err(|e| e.to_string())?;
    Ok(format!(
        "powershell -NoProfile -ExecutionPolicy Bypass -File \"{}\"",
        script_path.to_string_lossy()
    ))
}

/// Makes noir's hooks in `settings` exactly [`NOIR_HOOKS`]: removes noir's old
/// entries from every event (keeping the user's) and adds the current ones.
fn apply_noir_hooks(settings: &mut serde_json::Map<String, Value>, command: &str) {
    let hooks = settings.entry("hooks").or_insert_with(|| json!({}));
    if !hooks.is_object() {
        *hooks = json!({});
    }
    let events = hooks.as_object_mut().expect("ensured object above");
    let names: Vec<String> = events.keys().cloned().collect();
    for name in names {
        if let Some(groups) = events.get(&name).and_then(Value::as_array) {
            let (user, _) = split_noir_groups(groups);
            if user.is_empty() {
                events.shift_remove(&name);
            } else {
                events.insert(name, Value::Array(user));
            }
        }
    }
    for (event, matcher) in NOIR_HOOKS {
        let mut group = json!({ "hooks": [{ "type": "command", "command": command }] });
        if let Some(m) = matcher {
            group["matcher"] = json!(m);
        }
        let groups = events.entry(event.to_string()).or_insert_with(|| json!([]));
        if !groups.is_array() {
            *groups = json!([]);
        }
        groups
            .as_array_mut()
            .expect("ensured array above")
            .push(group);
    }
}

/// Installs noir's status hooks, or brings an older install up to date.
pub fn install() -> Result<(), String> {
    let command = write_helper()?;
    settings_file::update(&paths::claude_settings_file()?, |root| {
        apply_noir_hooks(root, &command);
        Ok(())
    })?;
    Ok(())
}

/// At startup: an install from an older noir gets the current hook set. Nothing
/// is written when the hooks aren't installed or are already current.
pub fn refresh() -> Result<(), String> {
    let settings = settings_file::read(&paths::claude_settings_file()?)?;
    if !has_noir_hook(&settings) {
        return Ok(());
    }
    let command = write_helper()?;
    let mut current = settings.clone();
    apply_noir_hooks(&mut current, &command);
    if current != settings {
        install()?;
    }
    Ok(())
}

/// Removes noir's hook entries (every other hook stays) and its helper script.
pub fn uninstall() -> Result<(), String> {
    // The entries go first, so none is ever left pointing at a missing script.
    let settings_path = paths::claude_settings_file()?;
    if settings_path.exists() {
        remove_noir_entries(&settings_path)?;
    }
    let script = paths::noir_hooks_dir()?.join("noir-hook.ps1");
    if script.exists() {
        std::fs::remove_file(&script)
            .map_err(|e| format!("Couldn't remove {}: {e}", script.display()))?;
    }
    Ok(())
}

fn remove_noir_entries(settings_path: &std::path::Path) -> Result<(), String> {
    settings_file::update(settings_path, |root| {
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
    fn applying_noir_hooks_upgrades_an_old_set_and_keeps_user_hooks() {
        let noir = "powershell -File C:/x/.noir/hooks/noir-hook.ps1";
        let mut settings = json!({
            "hooks": {
                "Stop": [{ "hooks": [cmd("userStop")] }, { "hooks": [cmd(noir)] }],
                "SubagentStop": [{ "hooks": [cmd(noir)] }],
            },
            "model": "opus",
        })
        .as_object()
        .unwrap()
        .clone();
        apply_noir_hooks(&mut settings, noir);

        let hooks = &settings["hooks"];
        assert_eq!(settings["model"], "opus");
        // The old noir-only event is gone; the user's Stop hook is kept, noir's comes after it.
        assert!(hooks.get("SubagentStop").is_none());
        assert_eq!(
            hooks["Stop"],
            json!([{ "hooks": [cmd("userStop")] }, { "hooks": [cmd(noir)] }])
        );
        assert_eq!(
            hooks["PreToolUse"],
            json!([{ "matcher": "AskUserQuestion", "hooks": [cmd(noir)] }])
        );
        for event in ["UserPromptSubmit", "PermissionRequest", "Notification"] {
            assert_eq!(hooks[event], json!([{ "hooks": [cmd(noir)] }]), "{event}");
        }

        let once = settings.clone();
        apply_noir_hooks(&mut settings, noir);
        assert_eq!(settings, once, "applying again changes nothing");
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
        let (user, noir) = split_noir_groups(std::slice::from_ref(&flat));
        assert_eq!(user, vec![flat]);
        assert!(noir.is_empty());
    }
}
