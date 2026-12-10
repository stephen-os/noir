//! Commands for the proxy settings (Settings > Proxy), stored in prefs.json.

use tauri::State;

use crate::domain::prefs::SharedPrefs;
use crate::domain::proxy::{self, ProxySettings};

/// Get the proxy settings
#[tauri::command]
pub async fn get_proxy_settings(prefs: State<'_, SharedPrefs>) -> Result<ProxySettings, String> {
    Ok(prefs.get().proxy)
}

/// Save the proxy settings and apply them to noir and every process it starts
#[tauri::command]
pub async fn save_proxy_settings(
    prefs: State<'_, SharedPrefs>,
    settings: ProxySettings,
) -> Result<(), String> {
    prefs.update(|p| p.proxy = settings.clone())?;
    proxy::apply(&settings);
    Ok(())
}
