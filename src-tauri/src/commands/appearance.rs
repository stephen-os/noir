//! Commands for noir's appearance (theme, custom colours, startup intro), stored in prefs.json.

use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::domain::prefs::{Appearance, SharedPrefs};
use crate::events::AppearanceChanged;

/// The theme, custom colours and startup intro.
#[tauri::command]
pub fn appearance_get(prefs: State<'_, SharedPrefs>) -> Result<Appearance, String> {
    Ok(prefs.get().appearance)
}

/// Saves the appearance and tells every window. Synchronous, so changes made in
/// quick succession (typing a colour) are saved in order.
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
