//! Commands for the Storage view: noir's own database. The SQL lives in
//! `domain::storage`.

use crate::error::AppError;
use std::collections::HashMap;

use serde_json::Value as JsonValue;
use tauri::{AppHandle, Manager, State};

use crate::domain::storage::{self, QueryResult, TableData, TableInfo};
use crate::infra::db::{self, Database};

/// List all tables in the database
#[tauri::command]
pub async fn storage_list_tables(db: State<'_, Database>) -> Result<Vec<TableInfo>, AppError> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    Ok(storage::list_tables(&conn)?)
}

/// Read table data with pagination
#[tauri::command]
#[allow(non_snake_case)]
pub async fn storage_read_table(
    db: State<'_, Database>,
    tableName: String,
    page: i64,
    pageSize: i64,
    searchQuery: Option<String>,
) -> Result<TableData, AppError> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    Ok(storage::read_table(
        &conn,
        &tableName,
        page,
        pageSize,
        searchQuery.as_deref(),
    )?)
}

/// Update a row in a table
#[tauri::command]
#[allow(non_snake_case)]
pub async fn storage_update_row(
    db: State<'_, Database>,
    tableName: String,
    primaryKeyValues: HashMap<String, JsonValue>,
    updates: HashMap<String, JsonValue>,
) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    Ok(storage::update_row(
        &conn,
        &tableName,
        &primaryKeyValues,
        &updates,
    )?)
}

/// Delete a row from a table
#[tauri::command]
#[allow(non_snake_case)]
pub async fn storage_delete_row(
    db: State<'_, Database>,
    tableName: String,
    primaryKeyValues: HashMap<String, JsonValue>,
) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    Ok(storage::delete_row(&conn, &tableName, &primaryKeyValues)?)
}

/// Insert a new row into a table
#[tauri::command]
#[allow(non_snake_case)]
pub async fn storage_insert_row(
    db: State<'_, Database>,
    tableName: String,
    values: HashMap<String, JsonValue>,
) -> Result<i64, AppError> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    Ok(storage::insert_row(&conn, &tableName, &values)?)
}

/// Execute a raw SQL query
#[tauri::command]
pub async fn storage_execute_sql(
    db: State<'_, Database>,
    query: String,
) -> Result<QueryResult, AppError> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    Ok(storage::execute_sql(&conn, &query)?)
}

/// Reset the entire database (with confirmation)
#[tauri::command]
pub async fn storage_reset_database(app: AppHandle) -> Result<(), AppError> {
    let db_state = app.state::<Database>();
    {
        let conn = db_state.0.lock().map_err(|e| e.to_string())?;
        storage::drop_tables(&conn)?;
    }

    // Opening it again recreates the tables, empty.
    let new_conn = db::open(&app).map_err(|e| format!("Failed to reset database: {}", e))?;
    let mut conn = db_state.0.lock().map_err(|e| e.to_string())?;
    *conn = new_conn;
    conn.execute("VACUUM", []).map_err(|e| e.to_string())?;
    Ok(())
}
