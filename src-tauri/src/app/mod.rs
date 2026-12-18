//! App startup: managed state, background watchers, the tray and window behaviour.

pub mod status_watch;
pub mod tray;
pub mod window;

use std::sync::Mutex;

use tauri::{App, Manager};

use crate::commands::terminal::TerminalRegistry;
use crate::domain::prefs::{self, SharedPrefs};
use crate::domain::proxy;
use crate::domain::status::StatusState;
use crate::infra::db;
use crate::infra::db::Database;
use crate::process::ProcessRegistryState;
use status_watch::{spawn_hook_watcher, spawn_session_watcher, spawn_status_watcher};

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    // Open the database once. If it can't be opened, noir still starts: the
    // features that need it (saved agents, storage) report the error.
    let conn = db::open(app.handle())
        .map_err(|e| log::error!("Database unavailable, starting without it: {e}"))
        .ok();

    // Preferences first: the proxy must be in place before anything is spawned.
    let prefs = prefs::load(conn.as_ref());
    proxy::apply(&prefs.proxy);
    app.manage(SharedPrefs(Mutex::new(prefs)));
    if let Some(conn) = conn {
        // Only one noir runs (the single-instance plugin), so no run of an
        // earlier session can still be tracked.
        match crate::domain::saved_agents::runs::fail_interrupted(&conn) {
            Ok(0) => {}
            Ok(n) => log::info!("Marked {n} interrupted saved-agent runs as failed"),
            Err(e) => log::warn!("Couldn't mark interrupted runs as failed: {e}"),
        }
        app.manage(Database(Mutex::new(conn)));
    }

    // Initialize process registry
    app.manage(ProcessRegistryState::default());

    // Initialize terminal registry (PTY-backed integrated terminals)
    app.manage(TerminalRegistry::default());

    // What the frontend saves: read before any window asks for it.
    match crate::infra::paths::noir_state_file() {
        Ok(path) => {
            app.manage(crate::domain::ui_state::UiState::open(path));
        }
        Err(e) => log::warn!("Starting without saved state: {e}"),
    }

    // An install of noir's status hooks from an older version gets the current set.
    if let Err(e) = crate::domain::hooks::status::refresh() {
        log::warn!("Couldn't update noir's status hooks: {e}");
    }

    // Record new usage now, before Claude Code's own cleanup can delete old transcripts.
    tauri::async_runtime::spawn_blocking(|| {
        if let Err(e) = crate::domain::usage::record() {
            log::warn!("Couldn't record usage at startup: {e}");
        }
    });

    // Initialize agent status store + background watcher (read-only JSONL)
    app.manage(StatusState::default());
    spawn_status_watcher(app.handle().clone());
    spawn_hook_watcher(app.handle().clone());
    spawn_session_watcher(app.handle().clone());

    tray::build(app)?;
    window::configure_main_window(app);
    Ok(())
}
