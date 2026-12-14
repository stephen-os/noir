//! Commands for MCP servers (the MCP view). Listing reads Claude Code's config;
//! every change runs `claude mcp` in the selected project's folder, so local and
//! project scopes land in the right place.

use crate::error::AppError;
use log::info;
use serde::{Deserialize, Serialize};
use std::fs;
use tauri::{AppHandle, Manager};

use super::blocking;
use crate::domain::mcp::{self, McpServer, NewServer};

/// Result for individual server import
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
pub struct ImportServerResult {
    pub name: String,
    pub success: bool,
    pub error: Option<String>,
}

/// Import result for multiple servers
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
pub struct ImportResult {
    pub imported_count: u32,
    pub failed_count: u32,
    pub servers: Vec<ImportServerResult>,
}

/// The `claude` executable noir uses (the one picked in Preferences, or found).
/// Finding it can run `where` and `claude --version`, so it runs off the async runtime.
async fn claude_path(app: &AppHandle) -> Result<String, AppError> {
    let stored = app
        .state::<crate::domain::prefs::SharedPrefs>()
        .get()
        .claude_binary_path;
    blocking("find claude", move || {
        crate::domain::claude_binary::find_claude_binary(stored.as_deref())
    })
    .await
}

/// Runs `claude mcp <args>` in `cwd` and returns what it printed.
fn run_mcp(claude: &str, args: &[String], cwd: Option<&str>) -> Result<String, String> {
    info!("claude mcp {:?} in {:?}", args.first(), cwd);
    let mut cmd = crate::infra::process::std_command(claude);
    cmd.arg("mcp").args(args);
    if let Some(dir) = cwd {
        cmd.current_dir(dir);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("Failed to run claude: {e}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        Err(format!("{}{}", stderr.trim(), stdout.trim()))
    }
}

/// Local and project scopes belong to a project: they need its folder.
fn folder_for(scope: &str, project_path: Option<String>) -> Result<Option<String>, String> {
    if scope != "user" && project_path.is_none() {
        return Err(format!(
            "Select a workspace first: {scope} servers belong to a project."
        ));
    }
    Ok(project_path)
}

/// The servers Claude Code uses in `project_path` (or your user servers alone).
#[tauri::command]
pub async fn mcp_list(project_path: Option<String>) -> Result<Vec<McpServer>, AppError> {
    blocking("list MCP servers", move || {
        mcp::list(project_path.as_deref())
    })
    .await
}

/// Adds a server with `claude mcp add`.
#[tauri::command]
pub async fn mcp_add(
    app: AppHandle,
    server: NewServer,
    project_path: Option<String>,
) -> Result<String, AppError> {
    let claude = claude_path(&app).await?;
    let cwd = folder_for(&server.scope, project_path)?;
    let args = mcp::add_args(&server)?;
    blocking("add MCP server", move || {
        run_mcp(&claude, &args, cwd.as_deref())
    })
    .await
}

/// Adds a server from its JSON config with `claude mcp add-json`.
#[tauri::command]
pub async fn mcp_add_json(
    app: AppHandle,
    name: String,
    json_config: String,
    scope: String,
    project_path: Option<String>,
) -> Result<String, AppError> {
    let claude = claude_path(&app).await?;
    let cwd = folder_for(&scope, project_path)?;
    let args = vec!["add-json".into(), name, json_config, "-s".into(), scope];
    blocking("add MCP server", move || {
        run_mcp(&claude, &args, cwd.as_deref())
    })
    .await
}

/// Removes a server from one scope.
#[tauri::command]
pub async fn mcp_remove(
    app: AppHandle,
    name: String,
    scope: String,
    project_path: Option<String>,
) -> Result<String, AppError> {
    let claude = claude_path(&app).await?;
    let cwd = folder_for(&scope, project_path)?;
    let args = vec!["remove".into(), name, "-s".into(), scope];
    blocking("remove MCP server", move || {
        run_mcp(&claude, &args, cwd.as_deref())
    })
    .await
}

/// Imports Claude Desktop's servers (from its config under %APPDATA%).
#[tauri::command]
pub async fn mcp_add_from_claude_desktop(
    app: AppHandle,
    scope: String,
    project_path: Option<String>,
) -> Result<ImportResult, AppError> {
    let claude = claude_path(&app).await?;
    let cwd = folder_for(&scope, project_path)?;
    blocking("import from Claude Desktop", move || {
        let config_path = dirs::config_dir()
            .ok_or("Could not find the %APPDATA% folder")?
            .join("Claude")
            .join("claude_desktop_config.json");
        let text = fs::read_to_string(&config_path).map_err(|_| {
            "Claude Desktop's configuration wasn't found. Is Claude Desktop installed?".to_string()
        })?;
        let mut result = ImportResult {
            imported_count: 0,
            failed_count: 0,
            servers: Vec::new(),
        };
        for (name, json) in mcp::desktop_servers(&text)? {
            let added = json.and_then(|json| {
                let args = vec![
                    "add-json".into(),
                    name.clone(),
                    json,
                    "-s".into(),
                    scope.clone(),
                ];
                run_mcp(&claude, &args, cwd.as_deref())
            });
            match &added {
                Ok(_) => result.imported_count += 1,
                Err(_) => result.failed_count += 1,
            }
            result.servers.push(ImportServerResult {
                name,
                success: added.is_ok(),
                error: added.err(),
            });
        }
        Ok(result)
    })
    .await
}

/// Asks Claude Code whether it can connect to a server: its status and any issue.
#[tauri::command]
pub async fn mcp_test_connection(
    app: AppHandle,
    name: String,
    project_path: Option<String>,
) -> Result<String, AppError> {
    let claude = claude_path(&app).await?;
    let args = vec!["get".into(), name];
    blocking("test MCP server", move || {
        run_mcp(&claude, &args, project_path.as_deref()).map(|out| mcp::connection_summary(&out))
    })
    .await
}
