//! Starting and stopping child processes. noir is Windows-only, so this is too.

use std::collections::HashMap;
use std::os::windows::process::CommandExt;

/// Every running process's parent, by process id: a snapshot of the process tree.
pub fn parents() -> HashMap<u32, u32> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    let mut parents = HashMap::new();
    // SAFETY: the snapshot handle is checked and closed here, and the entry is
    // zeroed with `dwSize` set, as the API requires.
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return parents;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut more = Process32FirstW(snapshot, &mut entry) != 0;
        while more {
            parents.insert(entry.th32ProcessID, entry.th32ParentProcessID);
            more = Process32NextW(snapshot, &mut entry) != 0;
        }
        CloseHandle(snapshot);
    }
    parents
}

/// Keeps a console window from flashing up for each child process.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// An async command for `program`. It inherits noir's whole environment (so
/// `claude`, Node and the proxy variables resolve) and opens no console window.
pub fn command(program: &str) -> tokio::process::Command {
    let mut cmd = tokio::process::Command::new(program);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}

/// Force-kills a process and everything it started (`taskkill /F /T`), e.g. the
/// node process behind a `claude.cmd` shim. Returns whether taskkill succeeded.
pub fn kill_tree(pid: u32) -> std::io::Result<bool> {
    let output = std::process::Command::new("taskkill")
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .output()?;
    Ok(output.status.success())
}

/// The blocking counterpart of [`command`], for quick probes like `where` or `--version`.
pub fn std_command(program: &str) -> std::process::Command {
    let mut cmd = std::process::Command::new(program);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd
}
