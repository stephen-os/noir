//! The one way noir changes a Claude Code settings file (`~/.claude/settings.json`,
//! or a project's `.claude/settings.json` / `settings.local.json`).
//!
//! Every change is read, edit, write back: keys keep their order (serde_json's
//! `preserve_order`), a file that isn't a valid JSON object is never overwritten,
//! the previous version is kept as `<name>.noir-bak`, the write is atomic (temp
//! file + rename), and noir's own writers take turns.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Map, Value};

use crate::error::AppError;

/// Serializes noir's writes. It can't stop other programs (Claude Code itself)
/// from writing in between, which is why every change re-reads the file first.
static WRITE_LOCK: Mutex<()> = Mutex::new(());

/// Reads a settings file. A missing or empty file reads as `{}`.
pub fn read(path: &Path) -> Result<Map<String, Value>, AppError> {
    let text = match fs::read_to_string(path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Map::new()),
        Err(e) => return Err(AppError::io(format!("Couldn't read {}", path.display()), e)),
    };
    if text.trim().is_empty() {
        return Ok(Map::new());
    }
    let value: Value = serde_json::from_str(&text).map_err(|e| {
        AppError::Invalid(format!(
            "{} is not valid JSON ({e}); fix it before noir changes it.",
            path.display()
        ))
    })?;
    match value {
        Value::Object(map) => Ok(map),
        _ => Err(AppError::Invalid(format!(
            "{} is not a JSON object; noir won't change it.",
            path.display()
        ))),
    }
}

/// Applies `edit` to the file's current contents and writes the result back,
/// creating the file (and its folder) if needed. Returns what was written.
pub fn update(
    path: &Path,
    edit: impl FnOnce(&mut Map<String, Value>) -> Result<(), AppError>,
) -> Result<Value, AppError> {
    let _turn = WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let mut settings = read(path)?;
    edit(&mut settings)?;
    let settings = Value::Object(settings);
    let text = serde_json::to_string_pretty(&settings)
        .map_err(|e| AppError::Invalid(format!("Couldn't serialize settings: {e}")))?;
    write_atomically(path, &text)?;
    Ok(settings)
}

fn sibling(path: &Path, suffix: &str) -> PathBuf {
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(suffix);
    path.with_file_name(name)
}

pub(crate) fn write_atomically(path: &Path, text: &str) -> Result<(), AppError> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)
            .map_err(|e| AppError::io(format!("Couldn't create {}", dir.display()), e))?;
    }
    if path.exists() {
        fs::copy(path, sibling(path, ".noir-bak"))
            .map_err(|e| AppError::io(format!("Couldn't back up {}", path.display()), e))?;
    }
    replace(path, text)
}

/// Replaces a file's contents in one step (a temp file renamed over it), so
/// nothing reading it, like a running Claude Code, ever sees it half-written.
pub(crate) fn replace(path: &Path, text: &str) -> Result<(), AppError> {
    let tmp = sibling(path, ".noir-tmp");
    fs::write(&tmp, text)
        .map_err(|e| AppError::io(format!("Couldn't write {}", tmp.display()), e))?;
    fs::rename(&tmp, path).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        AppError::io(format!("Couldn't replace {}", path.display()), e)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::TempDir;

    fn set(
        key: &str,
        value: Value,
    ) -> impl FnOnce(&mut Map<String, Value>) -> Result<(), AppError> {
        let key = key.to_string();
        move |s| {
            s.insert(key, value);
            Ok(())
        }
    }

    #[test]
    fn missing_or_empty_file_reads_as_empty_object() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("settings.json");
        assert!(read(&path).unwrap().is_empty());
        fs::write(&path, "  \n").unwrap();
        assert!(read(&path).unwrap().is_empty());
    }

    #[test]
    fn invalid_or_non_object_files_are_never_overwritten() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("settings.json");
        for contents in ["{ not json", "[1, 2]"] {
            fs::write(&path, contents).unwrap();
            assert!(update(&path, set("a", json!(1))).is_err());
            assert_eq!(fs::read_to_string(&path).unwrap(), contents);
        }
    }

    #[test]
    fn update_keeps_order_and_unknown_keys_and_backs_up() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("settings.json");
        let before = r#"{"zeta":1,"hooks":{"Stop":[]},"alpha":2}"#;
        fs::write(&path, before).unwrap();
        update(&path, set("mid", json!(3))).unwrap();
        let after: Value = serde_json::from_str(&fs::read_to_string(&path).unwrap()).unwrap();
        assert_eq!(
            serde_json::to_string(&after).unwrap(),
            r#"{"zeta":1,"hooks":{"Stop":[]},"alpha":2,"mid":3}"#
        );
        assert_eq!(
            fs::read_to_string(sibling(&path, ".noir-bak")).unwrap(),
            before
        );
        assert!(!sibling(&path, ".noir-tmp").exists());
    }

    #[test]
    fn update_creates_the_file_and_its_folder() {
        let dir = TempDir::new().unwrap();
        let path = dir
            .path()
            .join("proj")
            .join(".claude")
            .join("settings.local.json");
        let written = update(&path, set("hooks", json!({}))).unwrap();
        assert_eq!(written, json!({ "hooks": {} }));
        assert!(path.exists());
        assert!(!sibling(&path, ".noir-bak").exists());
    }

    #[test]
    fn a_failed_edit_writes_nothing() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("settings.json");
        fs::write(&path, r#"{"a":1}"#).unwrap();
        let err = update(&path, |_| Err(AppError::Invalid("nope".into())));
        assert!(err.is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), r#"{"a":1}"#);
    }
}
