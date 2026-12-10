//! noir's own preferences, kept in `~/.noir/prefs.json` (docs/architecture.md P5).
//!
//! The backend owns them: they're loaded at startup, so notifications, the tray
//! and the proxy work before any window opens, and every change is saved back
//! at once. The first load migrates the values noir used to keep in SQLite.

use std::path::Path;
use std::sync::Mutex;

use rusqlite::Connection;
use serde::{Deserialize, Serialize};

use super::proxy::{self, ProxySettings};
use crate::error::AppError;
use crate::infra::{paths, settings_file};

/// When to get noir's attention: desktop notifications, the tray badge and the
/// card highlight. Field names are snake_case on the wire (`set_noir_prefs`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize, specta::Type)]
#[serde(default)]
pub struct NotificationPrefs {
    pub notify_on_attention: bool,
    pub tray_badge: bool,
    pub card_highlight: bool,
    /// Fire a desktop notification when an agent finishes its turn (Stop).
    pub notify_on_finish: bool,
}

impl Default for NotificationPrefs {
    fn default() -> Self {
        Self {
            notify_on_attention: true,
            tray_badge: true,
            card_highlight: true,
            notify_on_finish: false,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Prefs {
    pub notifications: NotificationPrefs,
    pub proxy: ProxySettings,
    /// The `claude` executable chosen in Settings; `None` means auto-detect.
    pub claude_binary_path: Option<String>,
}

/// The loaded preferences, shared as managed state.
pub struct SharedPrefs(pub Mutex<Prefs>);

impl SharedPrefs {
    pub fn get(&self) -> Prefs {
        self.0.lock().map(|p| p.clone()).unwrap_or_default()
    }

    /// Applies `change`, saves prefs.json, and returns the new preferences.
    pub fn update(&self, change: impl FnOnce(&mut Prefs)) -> Result<Prefs, AppError> {
        let mut prefs = self
            .0
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        change(&mut prefs);
        save_to(&paths::noir_prefs_file()?, &prefs)?;
        Ok(prefs.clone())
    }
}

/// Loads prefs.json. Without one, builds the preferences from what `db` still
/// holds and saves them. A file that can't be read or parsed gives the defaults
/// (and is overwritten by the next change).
pub fn load(db: Option<&Connection>) -> Prefs {
    match paths::noir_prefs_file() {
        Ok(path) => load_from(&path, db),
        Err(e) => {
            log::warn!("Using default preferences: {e}");
            Prefs::default()
        }
    }
}

fn load_from(path: &Path, db: Option<&Connection>) -> Prefs {
    match std::fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text).unwrap_or_else(|e| {
            log::warn!("{} is not valid, using defaults: {e}", path.display());
            Prefs::default()
        }),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            let prefs = migrate(db);
            if let Err(e) = save_to(path, &prefs) {
                log::warn!("Couldn't save migrated preferences: {e}");
            }
            prefs
        }
        Err(e) => {
            log::warn!("Couldn't read {}, using defaults: {e}", path.display());
            Prefs::default()
        }
    }
}

/// The preferences noir kept in SQLite `app_settings` before prefs.json.
fn migrate(db: Option<&Connection>) -> Prefs {
    let Some(conn) = db else {
        return Prefs::default();
    };
    Prefs {
        proxy: proxy::from_db(conn),
        claude_binary_path: conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = 'claude_binary_path'",
                [],
                |row| row.get::<_, String>(0),
            )
            .ok()
            .filter(|p| !p.is_empty()),
        ..Prefs::default()
    }
}

fn save_to(path: &Path, prefs: &Prefs) -> Result<(), AppError> {
    let text = serde_json::to_string_pretty(prefs)
        .map_err(|e| AppError::Invalid(format!("Couldn't serialize preferences: {e}")))?;
    settings_file::write_atomically(path, &text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    fn db_with(rows: &[(&str, &str)]) -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::infra::db::migrate(&conn).unwrap();
        for (k, v) in rows {
            conn.execute(
                "INSERT INTO app_settings (key, value) VALUES (?1, ?2)",
                [k, v],
            )
            .unwrap();
        }
        conn
    }

    #[test]
    fn first_load_migrates_sqlite_values_and_saves() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("prefs.json");
        let conn = db_with(&[
            ("proxy_enabled", "true"),
            ("proxy_https", "http://proxy:8080"),
            ("claude_binary_path", "C:/tools/claude.exe"),
        ]);
        let prefs = load_from(&path, Some(&conn));
        assert!(prefs.proxy.enabled);
        assert_eq!(
            prefs.proxy.https_proxy.as_deref(),
            Some("http://proxy:8080")
        );
        assert_eq!(
            prefs.claude_binary_path.as_deref(),
            Some("C:/tools/claude.exe")
        );
        assert_eq!(prefs.notifications, NotificationPrefs::default());
        assert_eq!(
            load_from(&path, None),
            prefs,
            "saved, so the next load reads the file"
        );
    }

    #[test]
    fn without_a_file_or_database_the_defaults_apply() {
        let dir = TempDir::new().unwrap();
        assert_eq!(
            load_from(&dir.path().join("prefs.json"), None),
            Prefs::default()
        );
    }

    #[test]
    fn saved_prefs_round_trip() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("prefs.json");
        let mut prefs = Prefs::default();
        prefs.notifications.notify_on_finish = true;
        prefs.claude_binary_path = Some("C:/claude.exe".into());
        save_to(&path, &prefs).unwrap();
        assert_eq!(load_from(&path, None), prefs);
    }

    #[test]
    fn missing_fields_take_their_defaults() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("prefs.json");
        std::fs::write(&path, r#"{"notifications":{"tray_badge":false}}"#).unwrap();
        let prefs = load_from(&path, None);
        assert!(!prefs.notifications.tray_badge);
        assert!(prefs.notifications.notify_on_attention);
        assert_eq!(prefs.proxy, ProxySettings::default());
    }

    #[test]
    fn a_corrupt_file_gives_the_defaults() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("prefs.json");
        std::fs::write(&path, "{ nope").unwrap();
        assert_eq!(load_from(&path, None), Prefs::default());
    }
}
