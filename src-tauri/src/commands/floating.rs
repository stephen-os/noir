//! The always-on-top floating status widget window.
//!
//! The widget loads the same frontend bundle; `main.tsx` renders the compact
//! `FloatingWidget` component when the current window's label is "floating".

use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const FLOATING_LABEL: &str = "floating";

/// Create the floating widget if it doesn't exist, otherwise toggle its
/// visibility. Reachable from the tray menu even when the main window is hidden.
pub fn toggle_floating_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(FLOATING_LABEL) {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.set_focus();
        }
        return;
    }

    let _ = WebviewWindowBuilder::new(app, FLOATING_LABEL, WebviewUrl::App("index.html".into()))
        .title("Noir")
        .inner_size(300.0, 220.0)
        .min_inner_size(220.0, 140.0)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(true)
        .build();
}

#[tauri::command]
pub fn toggle_floating(app: AppHandle) -> Result<(), String> {
    toggle_floating_window(&app);
    Ok(())
}
