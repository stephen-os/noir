//! The hooks editor's view of a settings file: read the `hooks` object for a scope,
//! and merge the events the editor manages back into it.

use std::path::PathBuf;

use super::status::split_noir_groups;
use crate::infra::{paths, settings_file};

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

/// The hooks at a scope as the editor shows them: noir's own status hooks are left
/// out, since the Hooks view's install section owns them (saving keeps them).
pub fn read(scope: String, project_path: Option<String>) -> Result<serde_json::Value, String> {
    log::info!(
        "Getting hooks config for scope: {}, project: {:?}",
        scope,
        project_path
    );
    let path = hooks_settings_path(&scope, project_path)?;
    let settings = settings_file::read(&path)?;
    Ok(without_noir_hooks(settings.get("hooks")))
}

/// A `hooks` object with noir's status-hook commands taken out; an event left with
/// no groups is dropped.
fn without_noir_hooks(hooks: Option<&serde_json::Value>) -> serde_json::Value {
    let mut out = serde_json::Map::new();
    for (event, groups) in hooks.and_then(|h| h.as_object()).into_iter().flatten() {
        match groups.as_array() {
            Some(groups) => {
                let (user, _) = split_noir_groups(groups);
                if !user.is_empty() {
                    out.insert(event.clone(), serde_json::Value::Array(user));
                }
            }
            None => {
                out.insert(event.clone(), groups.clone());
            }
        }
    }
    serde_json::Value::Object(out)
}

/// Merges the events the hooks editor sends into the existing `hooks` object.
/// Events it doesn't send are kept, an event left with no groups is removed, and
/// noir's own status-hook commands stay exactly as they are on disk (the
/// Hooks view's install section owns them), even inside a group shared with user commands.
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
pub fn update(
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

    fn noir_group(event: &str) -> serde_json::Value {
        json!({ "hooks": [{ "type": "command",
            "command": format!("powershell -File C:/Users/x/.noir/hooks/noir-hook.ps1 {}", event) }] })
    }

    fn user_group(cmd: &str) -> serde_json::Value {
        json!({ "hooks": [{ "type": "command", "command": cmd }] })
    }

    #[test]
    fn the_editor_sees_only_the_users_hooks() {
        let hooks = json!({
            "UserPromptSubmit": [noir_group("UserPromptSubmit")],
            "Stop": [user_group("mine"), noir_group("Stop")],
        });
        assert_eq!(
            without_noir_hooks(Some(&hooks)),
            json!({ "Stop": [user_group("mine")] })
        );
        assert_eq!(without_noir_hooks(None), json!({}));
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
}
