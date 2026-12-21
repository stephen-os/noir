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
npm run check        # tsc + eslint + knip + vitest + cargo clippy (warnings fail) + cargo test: run before committing
npm test             # Vitest unit tests (*.test.ts next to the code)
npm run lint         # ESLint; encodes the architecture rules (see eslint.config.js)
npm run knip         # unused files, exports and dependencies: delete them
npm run format       # Prettier (frontend); `cargo fmt` in src-tauri for Rust
cd src-tauri; cargo test   # Rust unit tests only
```

- After changing UI code, re-run `npm run build`. The Rust side rebuilds on `tauri dev`.
- Code goes in `src/app`, `src/views`, `src/features`, `src/shared` or `src/platform`; ESLint enforces the
  architecture rules as errors (`docs/architecture.md`). Code nothing uses is deleted, not parked.
- Manual checks in the VM: `docs/smoke-checklist.md`.
- Version bump: `scripts/bump-version.sh <version>` (bash). Version lives in `package.json`, `src-tauri/tauri.conf.json`, and `Cargo.toml`.

## Architecture map

The layout comes from the architecture rewrite (BACKLOG #12, `docs/architecture.md`): every view is a short
composition of features, and nothing of opcode's old `components/` / `lib/api.ts` layer is left.

**Frontend** (`src/`, React 18 + TS + Vite, Tailwind v4 + shadcn/ui, zustand, TanStack Query)
- `app/main.tsx`: entry. The `"floating"` window gets `FloatingApp` (the status widget), the main window gets `App`
  (the shell plus the startup intro).
- `app/navigation.ts`: the `VIEWS` registry, the one list of top-nav views (label, icon, nav group, left panel,
  keep-alive). The nav (`app/shell/NavBar`) and `app/shell/ViewHost` both render from it. `ViewHost` gives every view
  and panel its own error boundary.
- `views/<view>/`: one short file per view that wires stores and actions into its components. Code is keep-alive, so
  `AgentGrid` stays mounted and agents keep running while you navigate.
- `features/<domain>/`: a domain's state, queries and logic. Import a feature only through its `index.ts`; features
  don't import each other, the views wire them together.
- `shared/`: `ui/` (shadcn primitives), `components/` (app patterns: `ViewLayout`, `StatusDot`, `ErrorState`, …),
  `transcript/` (the one renderer for Claude transcripts, one file per tool widget), `navigation.ts`
  (`useNav`, `go(view)`), `theme/`, `lib/`, `hooks/`.
- `platform/`: the only code that touches Tauri. `ipc` (the generated `bindings.ts`, rewritten by `cargo test`),
  `events` (`subscribe`), `storage` (zod-checked saved values, kept in `~/.noir/state.json`), `window`.
- `features/agents/`: the Code view's cards. `agents.store` holds the cards, layout, fullscreen and each card's
  activity (persisted under `noir:agents` / `noir:mosaic`); `components/AgentGrid` tiles them with react-mosaic
  (dragged with react-dnd's mouse backend: the window's native file drops, which paste a dropped file's path into
  the card under it, turn off the browser's drag and drop on Windows);
  `TerminalLayer` keeps each xterm.js terminal mounted once and moves it between tile and fullscreen, so PTYs
  survive retiling.
- UI state persists under **`noir:*` keys** (`noir:agents`, `noir:mosaic`, `noir:workspace`, …) through
  `platform/storage`, in **`~/.noir/state.json`** (`domain/ui_state`, written atomically). localStorage keeps a
  working copy that `main.tsx` puts back from the file before the app loads, since WebView2 can wipe it (#33).
  noir's preferences live in `~/.noir/prefs.json`, owned by the backend.
- Cross-view actions: `go(view)`, and `openAgent` / `focusAgent` from `features/agents`. No window events remain;
  backend changes reach views through query invalidation and the typed backend events.

**Backend** (`src-tauri/src/`, Rust). `lib.rs` builds the app and holds the one list of commands and events, which
also generates the TS bindings.
- `app/`: setup, tray, window behaviour (minimize/close to tray, the floating widget window).
- `error.rs` (`AppError`), `events.rs` (every broadcast event and its payload), `infra/` (paths, the only
  `settings.json` writer, the database, processes), `domain/` (plain logic with tests), `commands/` (thin adapters).
- `commands/terminal.rs`: PTYs via `portable-pty`. Output goes to each card over its own Channel; input comes back
  through `terminal_write`. Each card's PTY gets a `NOIR_AGENT_ID` env var. An agent card starts claude in the
  session noir picked for it: `claude --resume <id>` if that conversation exists, else `claude --session-id <id>`.
- `domain/hooks/`: the hooks editor, and the opt-in install of noir's status hooks into `~/.claude/settings.json`
  (only noir's own entries are touched). The hooks append to `~/.noir/hook-events.jsonl`.
- `commands/status.rs`: tails the hook events plus `~/.claude/projects`, maps events back to cards via
  `noir_agent_id`, and keeps each card's activity (working, needs you, your turn; `domain/activity`) for the card
  highlights, the dashboard, notifications, and the tray badge. It emits `agent:session` when a card's claude
  is in another session than the card has (a `/clear`, or claude typed in a Terminal card), from the hooks or,
  without them, from `~/.claude/sessions/<pid>.json` plus the process tree: a card's claude is the one under its
  shell (`domain/claude_sessions`, `app/status_watch`), so cards resume without the hooks (#31). On quit, a last
  check writes any new session straight into `~/.noir/state.json`. Cards keep their earlier sessions (a history
  menu in the title bar).
- `domain/context`, `domain/trim`: what a conversation sends the model, turn by turn (the chain Claude Code resumes,
  sized from the replies' usage), and trimmed copies of it written beside it as new sessions (#32): new uuids, one
  straight chain, thinking dropped from the first changed turn on (the API refuses it after an edit), and the
  context Claude Code attaches (CLAUDE.md, skills, tools) kept from left-out turns. Shown in Threads' Context mode.
- `commands/screenshot.rs`: Windows snip → PNG in `~/.noir/snips/`, path inserted into the focused terminal.
- Inherited from opcode, reworked: saved agents (`domain/saved_agents`, SQLite `agents.db`; a run's output streams
  over a Channel), MCP (`domain/mcp`: reads Claude Code's config, changes it through `claude mcp`), usage
  (`domain/usage`, with a price table; it reports from noir's own ledger, `~/.noir/usage.jsonl`, topped up from
  the transcripts, so deleted ones still count), slash commands (`domain/slash_commands`), storage.

**Where state lives:** `~/.claude` (Claude's config and history), `~/.noir` (`prefs.json`, `state.json`, hook events,
hook helper, snips, `usage.jsonl`), and `%APPDATA%\com.noir.app\agents.db`.

## Conventions

- **Conventional Commits** with a scope that matches the area: `feat(code): …`, `feat(workspaces): …`, `fix(mcp): …`, `docs(backlog): …`, `chore: …`.
- **`BACKLOG.md` is the running plan.** Log new ideas there as numbered items. When something ships, mark it ✅ and cite the commit hash. Mark deliberate non-goals ✗ won't-do and give the reason.
- **Settled won't-dos** (don't propose them again): checkpoints/timeline (Claude Code has native `/rewind`), code-signing, and non-Windows support. Windows-only pieces like the PowerShell shell and the hook helper are intentional.
- Theme: noir's own components use semantic tokens (`bg-background`, `bg-card`), never hardcoded hex, so the dark, gray, and light themes all work.
- Privacy is a feature: no analytics, telemetry, or network calls of noir's own.
- This `CLAUDE.md` is **tracked on purpose**. It's an approved exception to the global never-track rule, and `.gitignore` un-ignores it, so don't flag it. `.claude/` stays ignored. `fixtures/claude/CLAUDE.md` is seed data, not instructions for this repo.
