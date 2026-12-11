//! The system tray: restore the window, jump to a waiting agent, toggle the
//! status widget, quit.

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{App, Manager};
use tauri_specta::Event;

use super::window::{show_main_window, toggle_floating_window};
use crate::commands::status::StatusState;
use crate::domain::activity::Activity;
use crate::events::TrayFocusAgent;

pub const TRAY_ID: &str = "main-tray";

/// Builds the tray. Menu items failing to build is an error; the tray itself
/// failing is only logged, so the app still starts without one.
pub fn build(app: &App) -> tauri::Result<()> {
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
    let tray_menu = Menu::with_items(app, &[&show_item, &focus_item, &widget_item, &quit_item])?;
    if let Err(e) = TrayIconBuilder::with_id(TRAY_ID)
        .icon(
            app.default_window_icon()
                .cloned()
                .expect("failed to get default window icon"),
        )
        .tooltip("Noir")
        .menu(&tray_menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "focus_needs_you" => {
                show_main_window(app);
                // Tell the UI to jump to the first agent that's waiting.
                if let Some(state) = app.try_state::<StatusState>() {
                    let aid = state.agent_activity.lock().ok().and_then(|m| {
                        m.iter()
                            .find(|(_, (a, _))| *a == Activity::NeedsYou)
                            .map(|(k, _)| k.clone())
                    });
                    if let Some(aid) = aid {
                        let _ = TrayFocusAgent(aid).emit(app);
                    }
                }
            }
            "toggle_widget" => toggle_floating_window(app),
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
                show_main_window(tray.app_handle());
            }
        })
        .build(app)
    {
        log::error!("Failed to create system tray: {e}");
    }
    Ok(())
}
