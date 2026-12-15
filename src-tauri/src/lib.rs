//! noir's backend: the Tauri app builder, its plugins, managed state and commands.

mod app;
mod commands;
mod domain;
mod error;
mod events;
mod infra;
mod process;

use app::window::{minimize_main_window, toggle_floating};
use commands::agents::{
    create_agent, delete_agent, execute_agent, export_agent_to_file, get_session_output,
    import_agent_from_file, kill_agent_session, list_agent_runs, list_agents, update_agent,
};
use commands::claude_binary::{
    get_claude_binary_path, list_claude_installations, set_claude_binary_path,
};
use commands::claude_files::{files_read, files_root, files_write, list_directory_contents};
use commands::claude_settings::{get_claude_settings, save_claude_settings};
use commands::hooks::{
    get_hooks_config, status_hooks_install, status_hooks_installed, status_hooks_uninstall,
    update_hooks_config,
};
use commands::mcp::{
    mcp_add, mcp_add_from_claude_desktop, mcp_add_json, mcp_list, mcp_remove, mcp_test_connection,
};
use commands::prefs::{
    agent_names_get, agent_names_set, appearance_get, appearance_set, notifications_get,
    notifications_set,
};
use commands::projects::{
    folders_existing, get_home_directory, projects_delete, projects_list, sessions_delete,
    sessions_history, sessions_list, sessions_rename,
};
use commands::proxy::{get_proxy_settings, save_proxy_settings};
use commands::screenshot::capture_snip;
use commands::status::{register_agents, status_list};
use commands::storage::{
    storage_delete_row, storage_execute_sql, storage_insert_row, storage_list_tables,
    storage_read_table, storage_reset_database, storage_update_row,
};
use commands::terminal::{terminal_close, terminal_create, terminal_resize, terminal_write};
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
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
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
            sessions_delete,
            sessions_rename,
            get_home_directory,
            get_claude_settings,
            save_claude_settings,
            files_root,
            files_read,
            files_write,
            sessions_history,
            list_directory_contents,
            get_hooks_config,
            update_hooks_config,
            // Agent Management
            list_agents,
            create_agent,
            update_agent,
            delete_agent,
            execute_agent,
            list_agent_runs,
            kill_agent_session,
            get_session_output,
            get_claude_binary_path,
            set_claude_binary_path,
            list_claude_installations,
            export_agent_to_file,
            import_agent_from_file,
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
            get_proxy_settings,
            save_proxy_settings,
            // Terminals (PTY-backed)
            terminal_create,
            terminal_write,
            terminal_resize,
            terminal_close,
            // Agent status (read-only JSONL)
            status_list,
            register_agents,
            // Status hooks (blocked/needs-you detection)
            status_hooks_install,
            status_hooks_uninstall,
            status_hooks_installed,
            // Window controls
            minimize_main_window,
            // Floating status widget
            toggle_floating,
            // noir's preferences (prefs.json)
            appearance_get,
            appearance_set,
            notifications_get,
            notifications_set,
            agent_names_get,
            agent_names_set,
            // Screenshot snip
            capture_snip,
        ])
        .events(tauri_specta::collect_events![
            events::StatusUpdate,
            events::AgentActivity,
            events::AgentSession,
            events::AgentSessionEnded,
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
