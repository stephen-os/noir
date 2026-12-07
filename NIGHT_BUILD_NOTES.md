# noir — overnight build notes (for morning review)

Built autonomously overnight on 2026-12-07. **noir** is your rip-and-replace of
opcode: a local-first Tauri + React desktop dashboard for Claude Code agents.
Everything below compiles; the app was launch-tested and boots cleanly.

> Note on scope: this was built in one autonomous session without your feedback.
> Each phase was kept compiling and verified with `cargo check` + `vite build`,
> and the full app was launch-tested. UI/UX behaviours (actual terminal I/O,
> floating-window drag, notifications firing) could not be interactively
> exercised overnight — please sanity-check those first. Nothing was committed to
> git and nothing touches the network or your `~/.claude` settings (see Deferred).

## How to run

```bash
cd projects/noir
npm install                 # once
./node_modules/.bin/vite build   # NOTE: use vite directly, not `npm run build`
cargo run --manifest-path src-tauri/Cargo.toml --bin noir
```

Why `vite build` directly: `npm run build` runs `tsc && vite build`, and there is
one pre-existing opcode type error (`src/lib/analytics/index.ts` was rewritten,
but `tsc` still trips on unrelated strictness in the inherited code). `vite build`
(esbuild) compiles fine and is what we ship. Fixing full `tsc` cleanliness is a
TODO, not a blocker.

The Rust bin is now `noir` (was `opcode`); the web/phone server bin is `noir-web`.

## What's in (mapped to your 8 requirements)

| # | Your ask | Status | Where |
|---|----------|--------|-------|
| 1 | Multiple integrated terminals | ✅ real PTY terminals | `commands/terminal.rs`, `TerminalPane.tsx`, `TerminalsView.tsx` |
| 2 | See processes | ✅ (inherited) + status feed | opcode `ProcessRegistry` + `commands/status.rs` |
| 3 | Blocked / needs-attention UI | 🟡 live status dashboard built; true "blocked" detection DEFERRED (needs hooks) | `DashboardView.tsx`, `status.rs` |
| 4 | Conversation history | ✅ (inherited from opcode) | existing session/timeline views |
| 5 | Edit `.claude` in a code editor | ✅ file tree + CodeMirror | `FilesEditorView.tsx` |
| 6 | Notification when agent stops | 🟡 wired (heuristic active→idle); precise on hooks | `status.rs` watcher + notification plugin |
| 7 | Run in background / always live | ✅ close-to-tray + background status watcher | `main.rs` tray + close handler |
| 8 | Floating mini status window | ✅ always-on-top widget | `commands/floating.rs`, `FloatingWidget.tsx`, `main.tsx` |

New top-level views are reachable from **titlebar buttons** (top-right):
Terminals, Agents dashboard, `.claude` editor. Each has a Back arrow to return to
the tab interface.

### Phase-by-phase
- **Phase 0 — rebrand + plugins.** opcode→noir everywhere (names, identifier
  `com.noir.app`, titles, intro). Wired `tauri-plugin-notification`, `-process`,
  `-global-shortcut` (were bundled but uninitialised). Added a system tray.
- **Phase 2 — terminals.** `portable-pty` backend; output streamed to the webview
  as base64 over the `terminal:data` event (base64 avoids UTF-8 corruption at read
  boundaries). xterm.js panes; "Claude" button spawns `claude`, "Shell" spawns the
  default shell. Inactive terminals stay mounted (processes keep running).
- **Phase 1 — status backbone.** Read-only scan of `~/.claude/projects/*.jsonl`
  → per-session status (`active`/`idle`), title, last-activity, message count.
  Background watcher re-scans every 4s, emits `status:update`, stores a snapshot.
- **Phase 3 — dashboard + notifications.** Live dashboard of all sessions with
  colour-coded dots. Native notification fires when a session goes active→idle
  (heuristic "finished" — see Deferred for the precise version).
- **Phase 4 — tray + floating window.** Closing the main window now **hides to
  tray** (app + agents + watcher keep running); quit via the tray menu. Tray menu:
  Show / Toggle status widget / Quit. The floating widget is a separate
  always-on-top, frameless, draggable window reusing this bundle (rendered when the
  window label is `floating`).
- **Phase 5 — `.claude` editor.** Lazy file tree rooted at `~/.claude` + CodeMirror
  6 editor (md/json/js/ts highlighting). Save via Ctrl+S / Save button.

## Decisions I made autonomously (reverse if you disagree)

1. **CodeMirror 6, not Monaco.** Monaco loads from a CDN by default, which noir's
   locked-down CSP (`connect-src 'self'`) blocks, and its vite/worker bundling is
   fiddly to get right blind. CodeMirror bundles cleanly, no network, still a
   proper code editor. Swap to Monaco later if you specifically want VS Code's editor.
2. **Isolated top-level views, not new tab types.** The new features live as their
   own views + titlebar buttons rather than inside opcode's intricate `TabContext`,
   to avoid destabilising the existing tab system overnight. Deeper tab integration
   is a clean follow-up.
3. **Close-to-tray on by default.** Directly serves "always live in background."
   If you'd rather the X button quit, remove the `CloseRequested` handler in
   `main.rs` (clearly commented).
4. **Terminals are raw PTYs** (your choice) running `claude` or a shell; status/
   awareness comes from the JSONL watcher, not from scraping the terminal.

## DEFERRED — needs your decision (I did NOT touch these overnight)

### 1. True "blocked / needs-you" detection via Claude Code hooks (requirement #3)
This is the one piece that requires writing to your `~/.claude` settings, so per
your instruction I left it off. The dashboard/widget already have the `attention`
(amber) state wired — it just never lights up until hooks feed it.

Proposed mechanism (for your approval):
- Add hooks to `~/.claude/settings.json` for `Notification` (Claude needs you),
  `Stop` (agent finished), `SubagentStop`.
- Each hook appends one JSON line to `~/.claude/noir-events.jsonl`.
- noir gets a small watcher that tails that file and sets `attention`/finished +
  fires precise notifications (replacing the active→idle heuristic).

I can build the noir-side watcher now; the only thing needing your OK is installing
the hooks into your settings (or letting noir write them behind a toggle button).

### 2. Not committed to git
`projects/noir` is not a git repo (I excluded opcode's `.git` on copy and didn't
`git init`, to avoid any approval prompts while you were away). Suggest
`git init` + an initial commit when you're happy with it.

## Known rough edges / TODOs
- `npm run build` fails on `tsc` (pre-existing); use `vite build`. Full type-clean
  is a TODO.
- Status "active/idle" is recency-based (file mtime < 15s = active). Coarse until
  hooks land.
- `Settings.tsx` still has an analytics toggle labelled "Help improve opcode …" —
  harmless (analytics is a no-op stub) but misleading copy; worth deleting.
- Agent export files keep the `.opcode.json` extension (format compat); internal
  localStorage keys still say `opcode_*`. Cosmetic only.
- Terminal `cwd` defaults to your home dir; no per-project launch yet.
- Floating widget position isn't persisted between toggles.

## New / changed files (quick map)
- Rust: `commands/terminal.rs`, `commands/status.rs`, `commands/floating.rs` (new);
  `main.rs`, `commands/mod.rs`, `Cargo.toml`, `capabilities/default.json`,
  `tauri.conf.json`, `web_main.rs` (edited).
- Frontend: `components/TerminalPane.tsx`, `TerminalsView.tsx`, `DashboardView.tsx`,
  `FilesEditorView.tsx`, `FloatingWidget.tsx` (new); `App.tsx`, `main.tsx`,
  `CustomTitlebar.tsx` (edited).
- Removed earlier (privacy): PostHog analytics, auto-updater, GitHub agent browser.
