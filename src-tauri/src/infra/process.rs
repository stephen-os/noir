//! Starting and stopping child processes. noir is Windows-only, so this is too.

use std::os::windows::process::CommandExt;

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
