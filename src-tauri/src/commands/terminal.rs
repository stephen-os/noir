//! PTY-backed integrated terminals.
//!
//! Each terminal is a real pseudo-terminal (via `portable-pty`) running a shell
//! (or any program, e.g. `claude`). Output is streamed to the frontend over the
//! `terminal:data` Tauri event (base64-encoded so multi-byte sequences are never
//! corrupted at read boundaries). The frontend writes keystrokes back via
//! `terminal_write`. Everything is local to this machine.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use tauri::{AppHandle, Emitter, State};

/// A single running PTY-backed terminal session.
struct TerminalSession {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    child: Box<dyn portable_pty::Child + Send + Sync>,
}

/// Registry of active terminal sessions, keyed by a frontend-provided id.
#[derive(Default)]
pub struct TerminalRegistry {
    sessions: Arc<Mutex<HashMap<String, TerminalSession>>>,
}

#[derive(Clone, serde::Serialize)]
struct TerminalOutput {
    id: String,
    /// base64-encoded raw PTY bytes
    data: String,
}

#[derive(Clone, serde::Serialize)]
struct TerminalExit {
    id: String,
}

/// Platform default interactive shell.
fn default_shell() -> String {
    if cfg!(windows) {
        "powershell.exe".to_string()
    } else {
        std::env::var("SHELL").unwrap_or_else(|_| "/bin/bash".to_string())
    }
}

/// Spawn a new PTY terminal. If `command` is None, the platform default shell is used.
#[tauri::command]
pub fn terminal_create(
    app: AppHandle,
    registry: State<'_, TerminalRegistry>,
    id: String,
    cwd: Option<String>,
    command: Option<String>,
    args: Option<Vec<String>>,
    init_command: Option<String>,
    noir_agent_id: Option<String>,
    cols: Option<u16>,
    rows: Option<u16>,
) -> Result<(), String> {
    let pty_system = native_pty_system();
    let size = PtySize {
        rows: rows.unwrap_or(24),
        cols: cols.unwrap_or(80),
        pixel_width: 0,
        pixel_height: 0,
    };
    let pair = pty_system.openpty(size).map_err(|e| e.to_string())?;

    // Build the command. On Windows a provided command (e.g. `claude`) is often an
    // npm/.cmd shim that CreateProcessW cannot execute directly (os error 193), so
    // route provided commands through `cmd.exe /C`. A bare shell spawns directly.
    let mut cmd = if let Some(program) = command {
        if cfg!(windows) {
            let mut c = CommandBuilder::new("cmd.exe");
            c.arg("/C");
            c.arg(&program);
            if let Some(args) = &args {
                for a in args {
                    c.arg(a);
                }
            }
            c
        } else {
            let mut c = CommandBuilder::new(&program);
            if let Some(args) = &args {
                for a in args {
                    c.arg(a);
                }
            }
            c
        }
    } else {
        let shell = default_shell();
        let mut c = CommandBuilder::new(&shell);
        // Suppress the PowerShell logo banner so the card goes straight to claude.
        if cfg!(windows) && shell.to_lowercase().contains("powershell") {
            c.arg("-NoLogo");
        }
        c
    };
    if let Some(cwd) = cwd {
        cmd.cwd(cwd);
    }
    // Inherit the parent environment so PATH (and thus `claude`) resolves.
    for (key, value) in std::env::vars() {
        cmd.env(key, value);
    }
    // Tag this PTY so Claude Code hooks can map events back to this agent card.
    if let Some(aid) = &noir_agent_id {
        cmd.env("NOIR_AGENT_ID", aid);
    }

    let child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    // The slave handle is no longer needed once the child owns it; dropping it
    // ensures the reader observes EOF when the child exits.
    drop(pair.slave);

    let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
    let mut writer = pair.master.take_writer().map_err(|e| e.to_string())?;

    // If an init command was provided, type it into the shell so e.g. a shell
    // auto-starts `claude` — and exiting claude drops back to a shell prompt.
    if let Some(init) = init_command {
        let _ = writer.write_all(format!("{}\r", init).as_bytes());
        let _ = writer.flush();
    }

    // Reader thread: stream PTY output to the frontend until EOF.
    let app_handle = app.clone();
    let reader_id = id.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break, // EOF
                Ok(n) => {
                    let data = STANDARD.encode(&buf[..n]);
                    let _ = app_handle.emit(
                        "terminal:data",
                        TerminalOutput {
                            id: reader_id.clone(),
                            data,
                        },
                    );
                }
                Err(_) => break,
            }
        }
        let _ = app_handle.emit("terminal:exit", TerminalExit { id: reader_id });
    });

    let session = TerminalSession {
        master: pair.master,
        writer,
        child,
    };
    registry
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .insert(id, session);
    Ok(())
}

/// Write user input (keystrokes) to a terminal.
#[tauri::command]
pub fn terminal_write(
    registry: State<'_, TerminalRegistry>,
    id: String,
    data: String,
) -> Result<(), String> {
    let mut sessions = registry.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(session) = sessions.get_mut(&id) {
        session
            .writer
            .write_all(data.as_bytes())
            .map_err(|e| e.to_string())?;
        session.writer.flush().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Resize a terminal's PTY to match the frontend viewport.
#[tauri::command]
pub fn terminal_resize(
    registry: State<'_, TerminalRegistry>,
    id: String,
    rows: u16,
    cols: u16,
) -> Result<(), String> {
    let sessions = registry.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(session) = sessions.get(&id) {
        session
            .master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Kill a terminal and remove it from the registry.
#[tauri::command]
pub fn terminal_close(registry: State<'_, TerminalRegistry>, id: String) -> Result<(), String> {
    let mut sessions = registry.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(mut session) = sessions.remove(&id) {
        let _ = session.child.kill();
    }
    Ok(())
}

/// List the ids of all currently-open terminals.
#[tauri::command]
pub fn terminal_list(registry: State<'_, TerminalRegistry>) -> Result<Vec<String>, String> {
    let sessions = registry.sessions.lock().map_err(|e| e.to_string())?;
    Ok(sessions.keys().cloned().collect())
}
