//! noir's own database as the Storage view shows it: list tables, page through
//! one, edit its rows, run SQL. Plain functions over a connection; table and
//! column names from the frontend are checked against the schema and quoted.

use std::collections::{HashMap, HashSet};

use rusqlite::{params, types::ValueRef, Connection, Result as SqliteResult};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value as JsonValue};

/// Represents metadata about a database table
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct TableInfo {
    pub name: String,
    pub row_count: i64,
    pub columns: Vec<ColumnInfo>,
}

/// Represents metadata about a table column
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct ColumnInfo {
    pub cid: i32,
    pub name: String,
    pub type_name: String,
    pub notnull: bool,
    pub dflt_value: Option<String>,
    pub pk: bool,
}

/// Represents a page of table data
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct TableData {
    pub table_name: String,
    pub columns: Vec<ColumnInfo>,
    pub rows: Vec<Map<String, JsonValue>>,
    pub total_rows: i64,
    pub page: i64,
    pub page_size: i64,
    pub total_pages: i64,
}

/// SQL query result
#[derive(Debug, Serialize, Deserialize, Clone, specta::Type)]
pub struct QueryResult {
    pub columns: Vec<String>,
    pub rows: Vec<Vec<JsonValue>>,
    pub rows_affected: Option<i64>,
    pub last_insert_rowid: Option<i64>,
}

/// Every table with its row count and columns.
pub fn list_tables(conn: &Connection) -> Result<Vec<TableInfo>, String> {
    let mut stmt = conn
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .map_err(|e| e.to_string())?;
    let table_names: Vec<String> = stmt
        .query_map([], |row| row.get(0))
        .map_err(|e| e.to_string())?
        .collect::<SqliteResult<Vec<_>>>()
        .map_err(|e| e.to_string())?;

    let mut tables = Vec::new();
    for name in table_names {
        let row_count: i64 = conn
            .query_row(
                &format!("SELECT COUNT(*) FROM {}", ident(&name)),
                [],
                |row| row.get(0),
            )
            .unwrap_or(0);
        let columns = table_columns(conn, &name)?;
        tables.push(TableInfo {
            name,
            row_count,
            columns,
        });
    }
    Ok(tables)
}

/// One page of a table's rows, optionally only those whose text columns contain `search`.
pub fn read_table(
    conn: &Connection,
    table: &str,
    page: i64,
    page_size: i64,
    search: Option<&str>,
) -> Result<TableData, String> {
    ensure_table(conn, table)?;
    let columns = table_columns(conn, table)?;

    // Search the text columns, if there are any.
    let search_conditions: Vec<String> = search
        .map(|search| {
            columns
                .iter()
                .filter(|col| col.type_name.contains("TEXT") || col.type_name.contains("VARCHAR"))
                .map(|col| {
                    format!(
                        "{} LIKE '%{}%'",
                        ident(&col.name),
                        search.replace("'", "''")
                    )
                })
                .collect()
        })
        .unwrap_or_default();
    let where_clause = if search_conditions.is_empty() {
        String::new()
    } else {
        format!(" WHERE {}", search_conditions.join(" OR "))
    };
    let from = format!("{}{}", ident(table), where_clause);

    let total_rows: i64 = conn
        .query_row(&format!("SELECT COUNT(*) FROM {from}"), [], |row| {
            row.get(0)
        })
        .unwrap_or(0);
    let offset = (page - 1) * page_size;
    let total_pages = (total_rows as f64 / page_size as f64).ceil() as i64;

    let mut stmt = conn
        .prepare(&format!("SELECT * FROM {from} LIMIT ? OFFSET ?"))
        .map_err(|e| e.to_string())?;
    let rows: Vec<Map<String, JsonValue>> = stmt
        .query_map(params![page_size, offset], |row| {
            let mut row_map = Map::new();
            for (idx, col) in columns.iter().enumerate() {
                row_map.insert(col.name.clone(), cell_to_json(row.get_ref(idx)?));
            }
            Ok(row_map)
        })
        .map_err(|e| e.to_string())?
        .collect::<SqliteResult<Vec<_>>>()
        .map_err(|e| e.to_string())?;

    Ok(TableData {
        table_name: table.to_string(),
        columns,
        rows,
        total_rows,
        page,
        page_size,
        total_pages,
    })
}

/// Sets `updates` on the row whose primary key columns equal `primary_key`.
pub fn update_row(
    conn: &Connection,
    table: &str,
    primary_key: &HashMap<String, JsonValue>,
    updates: &HashMap<String, JsonValue>,
) -> Result<(), String> {
    ensure_table(conn, table)?;
    ensure_columns(conn, table, updates.keys().chain(primary_key.keys()))?;

    let set_clauses: Vec<String> = updates
        .keys()
        .enumerate()
        .map(|(idx, key)| format!("{} = ?{}", ident(key), idx + 1))
        .collect();
    let where_clauses: Vec<String> = primary_key
        .keys()
        .enumerate()
        .map(|(idx, key)| format!("{} = ?{}", ident(key), idx + updates.len() + 1))
        .collect();
    let query = format!(
        "UPDATE {} SET {} WHERE {}",
        ident(table),
        set_clauses.join(", "),
        where_clauses.join(" AND ")
    );

    let params = updates
        .values()
        .chain(primary_key.values())
        .map(json_to_sql_value)
        .collect::<Result<Vec<_>, _>>()?;
    conn.execute(
        &query,
        rusqlite::params_from_iter(params.iter().map(|p| p.as_ref())),
    )
    .map_err(|e| format!("Failed to update row: {}", e))?;
    Ok(())
}

/// Deletes the row whose primary key columns equal `primary_key`.
pub fn delete_row(
    conn: &Connection,
    table: &str,
    primary_key: &HashMap<String, JsonValue>,
) -> Result<(), String> {
    ensure_table(conn, table)?;
    ensure_columns(conn, table, primary_key.keys())?;

    let where_clauses: Vec<String> = primary_key
        .keys()
        .enumerate()
        .map(|(idx, key)| format!("{} = ?{}", ident(key), idx + 1))
        .collect();
    let query = format!(
        "DELETE FROM {} WHERE {}",
        ident(table),
        where_clauses.join(" AND ")
    );

    let params = primary_key
        .values()
        .map(json_to_sql_value)
        .collect::<Result<Vec<_>, _>>()?;
    conn.execute(
        &query,
        rusqlite::params_from_iter(params.iter().map(|p| p.as_ref())),
    )
    .map_err(|e| format!("Failed to delete row: {}", e))?;
    Ok(())
}

/// Inserts a row and returns its rowid.
pub fn insert_row(
    conn: &Connection,
    table: &str,
    values: &HashMap<String, JsonValue>,
) -> Result<i64, String> {
    ensure_table(conn, table)?;
    ensure_columns(conn, table, values.keys())?;

    let columns: Vec<String> = values.keys().map(|c| ident(c)).collect();
    let placeholders: Vec<String> = (1..=columns.len()).map(|i| format!("?{}", i)).collect();
    let query = format!(
        "INSERT INTO {} ({}) VALUES ({})",
        ident(table),
        columns.join(", "),
        placeholders.join(", ")
    );

    let params = values
        .values()
        .map(json_to_sql_value)
        .collect::<Result<Vec<_>, _>>()?;
    conn.execute(
        &query,
        rusqlite::params_from_iter(params.iter().map(|p| p.as_ref())),
    )
    .map_err(|e| format!("Failed to insert row: {}", e))?;
    Ok(conn.last_insert_rowid())
}

/// Runs any SQL (the SQL console): a SELECT returns its rows, anything else how
/// many rows it changed.
pub fn execute_sql(conn: &Connection, query: &str) -> Result<QueryResult, String> {
    if !query.trim().to_uppercase().starts_with("SELECT") {
        let rows_affected = conn.execute(query, []).map_err(|e| e.to_string())?;
        return Ok(QueryResult {
            columns: vec![],
            rows: vec![],
            rows_affected: Some(rows_affected as i64),
            last_insert_rowid: Some(conn.last_insert_rowid()),
        });
    }

    let mut stmt = conn.prepare(query).map_err(|e| e.to_string())?;
    let column_count = stmt.column_count();
    let columns: Vec<String> = (0..column_count)
        .map(|i| stmt.column_name(i).unwrap_or("").to_string())
        .collect();
    let rows: Vec<Vec<JsonValue>> = stmt
        .query_map([], |row| {
            (0..column_count)
                .map(|i| Ok(cell_to_json(row.get_ref(i)?)))
                .collect()
        })
        .map_err(|e| e.to_string())?
        .collect::<SqliteResult<Vec<_>>>()
        .map_err(|e| e.to_string())?;
    Ok(QueryResult {
        columns,
        rows,
        rows_affected: None,
        last_insert_rowid: None,
    })
}

/// Drops noir's tables, so the next open recreates them empty.
pub fn drop_tables(conn: &Connection) -> Result<(), String> {
    // Foreign keys off, so the order doesn't matter.
    conn.execute("PRAGMA foreign_keys = OFF", [])
        .map_err(|e| format!("Failed to disable foreign keys: {}", e))?;
    for table in ["agent_runs", "agents", "app_settings"] {
        conn.execute(&format!("DROP TABLE IF EXISTS {table}"), [])
            .map_err(|e| format!("Failed to drop {table} table: {}", e))?;
    }
    conn.execute("PRAGMA foreign_keys = ON", [])
        .map_err(|e| format!("Failed to re-enable foreign keys: {}", e))?;
    Ok(())
}

/// A table's columns, in order.
fn table_columns(conn: &Connection, table: &str) -> Result<Vec<ColumnInfo>, String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({})", ident(table)))
        .map_err(|e| e.to_string())?;
    let columns = stmt
        .query_map([], |row| {
            Ok(ColumnInfo {
                cid: row.get(0)?,
                name: row.get(1)?,
                type_name: row.get(2)?,
                notnull: row.get::<_, i32>(3)? != 0,
                dflt_value: row.get(4)?,
                pk: row.get::<_, i32>(5)? != 0,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<SqliteResult<Vec<_>>>()
        .map_err(|e| e.to_string());
    columns
}

/// A cell as JSON; blobs as base64 text.
fn cell_to_json(value: ValueRef<'_>) -> JsonValue {
    match value {
        ValueRef::Null => JsonValue::Null,
        ValueRef::Integer(i) => JsonValue::Number(serde_json::Number::from(i)),
        ValueRef::Real(f) => match serde_json::Number::from_f64(f) {
            Some(n) => JsonValue::Number(n),
            None => JsonValue::String(f.to_string()),
        },
        ValueRef::Text(s) => JsonValue::String(String::from_utf8_lossy(s).to_string()),
        ValueRef::Blob(b) => JsonValue::String(base64::Engine::encode(
            &base64::engine::general_purpose::STANDARD,
            b,
        )),
    }
}

/// Errors unless `table` is a table in the database.
fn ensure_table(conn: &Connection, table: &str) -> Result<(), String> {
    let count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?",
            params![table],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if count > 0 {
        Ok(())
    } else {
        Err("Invalid table name".to_string())
    }
}

/// Errors unless every name in `columns` is a real column of `table`. Column
/// names come from the frontend and are spliced into SQL, so they must be checked
/// against the schema first (`table` must already be validated).
fn ensure_columns<'a>(
    conn: &Connection,
    table: &str,
    columns: impl IntoIterator<Item = &'a String>,
) -> Result<(), String> {
    let known: HashSet<String> = table_columns(conn, table)?
        .into_iter()
        .map(|c| c.name)
        .collect();
    match columns.into_iter().find(|c| !known.contains(*c)) {
        Some(bad) => Err(format!("Unknown column: {}", bad)),
        None => Ok(()),
    }
}

/// A table or column name quoted for SQL, so names with spaces or that are
/// keywords (which the SQL console can create) work too.
fn ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

/// Helper function to convert JSON value to SQL value
fn json_to_sql_value(value: &JsonValue) -> Result<Box<dyn rusqlite::ToSql>, String> {
    match value {
        JsonValue::Null => Ok(Box::new(rusqlite::types::Null)),
        JsonValue::Bool(b) => Ok(Box::new(*b)),
        JsonValue::Number(n) => {
            if let Some(i) = n.as_i64() {
                Ok(Box::new(i))
            } else if let Some(f) = n.as_f64() {
                Ok(Box::new(f))
            } else {
                Err("Invalid number value".to_string())
            }
        }
        JsonValue::String(s) => Ok(Box::new(s.clone())),
        _ => Err("Unsupported value type".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn db() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::infra::db::migrate(&conn).unwrap();
        conn
    }

    #[test]
    fn ensure_columns_rejects_names_that_are_not_columns() {
        let conn = db();
        let ok = ["key".to_string(), "value".to_string()];
        assert!(ensure_columns(&conn, "app_settings", &ok).is_ok());
        let injected = ["value = 'x'; DROP TABLE agents; --".to_string()];
        assert!(ensure_columns(&conn, "app_settings", &injected).is_err());
    }

    #[test]
    fn odd_table_and_column_names_work() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute(r#"CREATE TABLE "my ""odd"" table" ("order" TEXT)"#, [])
            .unwrap();
        let table = r#"my "odd" table"#;
        let values = HashMap::from([("order".to_string(), JsonValue::from("x"))]);
        insert_row(&conn, table, &values).unwrap();
        let tables = list_tables(&conn).unwrap();
        assert_eq!((tables[0].name.as_str(), tables[0].row_count), (table, 1));
        let page = read_table(&conn, table, 1, 10, Some("x")).unwrap();
        assert_eq!(page.rows[0]["order"], "x");
    }

    #[test]
    fn rows_can_be_added_changed_searched_and_removed() {
        let conn = db();
        let row = |k: &str, v: &str| {
            HashMap::from([
                ("key".to_string(), JsonValue::from(k)),
                ("value".to_string(), JsonValue::from(v)),
            ])
        };
        insert_row(&conn, "app_settings", &row("theme", "dark")).unwrap();
        insert_row(&conn, "app_settings", &row("font", "mono")).unwrap();
        let key = HashMap::from([("key".to_string(), JsonValue::from("theme"))]);
        let value = HashMap::from([("value".to_string(), JsonValue::from("gray"))]);
        update_row(&conn, "app_settings", &key, &value).unwrap();

        let found = read_table(&conn, "app_settings", 1, 10, Some("gray")).unwrap();
        assert_eq!((found.total_rows, found.total_pages), (1, 1));
        assert_eq!(found.rows[0]["key"], "theme");

        delete_row(&conn, "app_settings", &key).unwrap();
        assert_eq!(
            read_table(&conn, "app_settings", 1, 10, None)
                .unwrap()
                .total_rows,
            1
        );
        assert!(read_table(&conn, "nope", 1, 10, None).is_err());
    }

    #[test]
    fn the_console_runs_selects_and_changes() {
        let conn = db();
        let changed = execute_sql(
            &conn,
            "INSERT INTO app_settings (key, value) VALUES ('a', 'b')",
        )
        .unwrap();
        assert_eq!(changed.rows_affected, Some(1));
        let selected = execute_sql(&conn, "  select key, value from app_settings").unwrap();
        assert_eq!(selected.columns, ["key", "value"]);
        assert_eq!(
            selected.rows,
            [[JsonValue::from("a"), JsonValue::from("b")]]
        );
    }
}
