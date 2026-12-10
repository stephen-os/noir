//! noir's backend: the Tauri app builder, its plugins, managed state and commands.

mod app;
mod claude_binary;
mod commands;
mod error;
mod infra;
mod process;

use app::window::{minimize_main_window, toggle_floating};
use commands::agents::{
    cleanup_finished_processes, create_agent, delete_agent, execute_agent, export_agent,
    export_agent_to_file, get_agent, get_agent_run, get_agent_run_with_real_time_metrics,
    get_claude_binary_path, get_live_session_output, get_session_output, get_session_status,
    import_agent, import_agent_from_file, kill_agent_session, list_agent_runs,
    list_agent_runs_with_metrics, list_agents, list_claude_installations, list_running_sessions,
    load_agent_session_history, set_claude_binary_path, stream_session_output, update_agent,
};
use commands::claude::{
    cancel_claude_execution, check_claude_version, continue_claude_code, create_project,
    delete_project, delete_session, execute_claude_code, existing_dirs, find_claude_md_files,
    get_claude_session_output, get_claude_settings, get_home_directory, get_hooks_config,
    get_project_sessions, get_system_prompt, list_directory_contents, list_projects,
    list_running_claude_sessions, load_session_history, open_new_session, read_claude_md_file,
    resume_claude_code, save_claude_md_file, save_claude_settings, save_system_prompt,
    search_files, update_hooks_config, validate_hook_command,
};
use commands::hooks::{install_status_hooks, status_hooks_installed, uninstall_status_hooks};
use commands::mcp::{
    mcp_add, mcp_add_from_claude_desktop, mcp_add_json, mcp_get, mcp_get_server_status, mcp_list,
    mcp_read_project_config, mcp_remove, mcp_reset_project_choices, mcp_save_project_config,
    mcp_serve, mcp_test_connection,
};
use commands::proxy::{get_proxy_settings, save_proxy_settings};
use commands::screenshot::capture_snip;
use commands::status::{get_agent_statuses, get_noir_prefs, register_agents, set_noir_prefs};
use commands::storage::{
    storage_delete_row, storage_execute_sql, storage_insert_row, storage_list_tables,
    storage_read_table, storage_reset_database, storage_update_row,
};
use commands::terminal::{
    terminal_close, terminal_create, terminal_list, terminal_resize, terminal_write,
};
use commands::usage::{
    get_session_stats, get_usage_by_date_range, get_usage_details, get_usage_stats,
};

pub fn run() {
    env_logger::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(app::setup)
        .invoke_handler(tauri::generate_handler![
            // Claude & Project Management
            list_projects,
            existing_dirs,
            create_project,
            get_project_sessions,
            delete_project,
            delete_session,
            get_home_directory,
            get_claude_settings,
            open_new_session,
            get_system_prompt,
            check_claude_version,
            save_system_prompt,
            save_claude_settings,
            find_claude_md_files,
            read_claude_md_file,
            save_claude_md_file,
            load_session_history,
            execute_claude_code,
            continue_claude_code,
            resume_claude_code,
            cancel_claude_execution,
            list_running_claude_sessions,
            get_claude_session_output,
            list_directory_contents,
            search_files,
            get_hooks_config,
            update_hooks_config,
            validate_hook_command,
            // Agent Management
            list_agents,
            create_agent,
            update_agent,
            delete_agent,
            get_agent,
            execute_agent,
            list_agent_runs,
            get_agent_run,
            list_agent_runs_with_metrics,
            get_agent_run_with_real_time_metrics,
            list_running_sessions,
            kill_agent_session,
            get_session_status,
            cleanup_finished_processes,
            get_session_output,
            get_live_session_output,
            stream_session_output,
            load_agent_session_history,
            get_claude_binary_path,
            set_claude_binary_path,
            list_claude_installations,
            export_agent,
            export_agent_to_file,
            import_agent,
            import_agent_from_file,
            // Usage & Analytics
            get_usage_stats,
            get_usage_by_date_range,
            get_usage_details,
            get_session_stats,
            // MCP (Model Context Protocol)
            mcp_add,
            mcp_list,
            mcp_get,
            mcp_remove,
            mcp_add_json,
            mcp_add_from_claude_desktop,
            mcp_serve,
            mcp_test_connection,
            mcp_reset_project_choices,
            mcp_get_server_status,
            mcp_read_project_config,
            mcp_save_project_config,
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
            commands::slash_commands::slash_command_get,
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
            terminal_list,
            // Agent status (read-only JSONL)
            get_agent_statuses,
            register_agents,
            set_noir_prefs,
            get_noir_prefs,
            // Status hooks (blocked/needs-you detection)
            install_status_hooks,
            uninstall_status_hooks,
            status_hooks_installed,
            // Window controls
            minimize_main_window,
            // Floating status widget
            toggle_floating,
            // Screenshot snip
            capture_snip,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// The commands the frontend's generated bindings cover (`src/platform/ipc/bindings.ts`,
/// docs/architecture.md D5). Domains join as they're migrated; every command is
/// still registered through `generate_handler!` above.
#[cfg(test)]
fn bindings() -> tauri_specta::Builder<tauri::Wry> {
    tauri_specta::Builder::<tauri::Wry>::new().commands(tauri_specta::collect_commands![
        terminal_create,
        terminal_write,
        terminal_resize,
        terminal_close,
    ])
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
