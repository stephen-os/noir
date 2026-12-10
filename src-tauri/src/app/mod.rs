//! App startup: managed state, background watchers, the tray and window behaviour.

mod tray;
pub mod window;

use std::sync::Mutex;

use tauri::{App, Manager};

use crate::commands::agents::{init_database, AgentDb};
use crate::commands::claude::ClaudeProcessState;
use crate::commands::proxy::{apply_proxy_settings, ProxySettings};
use crate::commands::status::{spawn_hook_watcher, spawn_status_watcher, StatusState};
use crate::commands::terminal::TerminalRegistry;
use crate::process::ProcessRegistryState;

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    // Initialize agents database
    let conn = init_database(&app.handle()).expect("Failed to initialize agents database");

    // Load and apply proxy settings from the database
    {
        let db = AgentDb(Mutex::new(conn));
        let proxy_settings = match db.0.lock() {
            Ok(conn) => {
                // Directly query proxy settings from the database
                let mut settings = ProxySettings::default();

                let keys = vec![
                    ("proxy_enabled", "enabled"),
                    ("proxy_http", "http_proxy"),
                    ("proxy_https", "https_proxy"),
                    ("proxy_no", "no_proxy"),
                    ("proxy_all", "all_proxy"),
                ];

                for (db_key, field) in keys {
                    if let Ok(value) = conn.query_row(
                        "SELECT value FROM app_settings WHERE key = ?1",
                        rusqlite::params![db_key],
                        |row| row.get::<_, String>(0),
                    ) {
                        match field {
                            "enabled" => settings.enabled = value == "true",
                            "http_proxy" => {
                                settings.http_proxy = Some(value).filter(|s| !s.is_empty())
                            }
                            "https_proxy" => {
                                settings.https_proxy = Some(value).filter(|s| !s.is_empty())
                            }
                            "no_proxy" => settings.no_proxy = Some(value).filter(|s| !s.is_empty()),
                            "all_proxy" => {
                                settings.all_proxy = Some(value).filter(|s| !s.is_empty())
                            }
                            _ => {}
                        }
                    }
                }

                log::info!("Loaded proxy settings: enabled={}", settings.enabled);
                settings
            }
            Err(e) => {
                log::warn!("Failed to lock database for proxy settings: {}", e);
                ProxySettings::default()
            }
        };

        // Apply the proxy settings
        apply_proxy_settings(&proxy_settings);
    }

    // Re-open the connection for the app to manage
    let conn = init_database(&app.handle()).expect("Failed to initialize agents database");
    app.manage(AgentDb(Mutex::new(conn)));

    // Initialize process registry
    app.manage(ProcessRegistryState::default());

    // Initialize terminal registry (PTY-backed integrated terminals)
    app.manage(TerminalRegistry::default());

    // Initialize agent status store + background watcher (read-only JSONL)
    app.manage(StatusState::default());
    spawn_status_watcher(app.handle().clone());
    spawn_hook_watcher(app.handle().clone());

    // Initialize Claude process state
    app.manage(ClaudeProcessState::default());

    tray::build(app)?;
    window::configure_main_window(app);
    Ok(())
}
