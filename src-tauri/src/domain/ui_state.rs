//! What the frontend saves (the cards, the layout, the workspaces panel), by key,
//! in `~/.noir/state.json` (#33). It used to live only in the WebView's
//! localStorage, which WebView2 can wipe after noir is killed outright; the
//! frontend still keeps a working copy there, put back from this file at every
//! start. Each change rewrites the file in one step, so a kill leaves the old
//! file or the new one, never half of one.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Map, Value};

use crate::error::AppError;
use crate::infra::settings_file;

pub struct UiState {
    path: PathBuf,
    /// `None` until the file exists: on a first start the frontend moves in what
    /// it kept in localStorage.
    values: Mutex<Option<Map<String, Value>>>,
}

impl UiState {
    /// Reads the file. One that can't be read as a JSON object is moved aside to
    /// `state.json.bad`, not overwritten, and noir starts as if there were none.
    pub fn open(path: PathBuf) -> Self {
        let values = read(&path);
        UiState {
            path,
            values: Mutex::new(values),
        }
    }

    /// Every saved value, or `None` when nothing has been saved yet.
    pub fn values(&self) -> Option<Map<String, Value>> {
        self.lock().clone()
    }

    /// Saves `key` (`None` removes it) and rewrites the file.
    pub fn set(&self, key: String, value: Option<Value>) -> Result<(), AppError> {
        let mut values = self.lock();
        let map = values.get_or_insert_with(Map::new);
        match value {
            Some(value) => {
                map.insert(key, value);
            }
            None => {
                map.remove(&key);
            }
        }
        write(&self.path, map)
    }

    /// Changes the saved value of `key` in place, if there is one, and rewrites the
    /// file when `change` says it changed something.
    pub fn update(
        &self,
        key: &str,
        change: impl FnOnce(&mut Value) -> bool,
    ) -> Result<(), AppError> {
        let mut values = self.lock();
        let Some(map) = values.as_mut() else {
            return Ok(());
        };
        let Some(value) = map.get_mut(key) else {
            return Ok(());
        };
        if change(value) {
            write(&self.path, map)
        } else {
            Ok(())
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Map<String, Value>>> {
        self.values
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

fn write(path: &Path, values: &Map<String, Value>) -> Result<(), AppError> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| AppError::io(format!("Couldn't create {}", dir.display()), e))?;
    }
    let text = serde_json::to_string_pretty(values)
        .map_err(|e| AppError::Failed(format!("Couldn't write the saved state: {e}")))?;
    settings_file::replace(path, &text)
}

fn read(path: &Path) -> Option<Map<String, Value>> {
    let text = match std::fs::read_to_string(path) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return None,
        Err(e) => {
            log::warn!("Couldn't read {}: {e}", path.display());
            set_aside(path);
            return None;
        }
    };
    match serde_json::from_str::<Map<String, Value>>(&text) {
        Ok(values) => Some(values),
        Err(e) => {
            log::warn!(
                "{} isn't a JSON object ({e}); starting without it",
                path.display()
            );
            set_aside(path);
            None
        }
    }
}

/// Keeps a file noir can't use as `<name>.bad`, so nothing overwrites it.
fn set_aside(path: &Path) {
    let mut bad = path.as_os_str().to_owned();
    bad.push(".bad");
    if let Err(e) = std::fs::rename(path, &bad) {
        log::warn!("Couldn't move {} aside: {e}", path.display());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use tempfile::TempDir;

    #[test]
    fn a_first_start_has_nothing_saved() {
        let dir = TempDir::new().unwrap();
        assert_eq!(UiState::open(dir.path().join("state.json")).values(), None);
    }

    #[test]
    fn saves_and_removes_values_and_reads_them_back() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("noir").join("state.json");
        let state = UiState::open(path.clone());
        state
            .set("noir:agents".into(), Some(json!([{ "name": "Jak" }])))
            .unwrap();
        state.set("noir:mosaic".into(), Some(json!("k1"))).unwrap();
        state.set("noir:mosaic".into(), None).unwrap();

        let reopened = UiState::open(path).values().unwrap();
        assert_eq!(
            reopened.get("noir:agents"),
            Some(&json!([{ "name": "Jak" }]))
        );
        assert!(!reopened.contains_key("noir:mosaic"));
    }

    #[test]
    fn changes_a_saved_value_in_place() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("state.json");
        let state = UiState::open(path.clone());
        state
            .set("noir:agents".into(), Some(json!([{ "id": "c1" }])))
            .unwrap();

        state
            .update("noir:agents", |cards| {
                cards[0]["sessionId"] = json!("s1");
                true
            })
            .unwrap();
        state.update("noir:missing", |_| unreachable!()).unwrap();
        assert_eq!(
            UiState::open(path).values().unwrap()["noir:agents"],
            json!([{ "id": "c1", "sessionId": "s1" }])
        );
    }

    #[test]
    fn a_damaged_file_is_set_aside_not_overwritten() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("state.json");
        std::fs::write(&path, "{ half a fi").unwrap();

        let state = UiState::open(path.clone());
        assert_eq!(state.values(), None);
        assert_eq!(
            std::fs::read_to_string(dir.path().join("state.json.bad")).unwrap(),
            "{ half a fi"
        );
        state
            .set("noir:workspace".into(), Some(json!("C:\\dev")))
            .unwrap();
        assert_eq!(
            UiState::open(path).values().unwrap().get("noir:workspace"),
            Some(&json!("C:\\dev"))
        );
    }
}
