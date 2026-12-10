//! `~/.claude/settings.json` as the Settings view edits it: read it whole, and save
//! only the keys the user changed, merged into what is on disk.

use std::fs;

use serde::{Deserialize, Serialize};

use crate::infra::{paths, settings_file};

/// Represents the settings from ~/.claude/settings.json
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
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

/// Reads the Claude settings file
pub fn read() -> Result<ClaudeSettings, String> {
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
pub fn save(
    patch: serde_json::Map<String, serde_json::Value>,
) -> Result<serde_json::Value, String> {
    log::info!("Saving Claude settings");
    let path = paths::claude_settings_file()?;
    Ok(settings_file::update(&path, |settings| {
        merge_settings_patch(settings, patch);
        Ok(())
    })?)
}

#[cfg(test)]
mod tests {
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
