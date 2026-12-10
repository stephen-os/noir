// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod claude_binary;
mod commands;
mod process;

use commands::agents::{
    cleanup_finished_processes, create_agent, delete_agent, execute_agent, export_agent,
    export_agent_to_file, get_agent, get_agent_run, get_agent_run_with_real_time_metrics,
    get_claude_binary_path, get_live_session_output, get_session_output, get_session_status,
    import_agent, import_agent_from_file, init_database, kill_agent_session, list_agent_runs,
    list_agent_runs_with_metrics, list_agents, list_claude_installations, list_running_sessions,
    load_agent_session_history, set_claude_binary_path, stream_session_output, update_agent,
    AgentDb,
};
use commands::claude::{
    cancel_claude_execution, check_claude_version, continue_claude_code, create_project,
    delete_project, delete_session, execute_claude_code, existing_dirs, find_claude_md_files,
    get_claude_session_output, get_claude_settings, get_home_directory, get_hooks_config,
    get_project_sessions, get_system_prompt, list_directory_contents, list_projects,
    list_running_claude_sessions, load_session_history, open_new_session, read_claude_md_file,
    resume_claude_code, save_claude_md_file, save_claude_settings, save_system_prompt,
    search_files, update_hooks_config, validate_hook_command, ClaudeProcessState,
};
use commands::mcp::{
    mcp_add, mcp_add_from_claude_desktop, mcp_add_json, mcp_get, mcp_get_server_status, mcp_list,
    mcp_read_project_config, mcp_remove, mcp_reset_project_choices, mcp_save_project_config,
    mcp_serve, mcp_test_connection,
};

use commands::floating::toggle_floating;
use commands::hooks::{install_status_hooks, status_hooks_installed, uninstall_status_hooks};
use commands::proxy::{apply_proxy_settings, get_proxy_settings, save_proxy_settings};
use commands::screenshot::capture_snip;
use commands::status::{
    get_agent_statuses, get_noir_prefs, register_agents, set_noir_prefs, spawn_hook_watcher,
    spawn_status_watcher, StatusState,
};
use commands::storage::{
    storage_delete_row, storage_execute_sql, storage_insert_row, storage_list_tables,
    storage_read_table, storage_reset_database, storage_update_row,
};
use commands::terminal::{
    terminal_close, terminal_create, terminal_list, terminal_resize, terminal_write,
    TerminalRegistry,
};
use commands::usage::{
    get_session_stats, get_usage_by_date_range, get_usage_details, get_usage_stats,
};
use process::ProcessRegistryState;
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

#[cfg(target_os = "macos")]
use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial};

/// Minimize the main window. When the system tray is active, hide to the tray
/// so the app keeps running in the background (left-click the tray icon to
/// restore); otherwise fall back to a normal taskbar minimize, so the window is
/// never stranded with no way to bring it back.
#[tauri::command]
fn minimize_main_window(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if app.tray_by_id("main-tray").is_some() {
            let _ = window.hide();
        } else {
            let _ = window.minimize();
        }
    }
}

/// Ask DWM not to round the window's corners. With `shadow: true`, Windows 11
/// rounds frameless windows by default; Windows 10 doesn't round and rejects
/// the attribute, which is harmless.
#[cfg(windows)]
fn square_window_corners(window: &tauri::WebviewWindow) {
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(hwnd: isize, attr: u32, value: *const u32, size: u32) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_DONOTROUND: u32 = 1;
    if let Ok(hwnd) = window.hwnd() {
        let hr = unsafe {
            DwmSetWindowAttribute(
                hwnd.0 as isize,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &DWMWCP_DONOTROUND,
                std::mem::size_of::<u32>() as u32,
            )
        };
        if hr != 0 {
            log::warn!("DwmSetWindowAttribute(corner preference) failed: {hr:#x}");
        } else {
            log::info!("Window corners set to square");
        }
    }
}

fn main() {
    // Initialize logger
    env_logger::init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            // Initialize agents database
            let conn = init_database(&app.handle()).expect("Failed to initialize agents database");

            // Load and apply proxy settings from the database
            {
                let db = AgentDb(Mutex::new(conn));
                let proxy_settings = match db.0.lock() {
                    Ok(conn) => {
                        // Directly query proxy settings from the database
                        let mut settings = commands::proxy::ProxySettings::default();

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
                                    "no_proxy" => {
                                        settings.no_proxy = Some(value).filter(|s| !s.is_empty())
                                    }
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
                        commands::proxy::ProxySettings::default()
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

            // System tray + background behavior.
            let show_item = MenuItem::with_id(app, "show", "Show Noir", true, None::<&str>)?;
            let focus_item = MenuItem::with_id(
                app,
                "focus_needs_you",
                "Go to a waiting agent",
                true,
                None::<&str>,
            )?;
            let widget_item = MenuItem::with_id(
                app,
                "toggle_widget",
                "Toggle status widget",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Noir", true, None::<&str>)?;
            let tray_menu =
                Menu::with_items(app, &[&show_item, &focus_item, &widget_item, &quit_item])?;
            if let Err(e) = TrayIconBuilder::with_id("main-tray")
                .icon(
                    app.default_window_icon()
                        .cloned()
                        .expect("failed to get default window icon"),
                )
                .tooltip("Noir")
                .menu(&tray_menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "focus_needs_you" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                        // Tell the UI to jump to the first agent that's waiting.
                        if let Some(state) = app.try_state::<StatusState>() {
                            let aid =
                                state.agent_attention.lock().ok().and_then(|m| {
                                    m.iter().find(|(_, &v)| v).map(|(k, _)| k.clone())
                                });
                            if let Some(aid) = aid {
                                let _ = app.emit("tray:focus-needs-you", aid);
                            }
                        }
                    }
                    "toggle_widget" => commands::floating::toggle_floating_window(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    // Left-click the tray icon to bring the main window back.
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(window) = tray.app_handle().get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)
            {
                log::error!("Failed to create system tray: {e}");
            }

            // Close-to-tray: hide the main window instead of quitting, so agents
            // and the status watcher keep running in the background. Quit via the
            // tray menu.
            if let Some(main_window) = app.get_webview_window("main") {
                let mw = main_window.clone();
                main_window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = mw.hide();
                    }
                });
            }

            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                square_window_corners(&window);
            }

            // Apply window vibrancy with rounded corners on macOS
            #[cfg(target_os = "macos")]
            {
                let window = app.get_webview_window("main").unwrap();

                // Try different vibrancy materials that support rounded corners
                let materials = [
                    NSVisualEffectMaterial::UnderWindowBackground,
                    NSVisualEffectMaterial::WindowBackground,
                    NSVisualEffectMaterial::Popover,
                    NSVisualEffectMaterial::Menu,
                    NSVisualEffectMaterial::Sidebar,
                ];

                let mut applied = false;
                for material in materials.iter() {
                    if apply_vibrancy(&window, *material, None, Some(12.0)).is_ok() {
                        applied = true;
                        break;
                    }
                }

                if !applied {
                    // Fallback without rounded corners
                    apply_vibrancy(
                        &window,
                        NSVisualEffectMaterial::WindowBackground,
                        None,
                        None,
                    )
                    .expect("Failed to apply any window vibrancy");
                }
            }

            Ok(())
        })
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
