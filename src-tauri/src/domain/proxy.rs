//! The HTTP(S) proxy noir and every process it starts use: the settings, and
//! applying them as environment variables, which child processes inherit.

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, specta::Type)]
#[serde(default)]
pub struct ProxySettings {
    pub http_proxy: Option<String>,
    pub https_proxy: Option<String>,
    pub no_proxy: Option<String>,
    pub all_proxy: Option<String>,
    pub enabled: bool,
}

impl Default for ProxySettings {
    fn default() -> Self {
        Self {
            http_proxy: None,
            https_proxy: None,
            no_proxy: None,
            all_proxy: None,
            enabled: false,
        }
    }
}

/// Reads the proxy settings from SQLite `app_settings`, where they lived before
/// prefs.json; missing keys keep their defaults.
pub fn from_db(conn: &Connection) -> ProxySettings {
    let mut settings = ProxySettings::default();

    // Query each proxy setting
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
            params![db_key],
            |row| row.get::<_, String>(0),
        ) {
            match field {
                "enabled" => settings.enabled = value == "true",
                "http_proxy" => settings.http_proxy = Some(value).filter(|s| !s.is_empty()),
                "https_proxy" => settings.https_proxy = Some(value).filter(|s| !s.is_empty()),
                "no_proxy" => settings.no_proxy = Some(value).filter(|s| !s.is_empty()),
                "all_proxy" => settings.all_proxy = Some(value).filter(|s| !s.is_empty()),
                _ => {}
            }
        }
    }

    settings
}

/// Sets `key` to `value`, or removes it when the field is empty, so clearing a
/// field takes effect for the next agent without a restart.
fn set_or_clear(key: &str, value: &Option<String>) {
    match value.as_deref().filter(|v| !v.is_empty()) {
        Some(v) => {
            log::info!("Setting {key}={v}");
            std::env::set_var(key, v);
        }
        None => std::env::remove_var(key),
    }
}

/// Apply proxy settings as environment variables
pub fn apply(settings: &ProxySettings) {
    log::info!("Applying proxy settings: enabled={}", settings.enabled);

    if !settings.enabled {
        // Clear proxy environment variables if disabled
        log::info!("Clearing proxy environment variables");
        std::env::remove_var("HTTP_PROXY");
        std::env::remove_var("HTTPS_PROXY");
        std::env::remove_var("NO_PROXY");
        std::env::remove_var("ALL_PROXY");
        // Also clear lowercase versions
        std::env::remove_var("http_proxy");
        std::env::remove_var("https_proxy");
        std::env::remove_var("no_proxy");
        std::env::remove_var("all_proxy");
        return;
    }

    // Ensure NO_PROXY includes localhost by default
    let mut no_proxy_list = vec!["localhost", "127.0.0.1", "::1", "0.0.0.0"];
    if let Some(user_no_proxy) = &settings.no_proxy {
        if !user_no_proxy.is_empty() {
            no_proxy_list.push(user_no_proxy.as_str());
        }
    }
    let no_proxy_value = no_proxy_list.join(",");

    // Set proxy environment variables (uppercase is standard)
    set_or_clear("HTTP_PROXY", &settings.http_proxy);
    set_or_clear("HTTPS_PROXY", &settings.https_proxy);

    // Always set NO_PROXY to include localhost
    log::info!("Setting NO_PROXY={}", no_proxy_value);
    std::env::set_var("NO_PROXY", &no_proxy_value);

    set_or_clear("ALL_PROXY", &settings.all_proxy);

    // Log current proxy environment variables for debugging
    log::info!("Current proxy environment variables:");
    for (key, value) in std::env::vars() {
        if key.contains("PROXY") || key.contains("proxy") {
            log::info!("  {}={}", key, value);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clearing_a_field_removes_its_variable() {
        let mut settings = ProxySettings {
            enabled: true,
            https_proxy: Some("http://proxy.test:3128".into()),
            ..ProxySettings::default()
        };
        apply(&settings);
        assert_eq!(
            std::env::var("HTTPS_PROXY").as_deref(),
            Ok("http://proxy.test:3128")
        );

        settings.https_proxy = Some(String::new());
        apply(&settings);
        assert!(std::env::var("HTTPS_PROXY").is_err());
    }
}
