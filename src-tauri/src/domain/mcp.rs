//! Claude Code's MCP servers. Claude Code owns their config: noir reads it to list
//! them (`~/.claude.json` for user and local scope, `<project>/.mcp.json` for project
//! scope) and changes it only through `claude mcp`.

use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::infra::paths;

/// A configured MCP server, as Claude Code's config describes it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, specta::Type)]
pub struct McpServer {
    pub name: String,
    /// "stdio", "sse" or "http".
    pub transport: String,
    /// The program a stdio server runs.
    pub command: Option<String>,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
    /// Where an sse or http server is.
    pub url: Option<String>,
    /// "local" (you, in this project), "project" (shared via .mcp.json) or "user".
    pub scope: String,
}

/// A server to add with `claude mcp add`.
#[derive(Debug, Clone, Deserialize, specta::Type)]
pub struct NewServer {
    pub name: String,
    /// "stdio", "sse" or "http".
    pub transport: String,
    pub command: Option<String>,
    pub args: Vec<String>,
    pub env: BTreeMap<String, String>,
    pub url: Option<String>,
    pub scope: String,
}

/// The servers Claude Code would use in `project` (or anywhere, for user scope),
/// in its order of precedence: local, project, user.
pub fn list(project: Option<&str>) -> Result<Vec<McpServer>, String> {
    let claude_json = read_json(&paths::claude_json_file()?)?;
    let mcp_json = match project {
        Some(p) => read_json(&Path::new(p).join(".mcp.json"))?,
        None => Value::Null,
    };
    Ok(servers_from(&claude_json, &mcp_json, project))
}

/// A JSON file's contents; nothing (null) if it doesn't exist.
fn read_json(path: &Path) -> Result<Value, String> {
    match fs::read_to_string(path) {
        Ok(text) => serde_json::from_str(&text)
            .map_err(|e| format!("Couldn't read {}: {e}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(e) => Err(format!("Couldn't read {}: {e}", path.display())),
    }
}

fn servers_from(claude_json: &Value, mcp_json: &Value, project: Option<&str>) -> Vec<McpServer> {
    let local = project
        .and_then(|p| project_entry(claude_json, p))
        .and_then(|entry| entry.get("mcpServers"));
    [
        ("local", local),
        ("project", mcp_json.get("mcpServers")),
        ("user", claude_json.get("mcpServers")),
    ]
    .into_iter()
    .flat_map(|(scope, servers)| {
        servers
            .and_then(Value::as_object)
            .into_iter()
            .flatten()
            .map(move |(name, config)| server(name, config, scope))
    })
    .collect()
}

fn server(name: &str, config: &Value, scope: &str) -> McpServer {
    let text = |key: &str| config.get(key).and_then(Value::as_str).map(str::to_string);
    McpServer {
        name: name.to_string(),
        transport: text("type").unwrap_or_else(|| "stdio".to_string()),
        command: text("command"),
        args: config
            .get("args")
            .and_then(Value::as_array)
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default(),
        env: config
            .get("env")
            .and_then(Value::as_object)
            .map(|e| {
                e.iter()
                    .filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_string())))
                    .collect()
            })
            .unwrap_or_default(),
        url: text("url"),
        scope: scope.to_string(),
    }
}

/// The project's entry in `~/.claude.json`, whose keys look like `C:/Users/me/dev/app`.
fn project_entry<'a>(claude_json: &'a Value, project: &str) -> Option<&'a Value> {
    let key = |p: &str| p.replace('\\', "/").trim_end_matches('/').to_lowercase();
    let wanted = key(project);
    claude_json
        .get("projects")?
        .as_object()?
        .iter()
        .find(|(k, _)| key(k) == wanted)
        .map(|(_, v)| v)
}

/// The arguments after `claude mcp` that add `server`. The name comes before any
/// `-e`, which takes several values and would swallow it.
pub fn add_args(server: &NewServer) -> Result<Vec<String>, String> {
    let name = server.name.trim();
    if name.is_empty() {
        return Err("A server needs a name.".to_string());
    }
    let mut args = vec!["add".to_string(), "-s".to_string(), server.scope.clone()];
    match server.transport.as_str() {
        "stdio" => {
            let command = server
                .command
                .as_deref()
                .map(str::trim)
                .filter(|c| !c.is_empty())
                .ok_or("A stdio server needs a command.")?;
            args.push(name.to_string());
            for (key, value) in &server.env {
                args.extend(["-e".to_string(), format!("{key}={value}")]);
            }
            args.extend(["--".to_string(), command.to_string()]);
            args.extend(server.args.iter().cloned());
        }
        transport @ ("sse" | "http") => {
            let url = server
                .url
                .as_deref()
                .map(str::trim)
                .filter(|u| !u.is_empty())
                .ok_or("This server needs a URL.")?;
            args.extend([
                "--transport".to_string(),
                transport.to_string(),
                name.to_string(),
                url.to_string(),
            ]);
        }
        other => return Err(format!("Unknown transport: {other}")),
    }
    Ok(args)
}

/// What `claude mcp get` says about a server's connection: its `Status:` and
/// `Issue:` lines (it exits 0 either way), or its whole output if it has neither.
pub fn connection_summary(get_output: &str) -> String {
    let lines: Vec<&str> = get_output
        .lines()
        .map(str::trim)
        .filter(|l| l.starts_with("Status:") || l.starts_with("Issue:"))
        .collect();
    if lines.is_empty() {
        get_output.trim().to_string()
    } else {
        lines.join("\n")
    }
}

/// A server's name, and its config as `claude mcp add-json` takes it or why it can't be imported.
pub type DesktopServer = (String, Result<String, String>);

/// Each server in a Claude Desktop config, as `claude mcp add-json` takes it, or
/// why it can't be imported.
pub fn desktop_servers(config_text: &str) -> Result<Vec<DesktopServer>, String> {
    let config: Value = serde_json::from_str(config_text)
        .map_err(|e| format!("Failed to parse Claude Desktop config: {e}"))?;
    let servers = config
        .get("mcpServers")
        .and_then(Value::as_object)
        .ok_or("No MCP servers found in Claude Desktop config")?;
    Ok(servers
        .iter()
        .map(|(name, server)| {
            let json = match server.get("command").and_then(Value::as_str) {
                None => Err("Missing command field".to_string()),
                Some(command) => Ok(serde_json::json!({
                    "type": "stdio",
                    "command": command,
                    "args": server.get("args").cloned().unwrap_or_else(|| serde_json::json!([])),
                    "env": server.get("env").cloned().unwrap_or_else(|| serde_json::json!({})),
                })
                .to_string()),
            };
            (name.clone(), json)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn lists_each_scope_with_its_real_settings() {
        let claude_json = json!({
            "mcpServers": { "fs": { "type": "stdio", "command": "node", "args": ["fs.js"], "env": { "ROOT": "C:\\work" } } },
            "projects": {
                "C:/Users/me/dev/app": { "mcpServers": { "docs": { "type": "http", "url": "https://docs.example/mcp" } } },
                "C:/Users/me/dev/other": { "mcpServers": { "elsewhere": { "command": "x" } } }
            }
        });
        let mcp_json = json!({ "mcpServers": { "team": { "type": "sse", "url": "https://team.example/sse" } } });
        let servers = servers_from(&claude_json, &mcp_json, Some(r"c:\Users\me\dev\app\"));
        let summary: Vec<_> = servers
            .iter()
            .map(|s| (s.name.as_str(), s.scope.as_str(), s.transport.as_str()))
            .collect();
        assert_eq!(
            summary,
            [
                ("docs", "local", "http"),
                ("team", "project", "sse"),
                ("fs", "user", "stdio")
            ]
        );
        assert_eq!(servers[0].url.as_deref(), Some("https://docs.example/mcp"));
        assert_eq!(servers[2].args, ["fs.js"]);
        assert_eq!(servers[2].env["ROOT"], "C:\\work");
    }

    #[test]
    fn without_a_project_only_user_servers_show() {
        let claude_json = json!({
            "mcpServers": { "fs": { "command": "node" } },
            "projects": { "C:/app": { "mcpServers": { "docs": { "command": "x" } } } }
        });
        let servers = servers_from(&claude_json, &Value::Null, None);
        assert_eq!(servers.len(), 1);
        assert_eq!(
            servers[0].transport, "stdio",
            "a server without a type is stdio"
        );
    }

    fn new_server(transport: &str) -> NewServer {
        NewServer {
            name: "fs".into(),
            transport: transport.into(),
            command: Some("node".into()),
            args: vec!["server.js".into(), "--root".into(), "C:\\a b".into()],
            env: BTreeMap::from([("TOKEN".into(), "x=y".into())]),
            url: Some("https://example.com/mcp".into()),
            scope: "local".into(),
        }
    }

    #[test]
    fn stdio_puts_the_name_before_its_env() {
        assert_eq!(
            add_args(&new_server("stdio")).unwrap(),
            [
                "add",
                "-s",
                "local",
                "fs",
                "-e",
                "TOKEN=x=y",
                "--",
                "node",
                "server.js",
                "--root",
                "C:\\a b"
            ]
        );
    }

    #[test]
    fn remote_servers_take_a_transport_and_url() {
        assert_eq!(
            add_args(&new_server("http")).unwrap(),
            [
                "add",
                "-s",
                "local",
                "--transport",
                "http",
                "fs",
                "https://example.com/mcp"
            ]
        );
        let mut no_url = new_server("sse");
        no_url.url = Some(" ".into());
        assert!(add_args(&no_url).is_err());
    }

    #[test]
    fn summarizes_the_connection_status() {
        let out = "docs:\n  Scope: Local config\n  Status: ✘ Failed to connect\n  Issue: ENOTFOUND\n  Type: http\n";
        assert_eq!(
            connection_summary(out),
            "Status: ✘ Failed to connect\nIssue: ENOTFOUND"
        );
        assert_eq!(connection_summary("  something else \n"), "something else");
    }

    #[test]
    fn converts_desktop_servers() {
        let text =
            r#"{ "mcpServers": { "fs": { "command": "npx", "args": ["-y", "fs"] }, "bad": {} } }"#;
        let servers = desktop_servers(text).unwrap();
        let fs: Value = serde_json::from_str(
            servers
                .iter()
                .find(|s| s.0 == "fs")
                .unwrap()
                .1
                .as_ref()
                .unwrap(),
        )
        .unwrap();
        assert_eq!(
            fs,
            json!({ "type": "stdio", "command": "npx", "args": ["-y", "fs"], "env": {} })
        );
        assert!(servers.iter().find(|s| s.0 == "bad").unwrap().1.is_err());
    }
}
