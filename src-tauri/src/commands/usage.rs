//! Commands for the Usage view. Each walks every transcript, so it runs on the
//! blocking pool.

use super::blocking;
use crate::domain::usage::{self, UsageStats};
use crate::error::AppError;

/// Usage between two local days (inclusive, `YYYY-MM-DD`); all time when both are omitted.
#[tauri::command]
pub async fn usage_stats(from: Option<String>, to: Option<String>) -> Result<UsageStats, AppError> {
    blocking("read usage", move || usage::stats(from, to)).await
}
