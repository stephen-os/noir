//! Commands for what the frontend saves in `~/.noir/state.json` (`domain::ui_state`).
//! They run synchronously, so saves made in quick succession land in order.

use serde_json::{Map, Value};
use tauri::State;

use crate::domain::ui_state::UiState;
use crate::error::AppError;

/// Every saved value by key, or `None` before anything was saved (a first start).
#[tauri::command]
pub fn ui_state_load(state: State<'_, UiState>) -> Result<Option<Map<String, Value>>, AppError> {
    Ok(state.values())
}

/// Saves one value; `null` removes it.
#[tauri::command]
pub fn ui_state_save(
    state: State<'_, UiState>,
    key: String,
    value: Option<Value>,
) -> Result<(), AppError> {
    state.set(key, value)
}
