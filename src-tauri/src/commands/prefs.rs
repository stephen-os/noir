//! Commands for noir's preferences in prefs.json (Preferences view): the
//! appearance, the notification settings, the agent names and the terminal text. These run
//! synchronously, so changes made in quick succession (typing a colour) are
//! saved in order.

use crate::error::AppError;
use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::app::tray::refresh_tray;
use crate::domain::prefs::{
    clean_agent_names, Appearance, NotificationPrefs, SharedPrefs, TerminalText,
};
use crate::domain::status::StatusState;
use crate::events::AppearanceChanged;

/// The theme, custom colours and startup intro.
#[tauri::command]
pub fn appearance_get(prefs: State<'_, SharedPrefs>) -> Result<Appearance, AppError> {
    Ok(prefs.get().appearance)
}

/// Saves the appearance and tells every window.
#[tauri::command]
pub fn appearance_set(
    app: AppHandle,
    prefs: State<'_, SharedPrefs>,
    appearance: Appearance,
) -> Result<(), AppError> {
    prefs.update(|p| p.appearance = appearance.clone())?;
    let _ = AppearanceChanged(appearance).emit(&app);
    Ok(())
}

/// When noir gets your attention: notifications, the tray badge, the card highlight.
#[tauri::command]
pub fn notifications_get(prefs: State<'_, SharedPrefs>) -> Result<NotificationPrefs, AppError> {
    Ok(prefs.get().notifications)
}

/// The names new agent cards get; empty means the built-in names.
#[tauri::command]
pub fn agent_names_get(prefs: State<'_, SharedPrefs>) -> Result<Vec<String>, AppError> {
    Ok(prefs.get().agent_names)
}

/// Saves the agent names (trimmed, without blanks or repeats) and returns them as saved.
#[tauri::command]
pub fn agent_names_set(
    prefs: State<'_, SharedPrefs>,
    names: Vec<String>,
) -> Result<Vec<String>, AppError> {
    Ok(prefs
        .update(|p| p.agent_names = clean_agent_names(names))?
        .agent_names)
}

/// How agent cards draw their text: font, size, line spacing and weight.
#[tauri::command]
pub fn terminal_text_get(prefs: State<'_, SharedPrefs>) -> Result<TerminalText, AppError> {
    Ok(prefs.get().terminal)
}

/// Saves how agent cards draw their text.
#[tauri::command]
pub fn terminal_text_set(
    prefs: State<'_, SharedPrefs>,
    terminal: TerminalText,
) -> Result<(), AppError> {
    prefs.update(|p| p.terminal = terminal)?;
    Ok(())
}

/// Saves the notification settings; the status watcher uses them from its next
/// event, and the tray badge is repainted now (turning it off clears it).
#[tauri::command]
pub fn notifications_set(
    app: AppHandle,
    prefs: State<'_, SharedPrefs>,
    status: State<'_, StatusState>,
    notifications: NotificationPrefs,
) -> Result<(), AppError> {
    prefs.update(|p| p.notifications = notifications)?;
    refresh_tray(&app, &status);
    Ok(())
}
