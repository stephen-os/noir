<div align="center">
  <img src="src/assets/noir-logo.png" alt="noir" width="96" height="96">

  <h1>noir</h1>

  <p><strong>A Windows dashboard for running and watching many Claude Code agents at once.</strong></p>
</div>

---

noir gives Claude Code a control room. Instead of juggling terminal windows, you get a
grid of agent cards — each one a real `claude` session in its own PTY — alongside your
workspaces, your conversation history, and the files under `~/.claude`. When an agent
needs your input or finishes a turn, noir tells you.

It's a fork of [opcode](https://github.com/getAsterisk/opcode) with all analytics and
telemetry removed — nothing leaves your machine except Claude Code's own traffic.

## Features

- **Agent grid** — run multiple `claude` sessions side by side, each in a real terminal.
  Rename, maximize, and focus cards; snip a screenshot straight into an agent's prompt, or drop
  files on a card to paste their paths (a dropped image becomes an attachment in claude).
  Pick the terminals' font, size, line spacing and weight in Preferences, and zoom one card
  with Ctrl+mouse wheel (Ctrl+0 puts it back).
- **Needs-you detection** — cards light up amber the moment an agent is waiting on you,
  driven by Claude Code hooks. Optional desktop notifications when an agent needs input
  or finishes, plus a tray indicator.
- **Workspaces rail** — pin the projects you're working on and filter to just those.
  Double-click a workspace to open a terminal there; double-click a past conversation to
  resume it in a fresh card. Drag its edge to resize it, or all the way left to tuck it away.
- **Threads** — browse the session history in `~/.claude/projects`, read the full
  transcript, and reopen any session with *Resume in a card* (`claude --resume`).
- **Context and trimming** — *Context* shows what a conversation sends the model each turn:
  every turn and tool result with its size. Leave out turns, start from a later one, or empty
  big tool results (old screenshots, long outputs), see what it saves against the cache it
  rewrites, and save a trimmed copy beside the original. A card switches to the copy in one
  click (✂ in its title bar opens its context).
- **Resume on restart** — cards remember their session and reopen where they left off. A card's
  earlier conversations (before a `/clear`, say) are under the clock in its title bar.
- **`~/.claude` editor** — a file tree plus a code editor for your `CLAUDE.md`, skills,
  harnesses, and settings, without leaving the app.
- **Floating widget** — a small always-on-top window showing which agents are active or
  blocked, for when noir is in the background.
- **Runs in the background** — closing hides to the tray so agents keep working; left-click
  the tray icon to bring it back.
- **Also inherited from opcode** — saved agents, a usage/cost dashboard, an MCP server
  manager, and a slash-command manager, all wired into the shell.

noir is Windows-first: a native-style custom titlebar, a PowerShell-backed terminal, and
an NSIS installer. The hook helper that powers needs-you detection is Windows-only.

## Requirements

- Windows 10 or 11
- [Claude Code](https://claude.ai/code) installed, with `claude` on your `PATH`
- [Rust](https://rustup.rs/) (latest stable — the Tauri 2.13 crates need rustc 1.92+)
- [Node.js](https://nodejs.org/) 18+ (npm)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and
  [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) (WebView2 ships with Windows 11)

## Install

Grab the installer from the repo's Releases, or build it yourself (below). It produces:

```
src-tauri/target/release/bundle/nsis/Noir_<version>_x64-setup.exe
```

Run it and follow the prompts. The build is unsigned, so Windows SmartScreen will warn on
first launch — choose **More info → Run anyway**.

## Updates

noir updates itself from its GitHub releases. On launch it checks for a newer version and, if
one is available, says so with a Windows notification ("1.0.1 → 1.1.0"). It installs only when you
click **Install and restart**, so it won't interrupt running agents without your say. After the
update, noir shows that release's notes once. You can also check from Preferences › Updates.
Nothing to configure.

## Build from source

```bash
npm install
npm run build        # type-check + compile the frontend into dist/
npm run tauri build  # produces the NSIS installer (path above)
```

To run it without installing:

```bash
npm run build
npm run tauri dev    # launches noir; loads the built frontend from dist/
```

There's no frontend hot-reload — re-run `npm run build` after changing the UI. The Rust
side rebuilds on `tauri dev`. Debug and release builds use separate target directories, so
you can keep a release build running while you iterate on a debug one.

## Live detection (needs-you / finished)

The amber "needs you" state and the notifications rely on Claude Code hooks. Open the
**Dashboard** and click **Enable live detection** — noir backs up `~/.claude/settings.json`
and merges in `Notification`/`Stop`/`SubagentStop`/`UserPromptSubmit` hooks that write to
`~/.noir/hook-events.jsonl`. noir tails that file to light cards, map sessions back to their
card, and fire notifications. The same toggle removes the hooks again.

## Tech stack

React 18 + TypeScript + Vite · Tauri 2 (Rust) · Tailwind v4 + shadcn/ui · SQLite (rusqlite) ·
`portable-pty` + xterm.js for terminals · CodeMirror 6 for the editor.

## Privacy

noir is the telemetry-stripped fork of opcode: no analytics, no usage reporting, no network
calls of its own. The only outbound traffic is Claude Code itself talking to Anthropic. All
state lives on your machine under `~/.claude` and `~/.noir`.

## License & attribution

noir is a fork of [opcode](https://github.com/getAsterisk/opcode) by Asterisk and is
licensed under **AGPL-3.0** — see [LICENSE](LICENSE). The upstream copyright and license are
retained as required.

This project is not affiliated with, endorsed by, or sponsored by Anthropic. Claude is a
trademark of Anthropic, PBC.
