//! Claude Code's custom slash commands: Markdown files under `~/.claude/commands`
//! (user) or `<project>/.claude/commands` (project). Folders are namespaces.

use crate::infra::paths;
use anyhow::{Context, Result};
use log::{debug, error, info};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

/// Represents a custom slash command
#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
pub struct SlashCommand {
    /// Unique identifier for the command (derived from file path)
    pub id: String,
    /// Command name (without prefix)
    pub name: String,
    /// Full command with prefix (e.g., "/project:optimize")
    pub full_command: String,
    /// Command scope: "project" or "user"
    pub scope: String,
    /// Optional namespace (e.g., "frontend" in "/project:frontend:component")
    pub namespace: Option<String>,
    /// Path to the markdown file
    pub file_path: String,
    /// Command content (markdown body)
    pub content: String,
    /// Optional description from frontmatter
    pub description: Option<String>,
    /// Allowed tools from frontmatter
    pub allowed_tools: Vec<String>,
    /// Whether the command has bash commands (!)
    pub has_bash_commands: bool,
    /// Whether the command has file references (@)
    pub has_file_references: bool,
    /// Whether the command uses $ARGUMENTS placeholder
    pub accepts_arguments: bool,
}

/// YAML frontmatter structure
#[derive(Debug, Deserialize)]
struct CommandFrontmatter {
    #[serde(rename = "allowed-tools")]
    allowed_tools: Option<Vec<String>>,
    description: Option<String>,
}

/// Parse a markdown file with optional YAML frontmatter
fn parse_markdown_with_frontmatter(content: &str) -> Result<(Option<CommandFrontmatter>, String)> {
    let lines: Vec<&str> = content.lines().collect();

    // Check if the file starts with YAML frontmatter
    if lines.is_empty() || lines[0] != "---" {
        // No frontmatter
        return Ok((None, content.to_string()));
    }

    // Find the end of frontmatter
    let mut frontmatter_end = None;
    for (i, line) in lines.iter().enumerate().skip(1) {
        if *line == "---" {
            frontmatter_end = Some(i);
            break;
        }
    }

    if let Some(end) = frontmatter_end {
        // Extract frontmatter
        let frontmatter_content = lines[1..end].join("\n");
        let body_content = lines[(end + 1)..].join("\n");

        // Parse YAML
        match serde_yaml::from_str::<CommandFrontmatter>(&frontmatter_content) {
            Ok(frontmatter) => Ok((Some(frontmatter), body_content)),
            Err(e) => {
                debug!("Failed to parse frontmatter: {}", e);
                // Return full content if frontmatter parsing fails
                Ok((None, content.to_string()))
            }
        }
    } else {
        // Malformed frontmatter, treat as regular content
        Ok((None, content.to_string()))
    }
}

/// Extract command name and namespace from file path
fn extract_command_info(file_path: &Path, base_path: &Path) -> Result<(String, Option<String>)> {
    let relative_path = file_path
        .strip_prefix(base_path)
        .context("Failed to get relative path")?;

    // Folders are the namespace, the file (without .md) is the name. Path
    // components, not a split on '/', so Windows paths work too.
    let without_ext = relative_path.with_extension("");
    let components: Vec<String> = without_ext
        .components()
        .map(|c| c.as_os_str().to_string_lossy().into_owned())
        .collect();

    if components.is_empty() {
        return Err(anyhow::anyhow!("Invalid command path"));
    }

    if components.len() == 1 {
        // No namespace
        Ok((components[0].to_string(), None))
    } else {
        // Last component is the command name, rest is namespace
        let command_name = components.last().unwrap().to_string();
        let namespace = components[..components.len() - 1].join(":");
        Ok((command_name, Some(namespace)))
    }
}

/// Load a single command from a markdown file
fn load_command_from_file(file_path: &Path, base_path: &Path, scope: &str) -> Result<SlashCommand> {
    debug!("Loading command from: {:?}", file_path);

    // Read file content
    let content = fs::read_to_string(file_path).context("Failed to read command file")?;

    // Parse frontmatter
    let (frontmatter, body) = parse_markdown_with_frontmatter(&content)?;

    // Extract command info
    let (name, namespace) = extract_command_info(file_path, base_path)?;

    // Build full command (no scope prefix, just /command or /namespace:command)
    let full_command = match &namespace {
        Some(ns) => format!("/{ns}:{name}"),
        None => format!("/{name}"),
    };

    // Generate unique ID
    let id = format!(
        "{}-{}",
        scope,
        file_path.to_string_lossy().replace('/', "-")
    );

    // Check for special content
    let has_bash_commands = body.contains("!`");
    let has_file_references = body.contains('@');
    let accepts_arguments = body.contains("$ARGUMENTS");

    // Extract metadata from frontmatter
    let (description, allowed_tools) = if let Some(fm) = frontmatter {
        (fm.description, fm.allowed_tools.unwrap_or_default())
    } else {
        (None, Vec::new())
    };

    Ok(SlashCommand {
        id,
        name,
        full_command,
        scope: scope.to_string(),
        namespace,
        file_path: file_path.to_string_lossy().to_string(),
        content: body,
        description,
        allowed_tools,
        has_bash_commands,
        has_file_references,
        accepts_arguments,
    })
}

/// Recursively find all markdown files in a directory
fn find_markdown_files(dir: &Path, files: &mut Vec<PathBuf>) -> Result<()> {
    if !dir.exists() {
        return Ok(());
    }

    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();

        // Skip hidden files/directories
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            if name.starts_with('.') {
                continue;
            }
        }

        if path.is_dir() {
            find_markdown_files(&path, files)?;
        } else if path.is_file() {
            if let Some(ext) = path.extension() {
                if ext == "md" {
                    files.push(path);
                }
            }
        }
    }

    Ok(())
}

/// Create default/built-in slash commands
fn create_default_commands() -> Vec<SlashCommand> {
    vec![
        SlashCommand {
            id: "default-add-dir".to_string(),
            name: "add-dir".to_string(),
            full_command: "/add-dir".to_string(),
            scope: "default".to_string(),
            namespace: None,
            file_path: "".to_string(),
            content: "Add additional working directories".to_string(),
            description: Some("Add additional working directories".to_string()),
            allowed_tools: vec![],
            has_bash_commands: false,
            has_file_references: false,
            accepts_arguments: false,
        },
        SlashCommand {
            id: "default-init".to_string(),
            name: "init".to_string(),
            full_command: "/init".to_string(),
            scope: "default".to_string(),
            namespace: None,
            file_path: "".to_string(),
            content: "Initialize project with CLAUDE.md guide".to_string(),
            description: Some("Initialize project with CLAUDE.md guide".to_string()),
            allowed_tools: vec![],
            has_bash_commands: false,
            has_file_references: false,
            accepts_arguments: false,
        },
        SlashCommand {
            id: "default-review".to_string(),
            name: "review".to_string(),
            full_command: "/review".to_string(),
            scope: "default".to_string(),
            namespace: None,
            file_path: "".to_string(),
            content: "Request code review".to_string(),
            description: Some("Request code review".to_string()),
            allowed_tools: vec![],
            has_bash_commands: false,
            has_file_references: false,
            accepts_arguments: false,
        },
    ]
}

/// Where a scope's commands live: `~/.claude/commands`, or the project's `.claude/commands`.
fn commands_dir(scope: &str, project_path: Option<&str>) -> Result<PathBuf, String> {
    match (scope, project_path) {
        ("user", _) => Ok(paths::claude_commands_dir()?),
        ("project", Some(project)) => Ok(PathBuf::from(project).join(".claude").join("commands")),
        ("project", None) => Err("Project path required for project scope".to_string()),
        _ => Err("Invalid scope. Must be 'project' or 'user'".to_string()),
    }
}

/// Discover all custom slash commands
pub fn list(project_path: Option<&str>) -> Result<Vec<SlashCommand>, String> {
    info!("Discovering slash commands");
    let mut commands = Vec::new();

    // Add default commands
    commands.extend(create_default_commands());

    // Load project commands if project path is provided
    if project_path.is_some() {
        let project_commands_dir = commands_dir("project", project_path)?;
        if project_commands_dir.exists() {
            debug!("Scanning project commands at: {:?}", project_commands_dir);

            let mut md_files = Vec::new();
            if let Err(e) = find_markdown_files(&project_commands_dir, &mut md_files) {
                error!("Failed to find project command files: {}", e);
            } else {
                for file_path in md_files {
                    match load_command_from_file(&file_path, &project_commands_dir, "project") {
                        Ok(cmd) => {
                            debug!("Loaded project command: {}", cmd.full_command);
                            commands.push(cmd);
                        }
                        Err(e) => {
                            error!("Failed to load command from {:?}: {}", file_path, e);
                        }
                    }
                }
            }
        }
    }

    // Load user commands
    if let Ok(user_commands_dir) = paths::claude_commands_dir() {
        if user_commands_dir.exists() {
            debug!("Scanning user commands at: {:?}", user_commands_dir);

            let mut md_files = Vec::new();
            if let Err(e) = find_markdown_files(&user_commands_dir, &mut md_files) {
                error!("Failed to find user command files: {}", e);
            } else {
                for file_path in md_files {
                    match load_command_from_file(&file_path, &user_commands_dir, "user") {
                        Ok(cmd) => {
                            debug!("Loaded user command: {}", cmd.full_command);
                            commands.push(cmd);
                        }
                        Err(e) => {
                            error!("Failed to load command from {:?}: {}", file_path, e);
                        }
                    }
                }
            }
        }
    }

    info!("Found {} slash commands", commands.len());
    Ok(commands)
}

/// The YAML header for a command's description and allowed tools, or nothing when
/// it has neither. Values are written quoted (a JSON string is valid YAML), so text
/// like `Usage: foo` or a newline can't break the header.
fn frontmatter(description: Option<&str>, allowed_tools: &[String]) -> String {
    if description.is_none() && allowed_tools.is_empty() {
        return String::new();
    }
    let quoted = |s: &str| serde_json::to_string(s).expect("a string serializes");
    let mut header = String::from("---\n");
    if let Some(desc) = description {
        header.push_str(&format!("description: {}\n", quoted(desc)));
    }
    if !allowed_tools.is_empty() {
        header.push_str("allowed-tools:\n");
        for tool in allowed_tools {
            header.push_str(&format!("  - {}\n", quoted(tool)));
        }
    }
    header.push_str("---\n\n");
    header
}

/// Where a command is saved: your `~/.claude/commands`, or the project's `.claude/commands`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, specta::Type)]
#[serde(rename_all = "lowercase")]
pub enum Scope {
    User,
    Project,
}

impl Scope {
    fn as_str(self) -> &'static str {
        match self {
            Scope::User => "user",
            Scope::Project => "project",
        }
    }
}

/// A command as the editor saves it. `project_path` is the open project (needed
/// for a project command, and to find a project command moved to user scope);
/// `previous_id` is the command being edited, so a rename moves its file.
#[derive(Debug, Deserialize, specta::Type)]
pub struct CommandDraft {
    pub scope: Scope,
    pub name: String,
    pub namespace: Option<String>,
    pub content: String,
    pub description: Option<String>,
    pub allowed_tools: Vec<String>,
    pub project_path: Option<String>,
    pub previous_id: Option<String>,
}

/// Create or update a slash command. If the command being edited moved (new
/// name, namespace or scope), its old file is removed.
pub fn save(draft: CommandDraft) -> Result<SlashCommand, String> {
    let CommandDraft {
        scope,
        name,
        namespace,
        content,
        description,
        allowed_tools,
        project_path,
        previous_id,
    } = draft;
    let scope = scope.as_str();
    info!("Saving slash command: {} in scope: {}", name, scope);

    // Validate inputs
    if name.is_empty() {
        return Err("Command name cannot be empty".to_string());
    }
    let mut parts =
        std::iter::once(name.as_str()).chain(namespace.iter().flat_map(|ns| ns.split(':')));
    if let Some(bad) = parts.find(|p| !is_valid_segment(p)) {
        return Err(format!(
            "Invalid command name or namespace part \"{bad}\": it can't be empty or `..`, or contain / \\ or :"
        ));
    }

    let base_dir = commands_dir(scope, project_path.as_deref())?;

    // Build file path
    let mut file_path = base_dir.clone();
    if let Some(ns) = &namespace {
        for component in ns.split(':') {
            file_path = file_path.join(component);
        }
    }

    // Create directories if needed
    fs::create_dir_all(&file_path).map_err(|e| format!("Failed to create directories: {}", e))?;

    // Add filename
    file_path = file_path.join(format!("{}.md", name));

    let mut full_content = frontmatter(description.as_deref(), &allowed_tools);
    full_content.push_str(&content);

    // Write file
    fs::write(&file_path, &full_content)
        .map_err(|e| format!("Failed to write command file: {}", e))?;

    // Saved under a new name, namespace or scope: remove the old file so the
    // command isn't left behind twice.
    if let Some(prev) = previous_id {
        let old = list(project_path.as_deref())?
            .into_iter()
            .find(|c| c.id == prev);
        if let Some(old) =
            old.filter(|c| !c.file_path.is_empty() && Path::new(&c.file_path) != file_path)
        {
            fs::remove_file(&old.file_path)
                .map_err(|e| format!("Saved, but couldn't remove the old file: {}", e))?;
            let old_base = commands_dir(&old.scope, project_path.as_deref())?;
            if let Some(parent) = Path::new(&old.file_path).parent() {
                let _ = remove_empty_dirs(parent, &old_base);
            }
        }
    }

    // Load and return the saved command
    load_command_from_file(&file_path, &base_dir, scope)
        .map_err(|e| format!("Failed to load saved command: {}", e))
}

/// Delete a slash command
pub fn delete(command_id: String, project_path: Option<String>) -> Result<String, String> {
    info!("Deleting slash command: {}", command_id);

    // First, we need to determine if this is a project command by parsing the ID
    let is_project_command = command_id.starts_with("project-");

    // If it's a project command and we don't have a project path, error out
    if is_project_command && project_path.is_none() {
        return Err("Project path required to delete project commands".to_string());
    }

    // List all commands (including project commands if applicable)
    let commands = list(project_path.as_deref())?;

    // Find the command by ID
    let command = commands
        .into_iter()
        .find(|cmd| cmd.id == command_id)
        .ok_or_else(|| format!("Command not found: {}", command_id))?;

    // Delete the file
    fs::remove_file(&command.file_path)
        .map_err(|e| format!("Failed to delete command file: {}", e))?;

    // Clean up the namespace folders it leaves empty
    let base = commands_dir(&command.scope, project_path.as_deref())?;
    if let Some(parent) = Path::new(&command.file_path).parent() {
        let _ = remove_empty_dirs(parent, &base);
    }

    Ok(format!("Deleted command: {}", command.full_command))
}

/// Removes `dir` and its parents while they're empty, up to but not including `base`.
fn remove_empty_dirs(dir: &Path, base: &Path) -> Result<()> {
    if dir == base || !dir.starts_with(base) || !dir.exists() {
        return Ok(());
    }

    // Check if directory is empty
    let is_empty = fs::read_dir(dir)?.next().is_none();

    if is_empty {
        fs::remove_dir(dir)?;

        // Try to remove parent if it's also empty
        if let Some(parent) = dir.parent() {
            let _ = remove_empty_dirs(parent, base);
        }
    }

    Ok(())
}

/// A command name or namespace part that stays a single folder or file name.
fn is_valid_segment(s: &str) -> bool {
    !s.is_empty() && s != "." && s != ".." && !s.contains(['/', '\\', ':'])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn namespaces_come_from_folders_on_windows_paths() {
        let base = Path::new(r"C:\Users\x\.claude\commands");
        let file = base.join("git").join("review").join("pr.md");
        assert_eq!(
            extract_command_info(&file, base).unwrap(),
            ("pr".to_string(), Some("git:review".to_string()))
        );
        assert_eq!(
            extract_command_info(&base.join("plain.md"), base).unwrap(),
            ("plain".to_string(), None)
        );
    }

    #[test]
    fn cleanup_stops_at_the_commands_folder() {
        let tmp = tempfile::TempDir::new().unwrap();
        let base = tmp.path().join(".claude").join("commands");
        let nested = base.join("git").join("review");
        fs::create_dir_all(&nested).unwrap();
        remove_empty_dirs(&nested, &base).unwrap();
        assert!(!base.join("git").exists());
        assert!(base.exists(), "the commands folder itself stays");
        // A folder outside the commands folder is never touched.
        let outside = tmp.path().join("other");
        fs::create_dir(&outside).unwrap();
        remove_empty_dirs(&outside, &base).unwrap();
        assert!(outside.exists());
    }

    #[test]
    fn segments_cannot_escape_the_commands_folder() {
        assert!(is_valid_segment("review"));
        for bad in ["", ".", "..", "a/b", r"a\b", "a:b"] {
            assert!(!is_valid_segment(bad), "{bad:?} should be rejected");
        }
    }

    #[test]
    fn the_header_keeps_any_description_and_tools() {
        let desc = "Usage: /review <pr>\nmodel: opus \"quoted\"";
        let tools = vec!["Bash(git commit: *)".to_string(), "Read".to_string()];
        let file = frontmatter(Some(desc), &tools) + "Review the PR.";
        let (header, body) = parse_markdown_with_frontmatter(&file).unwrap();
        let header = header.expect("the header parses");
        assert_eq!(header.description.as_deref(), Some(desc));
        assert_eq!(header.allowed_tools, Some(tools));
        assert_eq!(body.trim(), "Review the PR.");
        assert_eq!(frontmatter(None, &[]), "");
    }
}
