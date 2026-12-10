# noir — project notes for Claude

noir is a **Windows-only Tauri 2 desktop app** for running and watching many Claude Code
agents at once. Each agent card is a real `claude` session in its own PTY. It's a
telemetry-stripped fork of [opcode](https://github.com/getAsterisk/opcode) (AGPL-3.0), so a
lot of inherited opcode code is still in the tree. See `README.md` for the feature tour and
`BACKLOG.md` for planned and finished work.

## Dev environment: work inside the VM

noir reads **and writes** the live `~/.claude`. It merges hooks into `settings.json`,
writes `~/.noir/*`, and tails `~/.claude/projects/*.jsonl`. Paths come from
`dirs::home_dir()` (Known Folder API), so setting `HOME`/`USERPROFILE` can't redirect them.
Development and testing therefore happen in an isolated **Windows 11 VMware VM** (VM user
`NoirDev`). Full setup is in `docs/dev-vm.md`.

- `scripts/vm-provision.ps1`: installs the toolchain (Git, Node LTS, Rust MSVC + C++ Build Tools, WebView2, `claude`).
- `scripts/seed-claude-fixture.ps1`: seeds a throwaway `~/.claude` + `~/.noir` from `fixtures/claude/`, plus a demo project at `~/dev/demo-app` with session history and token usage. It doesn't overwrite existing files unless you pass `-Force`, and it refuses to run outside VMware.
- Use VMware snapshots (e.g. `baseline-clean`) to keep dev and test state separate.

**Two `.claude` folders, two jobs:**
- `noir/.claude/` (gitignored) holds Claude's own dev setup: global rules (`CLAUDE.md`), `settings.json`, agents and skills. It's a trimmed snapshot of `github.com/stephen-os/claude` with no `.git` link. To refresh it, re-copy from a fresh clone; never push from it.
- `~/.claude` in the VM is the **test subject** that noir manages. Mod it freely to exercise noir's features. Don't keep real dev config there: noir, the seed script (`-Force`) and snapshot reverts can all overwrite it.

## Commands

```powershell
npm install
npm run build        # tsc + vite build into dist/ — REQUIRED before tauri dev
npm run tauri dev    # runs the app; loads the *built* dist/ (no devUrl, no HMR)
npm run tauri build  # NSIS installer -> src-tauri/target/release/bundle/nsis/
npm run check        # tsc + eslint + vitest + cargo check + cargo test: run before committing
npm test             # Vitest unit tests (*.test.ts next to the code)
npm run lint         # ESLint; encodes the architecture rules (see eslint.config.js)
npm run format       # Prettier (frontend); `cargo fmt` in src-tauri for Rust
cd src-tauri; cargo test   # Rust unit tests only
```

- After changing UI code, re-run `npm run build`. The Rust side rebuilds on `tauri dev`.
- The frontend is being re-architected (BACKLOG #12, `docs/architecture.md`). New code goes in
  `src/app`, `src/views`, `src/features`, `src/shared` or `src/platform`, where lint rules are errors;
  the legacy folders only warn until they're migrated.
- Manual checks in the VM: `docs/smoke-checklist.md`.
- Version bump: `scripts/bump-version.sh <version>` (bash). Version lives in `package.json`, `src-tauri/tauri.conf.json`, and `Cargo.toml`.

## Architecture map

**Frontend** (`src/`, React 18 + TS + Vite, Tailwind v4 + shadcn/ui, zustand)
- `main.tsx`: entry. It renders `FloatingWidget` when the window label is `"floating"`, otherwise the shell.
- `components/NoirShell.tsx`: the app shell. The top icon-nav (`NoirTitlebar`) picks a destination, and some destinations show a contextual left panel (`WorkspaceSidebar` or `FileTreePanel`). Non-default destinations are `React.lazy` loaded. `AgentGrid` stays mounted so agents keep running while you navigate.
- `components/AgentGrid.tsx` + `TerminalPane.tsx`: the tiling agent terminals (react-mosaic + xterm.js).
- `lib/api.ts`: typed wrappers around Tauri `invoke` calls. `lib/noirPrefs.ts` syncs prefs to the backend. `lib/logError.ts` reports `invoke` failures instead of swallowing them.
- UI state persists in **localStorage under `noir:*` keys** (`noir:agents`, `noir:mosaic`, `noir:workspace`, `noir:extraWorkspaces`, `noir:pinnedWorkspaces`, `noir:prefs`, …).
- Components talk through **window `CustomEvent`s**: `noir:open-agent` `{cwd, initCommand?, name?}`, `noir:focus-agent`, `noir:projects-changed`.

**Backend** (`src-tauri/src/`, Rust). `main.rs` registers every command and builds the tray.
- `commands/terminal.rs`: PTYs via `portable-pty`. Output goes out as base64 on the `terminal:data` event, input comes back through `terminal_write`. Each card's PTY gets a `NOIR_AGENT_ID` env var.
- `commands/hooks.rs`: opt-in install of Notification/Stop/SubagentStop/UserPromptSubmit hooks into `~/.claude/settings.json`. The hooks append to `~/.noir/hook-events.jsonl`. Merge and remove only touch noir's own entries.
- `commands/status.rs`: tails the hook events plus `~/.claude/projects`, maps events back to cards via `noir_agent_id`, and drives needs-you highlights, the dashboard, notifications, and the tray badge. It also emits `agent:session` so cards can relaunch with `claude --resume <id>`.
- `commands/screenshot.rs`: Windows snip → PNG in `~/.noir/snips/`, path inserted into the focused terminal.
- `commands/floating.rs`: the always-on-top floating widget window.
- Inherited from opcode: `agents.rs` (saved agents, SQLite `agents.db`), `claude.rs`, `mcp.rs`, `usage.rs`, `slash_commands.rs`, `storage.rs`, `proxy.rs`.

**Where state lives:** `~/.claude` (Claude's config and history), `~/.noir` (hook events, hook helper, snips), and `%APPDATA%\com.noir.app\agents.db`.

## Conventions

- **Conventional Commits** with a scope that matches the area: `feat(code): …`, `feat(workspaces): …`, `fix(mcp): …`, `docs(backlog): …`, `chore: …`.
- **`BACKLOG.md` is the running plan.** Log new ideas there as numbered items. When something ships, mark it ✅ and cite the commit hash. Mark deliberate non-goals ✗ won't-do and give the reason.
- **Settled won't-dos** (don't propose them again): checkpoints/timeline (Claude Code has native `/rewind`), code-signing, and non-Windows support. Windows-only pieces like the PowerShell shell and the hook helper are intentional.
- Theme: noir's own components use semantic tokens (`bg-background`, `bg-card`), never hardcoded hex, so the dark, gray, and light themes all work.
- Privacy is a feature: no analytics, telemetry, or network calls of noir's own.
- This `CLAUDE.md` is **tracked on purpose**. It's an approved exception to the global never-track rule, and `.gitignore` un-ignores it, so don't flag it. `.claude/` stays ignored. `fixtures/claude/CLAUDE.md` is seed data, not instructions for this repo.
