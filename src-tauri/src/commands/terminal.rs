//! PTY-backed integrated terminals.
//!
//! Each terminal is a real pseudo-terminal (via `portable-pty`) running a shell
//! (or any program, e.g. `claude`). Its output goes only to the card that opened it,
//! over the Channel passed to `terminal_create`. The frontend writes keystrokes back
//! via `terminal_write`. Everything is local to this machine.

use crate::domain::claude_sessions;
use crate::error::AppError;
use crate::infra::paths;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use portable_pty::{native_pty_system, CommandBuilder, MasterPty, PtySize};
use tauri::ipc::Channel;
use tauri::State;

/// A single running PTY-backed terminal session.
struct TerminalSession {
    /// Tells this session apart from a later one that reuses its id.
    generation: u64,
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    /// Kills the child; the child itself belongs to the thread waiting for it to exit.
    killer: Box<dyn portable_pty::ChildKiller + Send + Sync>,
    /// The shell's process id: a claude running under it is this card's.
    shell_pid: Option<u32>,
}

/// Registry of active terminal sessions, keyed by a frontend-provided id.
#[derive(Default)]
pub struct TerminalRegistry {
    sessions: Arc<Mutex<HashMap<String, TerminalSession>>>,
}

impl TerminalRegistry {
    /// Each terminal's shell process id, by terminal (card) id.
    pub fn shell_pids(&self) -> HashMap<String, u32> {
        let Ok(sessions) = self.sessions.lock() else {
            return HashMap::new();
        };
        sessions
            .iter()
            .filter_map(|(id, s)| Some((id.clone(), s.shell_pid?)))
            .collect()
    }
}

/// What a terminal sends to its card.
#[derive(Clone, serde::Serialize, specta::Type)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum TerminalEvent {
    /// Raw PTY bytes, base64-encoded so a multi-byte sequence split across two
    /// reads is never corrupted.
    Data { data: String },
    /// The process exited.
    Exit,
}

/// What a terminal runs, where, and at what size. Without `command` it's PowerShell.
#[derive(Debug, serde::Deserialize, specta::Type)]
pub struct TerminalSpec {
    pub cwd: Option<String>,
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
    /// An agent card's session: the shell starts claude in it once it's up (#31).
    pub claude_session: Option<String>,
    /// Set as `NOIR_AGENT_ID`, so the status hooks can tell which card an event is from.
    pub noir_agent_id: Option<String>,
    pub cols: Option<u16>,
    pub rows: Option<u16>,
}

/// Spawn a new PTY terminal. If `command` is None, PowerShell is used. With a
/// `claude_session`, returns whether claude resumes that conversation: `false`
/// when it isn't on disk, so a new one starts under the same id.
#[tauri::command]
pub fn terminal_create(
    registry: State<'_, TerminalRegistry>,
    id: String,
    spec: TerminalSpec,
    on_event: Channel<TerminalEvent>,
) -> Result<Option<bool>, AppError> {
    let TerminalSpec {
        cwd,
        command,
        args,
        claude_session,
        noir_agent_id,
        cols,
        rows,
    } = spec;
    // Typed into the shell below, so it must be a session id and nothing else.
    let (init_command, resumed) = match claude_session {
        Some(session) if claude_sessions::is_session_id(&session) => {
            let exists = paths::claude_projects_dir()
                .is_ok_and(|p| claude_sessions::transcript_exists(&p, &session));
            (
                Some(claude_sessions::launch_command(&session, exists)),
                Some(exists),
            )
        }
        Some(session) => {
            return Err(AppError::Invalid(format!(
                "Not a Claude session id: {session}"
            )))
        }
        None => (None, None),
    };
    let pty_system = native_pty_system();
    let size = PtySize {
        rows: rows.unwrap_or(24),
        cols: cols.unwrap_or(80),
        pixel_width: 0,
        pixel_height: 0,
    };
    let pair = pty_system.openpty(size).map_err(|e| e.to_string())?;

    // Build the command. A provided command (e.g. `claude`) is often an npm .cmd
    // shim that CreateProcessW cannot execute directly (os error 193), so route it
    // through `cmd.exe /C`. The default shell spawns directly.
    let mut cmd = if let Some(program) = command {
        let mut c = CommandBuilder::new("cmd.exe");
        c.arg("/C");
        c.arg(&program);
        for a in args.iter().flatten() {
            c.arg(a);
        }
        c
    } else {
        let mut c = CommandBuilder::new("powershell.exe");
        // Suppress the logo banner so the card goes straight to claude.
        c.arg("-NoLogo");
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

    let mut child = pair.slave.spawn_command(cmd).map_err(|e| e.to_string())?;
    let killer = child.clone_killer();
    let shell_pid = child.process_id();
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

    static NEXT_GENERATION: AtomicU64 = AtomicU64::new(0);
    let generation = NEXT_GENERATION.fetch_add(1, Ordering::Relaxed);
    let session = TerminalSession {
        generation,
        master: pair.master,
        writer,
        killer,
        shell_pid,
    };
    // Registered before the reader starts, so even an instant exit finds it below.
    let previous = registry
        .sessions
        .lock()
        .map_err(|e| e.to_string())?
        .insert(id.clone(), session);
    // An id reused before its terminal was closed: don't leave the old process running.
    if let Some(mut old) = previous {
        let _ = old.killer.kill();
    }

    // Exit thread: ConPTY's output only ends when the pseudo console closes, not
    // when the child exits, so once it has exited, drop the session (its master
    // and writer). The reader below then sees EOF and tells the card.
    let sessions = registry.sessions.clone();
    let exited_id = id.clone();
    std::thread::spawn(move || {
        let _ = child.wait();
        let ended = sessions.lock().ok().and_then(|mut map| {
            let ours = map
                .get(&exited_id)
                .is_some_and(|s| s.generation == generation);
            ours.then(|| map.remove(&exited_id)).flatten()
        });
        // Dropped outside the lock: closing the pseudo console can take a moment.
        drop(ended);
    });

    // Reader thread: stream PTY output to the card until EOF, then drop the
    // session from the registry (unless a newer terminal has taken its id).
    let sessions = registry.sessions.clone();
    std::thread::spawn(move || {
        let mut buf = [0u8; 4096];
        loop {
            match reader.read(&mut buf) {
                Ok(0) => break, // EOF
                Ok(n) => {
                    let data = STANDARD.encode(&buf[..n]);
                    let _ = on_event.send(TerminalEvent::Data { data });
                }
                Err(_) => break,
            }
        }
        let _ = on_event.send(TerminalEvent::Exit);
        if let Ok(mut map) = sessions.lock() {
            if map.get(&id).is_some_and(|s| s.generation == generation) {
                map.remove(&id);
            }
        }
    });
    Ok(resumed)
}

/// Write user input (keystrokes) to a terminal.
#[tauri::command]
pub fn terminal_write(
    registry: State<'_, TerminalRegistry>,
    id: String,
    data: String,
) -> Result<(), AppError> {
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
) -> Result<(), AppError> {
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
pub fn terminal_close(registry: State<'_, TerminalRegistry>, id: String) -> Result<(), AppError> {
    let mut sessions = registry.sessions.lock().map_err(|e| e.to_string())?;
    if let Some(mut session) = sessions.remove(&id) {
        let _ = session.killer.kill();
    }
    Ok(())
}
