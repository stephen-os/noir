//! noir's backend: the Tauri app builder, its plugins, managed state and commands.

mod app;
mod commands;
mod domain;
mod error;
mod events;
mod infra;
mod process;

use app::window::{floating_toggle, window_minimize};
use commands::agents::{
    saved_agent_runs_list, saved_agent_runs_output, saved_agent_runs_stop, saved_agents_create,
    saved_agents_delete, saved_agents_export, saved_agents_import, saved_agents_list,
    saved_agents_run, saved_agents_update,
};
use commands::claude_binary::{claude_binary_get, claude_binary_set, claude_installations_list};
use commands::claude_files::{files_list, files_read, files_root, files_write};
use commands::claude_settings::{claude_settings_get, claude_settings_save};
use commands::hooks::{
    hooks_get, hooks_save, status_hooks_install, status_hooks_installed, status_hooks_uninstall,
};
use commands::mcp::{
    mcp_add, mcp_add_from_claude_desktop, mcp_add_json, mcp_list, mcp_remove, mcp_test_connection,
};
use commands::prefs::{
    agent_names_get, agent_names_set, appearance_get, appearance_set, notifications_get,
    notifications_set, terminal_text_get, terminal_text_set,
};
use commands::projects::{
    folders_existing, home_directory_get, projects_delete, projects_list, sessions_context,
    sessions_delete, sessions_describe, sessions_history, sessions_list, sessions_rename,
    sessions_trim,
};
use commands::proxy::{proxy_get, proxy_save};
use commands::screenshot::snip_capture;
use commands::status::{cards_register, status_list};
use commands::storage::{
    storage_delete_row, storage_execute_sql, storage_insert_row, storage_list_tables,
    storage_read_table, storage_reset_database, storage_update_row,
};
use commands::terminal::{terminal_close, terminal_create, terminal_resize, terminal_write};
use commands::ui_state::{ui_state_load, ui_state_save};
use commands::usage::usage_stats;

pub fn run() {
    env_logger::init();

    let bindings = bindings();

    tauri::Builder::default()
        // First, so a second launch only brings this one forward: two would each
        // resume every card's session and watch the same hook events.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            app::window::show_main_window(app);
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(app::window::link_guard())
        .invoke_handler(bindings.invoke_handler())
        .setup(move |app| {
            bindings.mount_events(app)?;
            app::setup(app)
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // While the cards' claudes still run: their last sessions, into state.json.
            if let tauri::RunEvent::Exit = event {
                app::status_watch::save_sessions_on_exit(app);
            }
        });
}

/// Every command the frontend can call and every event the backend broadcasts.
/// This one list registers them with Tauri (`run`) and generates their typed
/// TypeScript bindings (`export_bindings`, into
/// `src/platform/ipc/bindings.ts`; docs/architecture.md D5).
fn bindings() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new()
        .commands(tauri_specta::collect_commands![
            // Claude & Project Management
            projects_list,
            folders_existing,
            projects_delete,
            sessions_list,
            sessions_describe,
            sessions_delete,
            sessions_rename,
            home_directory_get,
            claude_settings_get,
            claude_settings_save,
            files_root,
            files_read,
            files_write,
            sessions_history,
            sessions_context,
            sessions_trim,
            files_list,
            hooks_get,
            hooks_save,
            // Agent Management
            saved_agents_list,
            saved_agents_create,
            saved_agents_update,
            saved_agents_delete,
            saved_agents_run,
            saved_agent_runs_list,
            saved_agent_runs_stop,
            saved_agent_runs_output,
            claude_binary_get,
            claude_binary_set,
            claude_installations_list,
            saved_agents_export,
            saved_agents_import,
            // Usage & Analytics
            usage_stats,
            // MCP (Model Context Protocol)
            mcp_add,
            mcp_list,
            mcp_remove,
            mcp_add_json,
            mcp_add_from_claude_desktop,
            mcp_test_connection,
            // Storage Management
            storage_list_tables,
            storage_read_table,
            storage_update_row,
            storage_delete_row,
            storage_insert_row,
            storage_execute_sql,
            storage_reset_database,
            // Slash Commands
            commands::slash_commands::slash_commands_list,
            commands::slash_commands::slash_command_save,
            commands::slash_commands::slash_command_delete,
            // Proxy Settings
            proxy_get,
            proxy_save,
            // Terminals (PTY-backed)
            terminal_create,
            terminal_write,
            terminal_resize,
            terminal_close,
            // Agent status (read-only JSONL)
            status_list,
            cards_register,
            // Status hooks (blocked/needs-you detection)
            status_hooks_install,
            status_hooks_uninstall,
            status_hooks_installed,
            // Window controls
            window_minimize,
            // Floating status widget
            floating_toggle,
            // noir's preferences (prefs.json)
            appearance_get,
            appearance_set,
            notifications_get,
            notifications_set,
            agent_names_get,
            agent_names_set,
            terminal_text_get,
            terminal_text_set,
            // What the frontend saves (~/.noir/state.json)
            ui_state_load,
            ui_state_save,
            // Screenshot snip
            snip_capture,
        ])
        .events(tauri_specta::collect_events![
            events::StatusUpdate,
            events::AgentActivity,
            events::AgentSession,
            events::AgentSessionEnded,
            events::AgentSessionClosed,
            events::TrayFocusAgent,
            events::AppearanceChanged,
        ])
        // Ids, token counts and millisecond timestamps all fit in a JS number.
        .dangerously_cast_bigints_to_number()
        // One TypeScript type per Rust type, instead of separate send/receive shapes.
        .disable_serde_phases()
}

#[cfg(test)]
mod tests {
    /// Regenerates the frontend bindings. `npm run check` runs it, so a change to a
    /// command's signature shows up in the diff and in `tsc`.
    #[test]
    fn export_bindings() {
        super::bindings()
            .export(
                specta_typescript::Typescript::default(),
                "../src/platform/ipc/bindings.ts",
            )
            .expect("failed to export the TypeScript bindings");
    }
}
