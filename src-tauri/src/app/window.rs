//! The main window's behaviour (square corners, minimize and close to tray) and
//! the always-on-top floating status widget.
//!
//! The widget loads the same frontend bundle; `main.tsx` renders the compact
//! `FloatingWidget` component when the current window's label is "floating".

use tauri::{App, AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const FLOATING_LABEL: &str = "floating";

/// Square corners, plus close-to-tray: closing hides the main window instead of
/// quitting, so agents and the status watcher keep running in the background.
/// Quit via the tray menu.
pub fn configure_main_window(app: &App) {
    let Some(main_window) = app.get_webview_window("main") else {
        return;
    };
    square_window_corners(&main_window);
    let mw = main_window.clone();
    main_window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            let _ = mw.hide();
        }
    });
}

/// Brings the main window back from the tray.
pub fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Minimize the main window. When the system tray is active, hide to the tray
/// so the app keeps running in the background (left-click the tray icon to
/// restore); otherwise fall back to a normal taskbar minimize, so the window is
/// never stranded with no way to bring it back.
#[tauri::command]
pub fn minimize_main_window(app: AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if app.tray_by_id(super::tray::TRAY_ID).is_some() {
            let _ = window.hide();
        } else {
            let _ = window.minimize();
        }
    }
}

/// Ask DWM not to round the window's corners. With `shadow: true`, Windows 11
/// rounds frameless windows by default; Windows 10 doesn't round and rejects
/// the attribute, which is harmless.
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
