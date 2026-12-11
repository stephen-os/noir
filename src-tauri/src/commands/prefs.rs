//! Commands for noir's preferences in prefs.json (Preferences view): the
//! appearance and the notification settings. These run synchronously, so
//! changes made in quick succession (typing a colour) are saved in order.

use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::domain::prefs::{Appearance, NotificationPrefs, SharedPrefs};
use crate::events::AppearanceChanged;

/// The theme, custom colours and startup intro.
#[tauri::command]
pub fn appearance_get(prefs: State<'_, SharedPrefs>) -> Result<Appearance, String> {
    Ok(prefs.get().appearance)
}

/// Saves the appearance and tells every window.
#[tauri::command]
pub fn appearance_set(
    app: AppHandle,
    prefs: State<'_, SharedPrefs>,
    appearance: Appearance,
) -> Result<(), String> {
    prefs.update(|p| p.appearance = appearance.clone())?;
    let _ = AppearanceChanged(appearance).emit(&app);
    Ok(())
}

/// When noir gets your attention: notifications, the tray badge, the card highlight.
#[tauri::command]
pub fn notifications_get(prefs: State<'_, SharedPrefs>) -> Result<NotificationPrefs, String> {
    Ok(prefs.get().notifications)
}

/// Saves the notification settings; the status watcher uses them from its next event.
#[tauri::command]
pub fn notifications_set(
    prefs: State<'_, SharedPrefs>,
    notifications: NotificationPrefs,
) -> Result<(), String> {
    prefs.update(|p| p.notifications = notifications)?;
    Ok(())
}
