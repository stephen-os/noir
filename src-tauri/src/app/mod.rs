//! App startup: managed state, background watchers, the tray and window behaviour.

mod tray;
pub mod window;

use std::sync::Mutex;

use tauri::{App, Manager};

use crate::commands::agents::AgentDb;
use crate::commands::claude::ClaudeProcessState;
use crate::commands::proxy::{self as proxy, apply_proxy_settings};
use crate::commands::status::{spawn_hook_watcher, spawn_status_watcher, StatusState};
use crate::commands::terminal::TerminalRegistry;
use crate::infra::db;
use crate::process::ProcessRegistryState;

pub fn setup(app: &mut App) -> Result<(), Box<dyn std::error::Error>> {
    // Open the database once. If it can't be opened, noir still starts: the
    // features that need it (saved agents, storage, proxy) report the error.
    match db::open(app.handle()) {
        Ok(conn) => {
            apply_proxy_settings(&proxy::load(&conn));
            app.manage(AgentDb(Mutex::new(conn)));
        }
        Err(e) => log::error!("Database unavailable, starting without it: {e}"),
    }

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
