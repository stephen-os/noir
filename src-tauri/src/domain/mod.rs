//! Plain domain logic, independent of Tauri (docs/architecture.md §5.2).

pub mod activity;
pub mod claude_binary;
pub mod claude_files;
pub mod claude_sessions;
pub mod claude_settings;
pub mod context;
pub mod hooks;
pub mod mcp;
pub mod prefs;
pub mod projects;
pub mod proxy;
pub mod saved_agents;
pub mod slash_commands;
pub mod status;
pub mod storage;
pub mod transcripts;
pub mod trim;
pub mod ui_state;
pub mod usage;
