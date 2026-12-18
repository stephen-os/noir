//! The main window's behaviour (square corners, minimize and close to tray),
//! the always-on-top floating status widget, and the guard that keeps web links
//! out of noir's windows.
//!
//! The widget loads the same frontend bundle; `main.tsx` renders the compact
//! `FloatingWidget` component when the current window's label is "floating".

use crate::error::AppError;
use tauri::plugin::TauriPlugin;
use tauri::{App, AppHandle, Manager, Runtime, Url, WebviewUrl, WebviewWindowBuilder};

const FLOATING_LABEL: &str = "floating";

/// Opens web links in the default browser instead of inside noir. A link
/// clicked in a transcript would otherwise replace the whole app with that site,
/// and getting back would restart every card.
pub fn link_guard<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("link-guard")
        .on_navigation(|webview, url| {
            let external = is_external(url, webview.config().build.dev_url.as_ref());
            if external {
                log::info!("Opening {url} in the browser");
                let _ = std::process::Command::new("explorer")
                    .arg(url.as_str())
                    .spawn();
            }
            !external
        })
        .build()
}

/// A web page that isn't noir's own. noir is served from `tauri.localhost`, or
/// from the dev server (`dev_url`) under `tauri dev`.
fn is_external(url: &Url, dev_url: Option<&Url>) -> bool {
    let own = url.host_str() == Some("tauri.localhost")
        || dev_url.is_some_and(|dev| dev.origin() == url.origin());
    matches!(url.scheme(), "http" | "https") && !own
}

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
pub fn window_minimize(app: AppHandle) {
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

// Async so it runs off the main thread: a sync command runs inside WebView2's
// request handler there, where building the widget's webview never finishes
// and every later call from the page hangs, freezing noir (#34).
#[tauri::command]
pub async fn floating_toggle(app: AppHandle) -> Result<(), AppError> {
    toggle_floating_window(&app);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_outside_web_pages_count_as_external() {
        let dev = Url::parse("http://127.0.0.1:1430").unwrap();
        let external = |u: &str| is_external(&Url::parse(u).unwrap(), Some(&dev));
        assert!(external("https://docs.anthropic.com/en/docs"));
        assert!(external("http://localhost:3000/"));
        assert!(external("http://127.0.0.1:8080/"));
        assert!(!external("http://tauri.localhost/index.html"));
        assert!(!external("https://tauri.localhost/"));
        assert!(!external("http://127.0.0.1:1430/index.html"));
        assert!(!external("about:blank"));
        // A release build has no dev server.
        assert!(is_external(
            &Url::parse("http://127.0.0.1:1430/").unwrap(),
            None
        ));
    }
}
