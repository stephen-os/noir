//! Where Claude Code and noir keep their files: one definition of each path.

use std::path::PathBuf;

use crate::error::AppError;

pub fn home() -> Result<PathBuf, AppError> {
    dirs::home_dir().ok_or_else(|| AppError::NotFound("Could not find your home directory".into()))
}

/// `~/.claude`: Claude Code's config and history.
pub fn claude_dir() -> Result<PathBuf, AppError> {
    Ok(home()?.join(".claude"))
}

/// `~/.claude/projects`: one folder of session transcripts per project.
pub fn claude_projects_dir() -> Result<PathBuf, AppError> {
    Ok(claude_dir()?.join("projects"))
}

/// `~/.claude/sessions`: one file per running claude, with its process id and session.
/// Internal to Claude Code and undocumented.
pub fn claude_sessions_dir() -> Result<PathBuf, AppError> {
    Ok(claude_dir()?.join("sessions"))
}

/// `~/.claude/commands`: the user's slash commands.
pub fn claude_commands_dir() -> Result<PathBuf, AppError> {
    Ok(claude_dir()?.join("commands"))
}

/// `~/.claude/settings.json`: the user-scope Claude Code settings.
pub fn claude_settings_file() -> Result<PathBuf, AppError> {
    Ok(claude_dir()?.join("settings.json"))
}

/// `~/.claude.json`: Claude Code's own state, including user- and local-scope MCP servers.
pub fn claude_json_file() -> Result<PathBuf, AppError> {
    Ok(home()?.join(".claude.json"))
}

/// `~/.noir`: noir's own files.
pub fn noir_dir() -> Result<PathBuf, AppError> {
    Ok(home()?.join(".noir"))
}

/// `~/.noir/hooks`: the status-hook helper script.
pub fn noir_hooks_dir() -> Result<PathBuf, AppError> {
    Ok(noir_dir()?.join("hooks"))
}

/// `~/.noir/hook-events.jsonl`: what the status hooks append to.
pub fn noir_hook_events_file() -> Result<PathBuf, AppError> {
    Ok(noir_dir()?.join("hook-events.jsonl"))
}

/// `~/.noir/snips`: screenshots inserted into agent cards.
pub fn noir_snips_dir() -> Result<PathBuf, AppError> {
    Ok(noir_dir()?.join("snips"))
}

/// `~/.noir/usage.jsonl`: noir's record of Claude Code's token usage, which outlives
/// the transcripts it was read from.
pub fn noir_usage_ledger() -> Result<PathBuf, AppError> {
    Ok(noir_dir()?.join("usage.jsonl"))
}

/// `~/.noir/state.json`: what the frontend saves (the cards, the layout, the
/// workspaces panel), so a reset of the WebView's localStorage can't lose it.
pub fn noir_state_file() -> Result<PathBuf, AppError> {
    Ok(noir_dir()?.join("state.json"))
}

/// `~/.noir/prefs.json`: noir's own preferences.
pub fn noir_prefs_file() -> Result<PathBuf, AppError> {
    Ok(noir_dir()?.join("prefs.json"))
}

/// `~/.claude`, which must already exist, canonicalized.
pub fn existing_claude_dir() -> Result<PathBuf, AppError> {
    let dir = claude_dir()?;
    dir.canonicalize()
        .map_err(|e| AppError::NotFound(format!("Could not find {}: {e}", dir.display())))
}
