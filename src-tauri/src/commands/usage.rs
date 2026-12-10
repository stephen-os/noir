//! Commands for the Usage view. Each walks every transcript, so it runs on the
//! blocking pool.

use super::blocking;
use crate::domain::usage::{self, ProjectUsage, UsageStats};

/// Usage totals for the last `days` days (all time when omitted)
#[tauri::command]
pub async fn get_usage_stats(days: Option<u32>) -> Result<UsageStats, String> {
    blocking("read usage", move || usage::stats(days)).await
}

/// Usage totals between two dates
#[tauri::command]
pub async fn get_usage_by_date_range(
    start_date: String,
    end_date: String,
) -> Result<UsageStats, String> {
    blocking("read usage", move || {
        usage::stats_between(start_date, end_date)
    })
    .await
}

/// Usage per project, optionally limited to a date range and ordered
#[tauri::command]
pub async fn get_session_stats(
    since: Option<String>,
    until: Option<String>,
    order: Option<String>,
) -> Result<Vec<ProjectUsage>, String> {
    blocking("read usage", move || usage::by_project(since, until, order)).await
}
