# noir — backlog

Running list of planned work. Not in priority order within sections.

**Status (2026-12-22): shipped through v1.6.3** (released on GitHub; a release follows each completed item). Everything through #39 is ✅ done or ✗ won't-do, except #38. **Open:** #38 (conversation titles that say what it's about; how is Stephen's call, after a test in a real card). Still deferred: #18.1's leftover (until that code next changes). New ideas go below as they come up.

---

## 1. New logo / brand art — ✅ done
Stephen supplied the noir detective-badge artwork; applied as the brand mark, favicon, and full icon set. Background made transparent (circular mask via `sharp`, regenerated icons with `tauri icon`). (commit `e877ae1`) Original generation tooling notes kept below for reference.

Tooling: **`ink`** (`~/.local/bin/ink`, v0.4.0) → local ComfyUI (`127.0.0.1:8188`, SDXL).
- Start server first: `ink comfy start` (`ink doctor` to verify); generate with `ink image "<prompt>"`.
- Directions to try: `noir` wordmark; minimal `n` monogram; an agent-grid / terminal-cells motif; dark, high-contrast, modern developer-tool feel — near-black with a single accent (violet `#a78bfa` or amber `#f59e0b`, matching the app theme).
- Deliverables once chosen: regenerate `src-tauri/icons/` (.ico + png set), titlebar brand mark, `StartupIntro`, favicon (`main.tsx`), NFO.

## 2. Workspace management — ✅ done
Primary need (per Stephen): he has many projects and wants to **see only what he's working on** — so pin + filter-by-pinned, not hiding.
- ✅ **Pin** workspaces (star icon); pinned float to the top and persist in `noir:pinnedWorkspaces`. Works on both `~/.claude` projects and picked folders.
- ✅ **Filter** toggle (star in the panel header): show only pinned.
- ✅ **Remove (✕)** — picked/extra folders only (un-add a mistaken pick → `onRemoveWorkspace` drops it from `noir:extraWorkspaces`). `~/.claude` projects are **never** hidden or deleted — they're only ever filtered.
- ✅ Hover affordance on each rail row: pin/unpin always; remove ✕ only on picked folders. A filled star marks pinned rows at rest.
- Picked folders that also have `~/.claude` history are deduped to a single expandable project row.
- Note: dropped the earlier "hide `~/.claude` projects from view" idea — Stephen doesn't want to hide anything, just filter by pinned.

## 3. Review findings — suggested improvements
Prioritized; details in chat. Top of list:

### A. Orphaned inherited features
- ✅ Wired into the shell: **Usage/cost dashboard**, **MCP server manager**, **slash-commands manager**, **CLAUDE.md editor** (all via the sidebar footer), and the **saved-agent runner** (CCAgents is now the "Agent" top-nav mode — create / manage / run saved agents via its own inline execution view).
  - ⚠ Correction (2026-12-09): the runner's Execute button can never be enabled, because no project path is ever set (A7 in `docs/architecture.md`). ✅ Fixed in the architecture rewrite: the run view picks a folder, the selected workspace by default (A7, Phase 3 step 10).
- ✗ **Checkpoints / timeline + diff** — WON'T DO (Stephen's call). opcode recorded these via its managed-session streaming (`track_session_messages`); noir's raw-PTY model has no stream to checkpoint. And Claude Code now has native checkpoint/rewind (double-Esc / `/rewind`) that restores conversation *and* file edits, so reimplementing it in noir would be redundant. Dropped.
- ✅/n/a: "back-less views need back/title headers" — obsoleted by the IA redesign. The top icon-nav is always visible and highlights the active destination, so it IS the exit mechanism; the inherited views keep their own headers/back buttons. No change needed.
- ✅ **Theming-consistency pass** — noir's own components (shell, titlebar, agent grid, workspace + file panels, thread view) hardcoded near-black hex that ignored the theme; now mapped to the semantic tokens (`bg-background`/`bg-card`) the inherited views use, so the whole app follows the dark/gray/light theme setting. (commit `fd12f9a`) The inherited views keep opcode's theme tokens — which Stephen likes — so they're consistent by construction now.
- ✅ Cleanup: pruned `AppContent` (folded away), `CustomTitlebar`, `TerminalsView`, `AgentsMode`, `FilesEditorView`, `MarkdownEditor`, plus dead variants `App.cleaned` / `ClaudeCodeSession.refactored` and the now-orphaned `TabContent`/`TabManager`. (commit `5e3f544`)

### B. Make persistence real — resume conversations — ✅ done
The hook watcher now links each card to its latest Claude `session_id` (both ride the same hook event) and emits `agent:session`; `AgentGrid` records it and rewrites that card's relaunch command to `claude --resume <id>`, persisted in `noir:agents`. On restart the card reopens where it left off. (commit `b95995b`) — requires live-detection hooks installed.

### C. Jump-to-agent — ✅ done (Dashboard)
Dashboard rows are clickable → switch to Code + `noir:focus-agent {sessionId}`; `AgentGrid` resolves it (by session id or agent id) and focuses + maximizes the card. (commit `b95995b`) Tray-click jump to a specific needs-you agent is not wired (tray left-click just restores the window) — a smaller follow-up.

### D. Threads → active work — ✅ done
Thread view has a "Resume in a card" button that opens a new agent running `claude --resume <session>` in that project. (commit `b95995b`)

### E. Finish notifications + real tray — ✅ done
- ✅ Optional "notify when finished" desktop notification on Stop/SubagentStop (`notify_on_finish` pref + Dashboard toggle). (commit `b95995b`)
- ✅ Tray left-click restores the main window. (commit `b95995b`)
- ✅ **Real painted tray-icon badge** — an amber dot is composited onto the tray icon (via the `image` crate) while agents need you, cleared when none do. (commit `38aa9d8`)
- ✅ **Minimize-to-tray** — the custom titlebar's minimize button now hides to tray (restore via tray left-click or the Show menu item). Clean, no OS-minimize hook needed. Close-to-tray still works too. (commit `38aa9d8`)
- ✅ **Tray → jump to a waiting agent** — a "Go to a waiting agent" tray item shows the window and focuses the first needs-you card. (commit `38aa9d8`)

### F. Remove dead code — ✅ done
Pruned the dead components (see A). Lazy-loaded the non-default destinations (`React.lazy` + `Suspense`), splitting `editor-vendor` (1.7 MB), `syntax-vendor` (636 KB) and CodeMirror out of the initial bundle: main chunk ~1,524 KB → ~544 KB. (commits `5e3f544`, `c9a8dbf`)
- ⚠ Correction (2026-12-09): the built `index.html` still preloaded `editor-vendor` and `syntax-vendor` at startup because of `manualChunks` (A22). ✅ Fixed 2026-12-10 (`dd7a08a`).

### G. Type safety / build — ✅ done
`npx tsc --noEmit` is clean. Fixed the real errors (unused `AppContent`, write-only `currentScreen`). (commit `5e3f544`)

### H. Smaller
- ✅ Replace-with-local agent import — already wired in CCAgents (`importAgentFromFile`, the Import menu item).
- ✅ Surface swallowed `invoke` errors — added a `logError` helper + a global unhandledrejection/error listener; routed the meaningful silent catches through it (left best-effort/high-frequency ones quiet). (commit `4836012`)
- ✗ Code-signing to kill the SmartScreen "unknown publisher" warning — WON'T DO (Stephen's call). Private tool he installs himself; "Run anyway" once is fine. Revisit only if noir is ever distributed widely (Azure Trusted Signing or an OV/EV cert then).
- ✗ Non-Windows support — WON'T DO (Stephen doesn't need it). PowerShell shell + hook helper are Windows-only by design.

---

## New ideas (2026-12-08)

### 4. Workspaces should be a live view of available projects — ✅ done
✅ The Workspaces rail re-reads projects every 5s and on window focus (paused while hidden) and drops rows whose
folder no longer exists, for both `~/.claude` projects and picked folders. Nothing is deleted: history, pins and
`noir:extraWorkspaces` are kept, and a restored folder reappears. (commit `83c80ac`)
✅ The **Workspaces tab** keeps those rows (it's where orphaned history gets cleaned up) but marks them "folder
missing" and disables Open; Delete history still works. Rail and tab share `useLiveProjects`. (commit `cb070e5`)

Right now the Workspaces list doesn't update dynamically — it's a static snapshot. It should behave as a
**live view** of the projects actually available on disk. In particular, if a project folder is deleted (or
otherwise goes missing), it should drop off the Workspaces list rather than lingering as a stale/dead entry.
(Applies to both `~/.claude/projects` history rows and picked folders in `noir:extraWorkspaces`.)

### 5. Rename the in-app title to "Noir" (capital N) — ✅ done
✅ Titlebar, startup intro, floating widget, window titles, tray menu/tooltip, notification titles and the agent
export dialog now say "Noir". (commit `ff7728c`)
✅ `productName` is now "Noir" too: the installer is `Noir_<version>_x64-setup.exe`, and the install folder,
Start Menu entry and exe product name/description follow. The exe file stays `noir.exe` (Cargo name) and the
`com.noir.app` identifier is unchanged, so app data carries over. Uninstall the old lowercase install before
installing, since Windows treats noir/Noir as the same folder and registry key. (commit `f2db358`) Still lowercase on purpose: the
`.noir.json` extension, storage keys, paths and console log tags.
Update the in-app representation of the name to **Noir**. The repo/folder stays `noir`; only the app's
displayed name changes to the capitalized "Noir" (titlebar brand, window title, about/NFO, anywhere the name
is shown to the user).

### 6. Docker setup for dev/test environments — ✗ won't-do (replaced by the dev VM)
✗ Stephen's call: noir is developed only in the Windows dev VM (`docs/dev-vm.md`, commit `760adf1`), which gives
both goals below: an isolated `agents.db` and a throwaway `~/.claude`. Docker can't do it anyway: noir is a
WebView2 GUI app, and `dirs::home_dir()` ignores `HOME`/`USERPROFILE`, so a container couldn't redirect it.
Set up Docker for the app so we get a **dev database** and explicit control over the **dev vs. test**
environments. Goal: reproducible, isolated environments instead of relying on local machine state.

Second (and equally important) reason: test against a **simulated / throwaway `~/.claude`** instead of the
real one. noir actively reads and *writes* the live `~/.claude` — it merges hook entries into
`~/.claude/settings.json`, writes `~/.noir/hooks/*`, and tails `~/.claude/projects/*.jsonl` — so dev/test runs
currently risk "messing with" Stephen's actual Claude config. A containerized environment should mount or
seed a fake `~/.claude` (and `~/.noir`) so testing never touches the real one.

### 7. Show the agent's current mode on the card footer — ✗ won't-do
✗ Stephen's call: detecting the mode means parsing the live terminal output, which is fragile and breaks when
Claude Code changes its UI. Claude Code already shows the mode inside the card's terminal; leave it there.
Display which mode the agent is in — **auto**, **plan**, or **accept edits** — on the footer of each agent
card, so it's visible at a glance which permission mode a card is running in.
(Note: cards are raw PTYs with no managed stream, so detecting the live mode — which the user toggles in-session
with Shift+Tab — will need a detection mechanism, likely parsing the terminal output.)

### 8. Remove the window rounding — ✅ done
✅ Dropped the CSS radius/clip-path on `html`/`body`/`#root`, and the main window asks DWM not to round it
(Windows 11 rounds frameless windows that have `shadow: true`). (commit `742f3ba`)
Remove the rounded corners on the app window — Stephen wants square/straight window corners instead.

### 9. Remove rounding from the terminal cards — ✅ done
✅ Removed the `border-radius` on `.noir-mosaic .mosaic-window`. (commit `fc5bcf9`)
Remove the rounded corners on the agent/terminal cards too — square corners to match the squared-off window
(see #8).

### 10. Remove dead opcode leftovers in tests and build scripts — ✅ done
✅ Deleted `src-tauri/tests/TESTS_COMPLETE.md` and the `build:executables*` / `build:dmg` scripts. (commit `ab71453`)
- `src-tauri/tests/TESTS_COMPLETE.md` is a stale opcode doc. It describes a 58-test suite (real-Claude tests,
  `claude_real.rs`, …), but none of those tests are in the tree. The only Rust tests are the unit tests in
  `src-tauri/src/commands/claude.rs`.
- The `build:executables*` scripts in `package.json` call `scripts/fetch-and-build.js`, which doesn't exist.
  `build:dmg` builds a macOS bundle, which is dead given the non-Windows won't-do.

### 11. Bug: card terminal draws over the card footer — ✅ fixed
The bottom terminal row (e.g. Claude Code's mode line) rendered on top of the card footer, depending on the
card's size. Cause: xterm's FitAddon measures the container's border-box height but subtracts only the `.xterm`
element's padding, so the 8px padding on `.noir-term` made it fit one row too many. The padding now lives on
`.xterm`. Verified at several window heights. (commit `779782b`) That exposed xterm's black viewport in the
padding as a frame around the terminal; the viewport now uses the theme background, so the card looks as before.
(commit `a99b999`)

## New ideas (2026-12-09)

### 12. Architecture rewrite — ✅ done
Re-architect the app so each top-nav view is a short composition of well-abstracted features. The plan and the
accepted decisions (D1–D11, 2026-12-09) are in `docs/architecture.md`; the raw survey behind it is in
`docs/architecture-survey/`. Three passes:
- ✅ Pass 1: diagnosis, principles, target structure, decisions, Code view worked example (commit `f969b53`).
- ✅ Pass 2: every view and backend module mapped to the target, migration order set; P1–P6 accepted (commits `0d96b1c`, `ba7cd7e`).
- ✅ Pass 3: line-by-line review of each view against the design, done as part of its migration (Phase 3).
- ✅ Phase 0, guardrails: ESLint with the architecture rules, Vitest (first 21 tests), Prettier + rustfmt passes,
  `npm run check` = tsc + lint + tests + cargo check + cargo test, smoke checklist (commits `f4436d7`..`80fe46b`).
- ✅ Phase 1 (backend), done 2026-12-10 (`docs/architecture.md` §13):
  - ✅ Step 4: one module tree in `lib.rs`; startup in `app/` (setup, tray, window); macOS and mobile leftovers gone (`8c3d9ec`).
  - ✅ Step 1: `infra/paths.rs`, one definition of every `~/.claude` and `~/.noir` path (`ea1e9d0`).
  - ✅ Step 2: every `settings.json` write goes through `infra/settings_file` (atomic, backup, key order kept, never overwrites invalid JSON) (`bbe53e1`).
  - ✅ Step 3: `agents.db` opens once and never panics at startup (`49c0747`).
  - ✅ Step 5: D5 spike is a go: generated bindings via `tauri-specta`; terminal output over a per-card Channel (`853de4e`).
  - Dev builds skip debug info for dependencies: `target/` went from ~25 GB to ~3 GB (`c0e1ebc`).
  - ✅ Step 10 (part): removed the dead frontend files P1 listed (`0de78c0`) and the 13 `claude.rs` commands only dead code
    called, with the managed-session registry (`ac63c9c`).
  - ✅ Step 6: `claude.rs` split into `domain/` (projects + path decoding, claude_settings, claude_files, hooks editor and
    status hooks) with thin `commands/` adapters; file work on the blocking pool; `safe_join` on session paths
    (`a3d57a6`, `ad7ea74`, `75ea5cd`).
  - ✅ Step 7: saved agents. Removed 5 dead commands (`cf71aa5`); A16 fixed: Windows PATH, `taskkill /T`, runs
    unregistered when done (`9847a76`); `Database` handle and Claude-binary commands split out (`34be4f2`); library, runs
    and import/export in `domain/saved_agents` with tests (`2af4eaf`); Claude discovery in `domain/claude_binary`, Windows
    only (`65fdb9a`). Run output stays on events, not a Channel: a viewer opened later must be able to subscribe. Wiring
    the run viewer into the UI is frontend work, done with the saved-agents view in Phase 3.
  - ✅ Step 8: the remaining modules.
    - P5, backend half: `~/.noir/prefs.json` holds the notification prefs, proxy and Claude binary path, loaded at
      startup and migrated from SQLite (`94d4fd7`; fixes A17). Theme, colours and startup intro move in Phase 2.
    - Status scan and usage scans off the main thread; transcripts re-read only when changed (`764dcdb`, `f471105`; A15).
    - Storage checks column names (`5cdf14d`); slash-command renames remove the old file, Windows namespaces
      (`591f14e`); MCP Desktop import on Windows and sturdier list parsing (`46542fb`); terminals forgotten on exit
      (`9c16ee6`); structural status-hooks check (`2eea9d9`). 9 more dead commands removed along the way.
    - Decided: removed MCP's "Use Claude Code as MCP server" (`mcp_serve`); it started a `claude mcp serve` nothing
      could connect to, and noir won't serve Claude Code to other apps (`085867b`).
  - ◐ Step 9: all 67 commands have generated bindings, and one list in `lib.rs` both registers them and generates
    `src/platform/ipc/bindings.ts` (`236189d`). Renames and per-window capabilities: see the open proposals below.
  - Decided 2026-12-10: the `<domain>_<verb>` renames happen per domain in Phase 2/3, as each domain's frontend moves
    onto the generated bindings (renaming now would break string-based calls with no compile error). ✗ Per-window
    capabilities dropped: both windows run noir's own bundle with no remote content, and they'd need a second
    hand-kept command list in build.rs.
  - ✅ Step 10: dead dependencies gone. Rust: 6 unused crates, 4 unused plugins and their permissions, shell limited to
    `open` (`1ed8deb`; also lets the floating widget hide itself). npm: 20 unused packages; no `manualChunks`, so startup
    loads 844 KB instead of ~3.2 MB (`dd7a08a`, A22).
- ✅ Phase 2 (frontend platform and shell), done 2026-12-10 (`docs/architecture.md` §13):
  - ✅ Step 1: `src/platform/`: generated commands that reject with an `Error` (`ipc`), typed backend events declared in
    Rust's `events.rs` with a race-free `subscribe`, zod-checked localStorage values that migrate older shapes
    (`storage`), and the window and folder-dialog calls (`window`) (`9b182e0`).
  - ✅ Step 2: the `VIEWS` registry (`app/navigation.ts`) drives the nav and `ViewHost`; `NoirShell` and `NoirTitlebar`
    are gone. One thin file per view in `src/views/` wires the stores into today's components. Shell state moved
    into stores: `shared/navigation` (current view, panel collapsed, now persisted), `features/workspaces` (selected
    workspace, picked folders, hidden projects; `noir:workspace` migrated to just the path), `features/sessions`,
    `features/claude-files`. The `noir:open-agent` / `noir:focus-agent` window events became `openAgent` /
    `focusAgent` in `features/agents`. The maximize button says "Restore" when maximized; window-control failures
    are logged.
  - ✅ Step 4 (done before step 3): removed opcode's invisible tab system (`TabContext`, `useTabState`, tab and session
    persistence, Settings' "Remember Open Tabs"), the `OutputCacheProvider`, the no-op analytics layer and its
    call sites, and the macOS detection: about 4,000 lines. The floating widget now has an error boundary and
    the theme provider. Clicking a saved-agent run still does nothing until the run viewer is wired in (A8).
  - ✅ P5, frontend half: the theme, custom colours and startup intro live in `~/.noir/prefs.json`
    (`appearance_get` / `appearance_set`, migrated once from SQLite). Both windows read them through the query cache
    (TanStack Query's first use) and apply changes from the `prefs:appearance` event, so the floating window follows
    the theme too; the last appearance is cached for the first paint. `main.tsx` and `App.tsx` moved into `src/app/`;
    the startup intro uses the titlebar's logo, its glow works, and its no-op animation props are gone.
    `ThemeContext` and api.ts's SQLite setting helpers are gone.
  - ✅ Step 3: the shadcn primitives moved to `shared/ui` (and `cn` to `shared/lib`) and pass the strict lint rules;
    `success` / `warning` / `info` colour tokens in every theme. `shared/components` has `StatusDot`, now the one
    colour rule for the cards, the Dashboard and the floating widget (amber and pulsing when an agent needs you, green
    while active, grey when idle), plus `ErrorState`, `LoadingState` and an `ErrorBoundary` built on them. The other
    patterns (`ViewLayout`, `PanelLayout`, `EmptyState`, `ConfirmDialog`, the toast API, `KeyValueEditor`,
    `Pagination`, `InlineRename`) land with the first view that uses them in Phase 3, so none sits unused.
  - ✅ Navigation regroup (P6), decided and done 2026-12-10: Work | Monitor | Claude Code groups, Preferences at the
    right end. Settings split into Claude settings (`settings.json`) and Preferences (appearance, notifications,
    Claude binary, proxy, storage; each section saves itself). Hooks is its own view with the status-hook switch, so
    hooks have one home. The Dashboard keeps only live status. Notification prefs now come from the backend (the
    old localStorage copy is handed over once); the notification and status-hook commands were renamed to
    `notifications_*` and `status_hooks_*`. Fixed on the way: the hooks editor's own Save never enabled for user hooks
    (Settings hid it), and the Claude-binary picker reported its auto-detected guess as a change, so the next Save
    pinned it.
- Phase 3 (views, one at a time, each with its pass-3 review), in progress (`docs/architecture.md` §13, §14):
  - ✅ Step 1: Dashboard and floating widget. `features/status` holds the statuses query (fed live by
    `status:update` in both windows), the state rules with tests, and the list, legend and widget components; the
    Dashboard is built from `ViewLayout`, `StatusList` and the shared loading, error and empty states. A20: each
    status carries the project's real path, so rows show the actual folder name. Jumping to a session no card is
    running now says so. The widget follows the theme and no longer says "No active sessions" over a list of idle
    ones. `get_agent_statuses` is now `status_list`; `relativeTime` and `baseName` moved to `shared/lib`.
  - ✅ Step 2: Workspaces. `features/workspaces` owns the panel (`WorkspacePanel` + `WorkspaceRow`), the full-page
    `WorkspaceManager` and one `SessionList` for both, on the projects and sessions queries (5 s poll, paused while
    hidden; last good list kept on errors; identical polls don't re-render). Merging and filtering live in `model.ts`
    with tests. Pins moved into the store, so removing a folder anywhere unpins it (A18); session lists refresh when
    a project's sessions change and show read errors as errors. Deletes invalidate the queries, replacing the
    `noir:projects-changed` event (no window events remain). Paths compare case- and slash-insensitively; click
    timers are cleared on unmount; `window.alert` became an inline error; `ConfirmDialog` and `PanelLayout` joined
    `shared/components`. Decided: panels stay in the view registry (`docs/architecture.md` §11.0).
  - ✅ Step 3: Threads, and the shared transcript renderer (P2). `StreamMessage` and the 3,000-line `ToolWidgets`
    moved to `shared/transcript`, split one widget per file; their 142 palette colours became theme tokens
    (purple and violet map to `info`), and code highlighting follows the theme through a `ThemeModeProvider`. A
    transcript is indexed once (tool calls and results by id) instead of every message rescanning all the others,
    and which messages get a row lives in a tested `model.ts`. Threads is `ThreadTranscript`: the session's history
    as a query keyed by session (A19), rendered with the rich widgets, virtualized, with loading, error and empty
    states; the old one-off parser is gone. `ViewLayout` gained `scrollRef` for virtualized lists.
  - Smoke-test feedback, 2026-12-11 (notes in `docs/smoke-checklist.md`):
    - ✅ Batch 1: "+ Terminal" plain PowerShell cards; the fullscreen header keeps the screenshot button and the
      needs-you marker; Threads has a close button; hiding a project closes its open thread; crash-test steps
      (`9ba287f`).
    - ✅ Batch 2: cards say what the agent is doing. Amber "needs you" when it's blocked on you (a permission
      prompt via the new `PermissionRequest` hook, the question tool via a `PreToolUse` hook on
      `AskUserQuestion` only, blocking notification types); blue "your turn" when it finished its turn; green
      while it works. A block clears when the session's transcript moves on, so no hook runs on every tool
      call. Notifications fire once per change. Older hook installs are updated at startup. The seed script
      gives demo-app a permission rule for testing and no longer adds a demo session on every run.
    - ✅ Batch 3: Workspaces folded into the panel beside Code and Threads, and the Workspaces view removed (Work
      is now Code and Threads). The star pins; right-click menus do the rest: new thread here, hide or remove,
      delete history, and per session open, resume, rename and delete. Each expanded project ends with a "New
      thread" row, and an eye toggle shows hidden projects and missing folders. Renaming appends Claude Code's own
      `custom-title` line to the transcript, so `claude --resume` shows the name too; the panel, Threads and the
      Dashboard show your name, else the first message. The thread header renames (click the name) and deletes.
      Project and session commands renamed to `projects_*`, `sessions_*` and `folders_existing`.
  - ✅ Step 4: Code view. `features/agents` replaces the 600-line `AgentGrid`: a store for the cards, layout,
    fullscreen and activity (migrating `noir:agents` and `noir:mosaic`), subscriptions for the hooks' activity and
    sessions (and `register_agents`), and small components: grid, toolbar, empty state, tile, card header,
    terminal layer, fullscreen overlay. `openAgent` / `focusAgent` are store actions now, not a listener bridge.
    Fixed on the way: closed cards no longer leave their container, tile body and activity entry behind; a card
    opens in its folder (or home) when created, not later; one agent-name rule (the first free name). The
    clipboard shortcuts are a tested function; the toolbar uses theme-aware buttons.
  - ✅ Step 5: Files view. `features/claude-files` replaces `FileTreePanel` and `FileEditorMain`: queries for the
    folders and files, a store for the open file, open folders and unsaved draft, and a tree and editor. Unsaved
    edits survive leaving the view, and opening another file asks before dropping them. Nested folders stay open
    when their parent collapses, the editor follows the light theme, and the language setup is made once per
    file. Backend: `files_read` / `files_write` only touch existing files inside `~/.claude` (A21), and a file
    that isn't UTF-8 says so.
  - ✅ Step 6: Commands view. `features/slash-commands` replaces the 730-line `SlashCommandsManager`: a tested
    model (filtering, grouping, the form), queries, and a list, row and editor dialog. The view shows the selected
    workspace's project commands (A11) and scrolls; save errors show in the dialog. The tool toggles are tool
    names (hook matchers like `mcp__.*` aren't valid there) plus any the command already allows. Backend: the
    logic moved to `domain/slash_commands` behind blocking adapters, and cleanup after a delete or rename stops at
    the `commands` folder (it could remove `~/.claude/commands`, or an otherwise empty project's `.claude`).
  - ✅ Step 7: MCP view. `features/mcp` replaces the four `MCP*` components (1,370 lines): a tested model
    (argument parsing that keeps quoted parts and Windows paths, JSON-file import, scopes), queries, a list
    grouped by scope, a row with a connection test, one add form with a transport switch, and an import
    section. The list reads Claude Code's own config (`~/.claude.json`, the project's `.mcp.json`), so
    transport, scope, command, args and URL are real (A10); every change still goes through `claude mcp`, run
    in the selected workspace's folder. Fixed on the way: a stdio server with environment variables could
    never be added (the name came after `-e`, which takes several values); Test said "successful" for any
    server (`claude mcp get` exits 0 either way; Test now shows its status and issue); remove asks first and
    names its scope; results no longer show as error toasts; environment values aren't shown. New
    `shared/components/KeyValueEditor`. Backend logic in `domain/mcp`, blocking adapters in `commands/mcp`.
  - ✅ Step 8: Usage view. `features/usage` replaces the 770-line `UsageDashboard`: one scrolling page (totals,
    a daily chart, by model, by project) with a range picker, a query keyed by range (A19; it replaces the
    module-level cache), and a tested model (local-day ranges, model names like "Opus 4.5", no division by
    zero). The "By Session" tab is gone: it was By Project again, keyed by session id. Backend: one
    `usage_stats(from, to)` command over one tested aggregation, replacing three commands with two copies
    of it. Fixed on the way: a price table for every model on the pricing page (it priced only Opus 4 and
    Sonnet 4, so Opus 5.5 and everything else cost $0), including cache rates and Haiku 5.5's long-prompt
    tier, with a model without a price shown as such; "sessions" counted API responses; days were UTC but
    ranges local; project names kept the whole Windows path.
  - ✅ Step 9: Claude settings. `features/claude-settings` replaces the 665-line `Settings`: one page of
    sections (General, Permissions, Environment, Advanced), each with its own Save that sends only its keys
    (P3), so unsaved edits in one section survive saving another. Permissions has one `RuleList` for allow,
    ask and deny; ask couldn't be edited before. Environment uses `KeyValueEditor`. Advanced shows the file as
    it is on disk, not an unsaved draft labelled as what "will be saved". Retention must be a whole number of
    days, 1 or more (0 fails Claude Code's validation). Opening the view no longer adds `verbose: false`. The
    "Co-authored by Claude" switch is gone: it wrote `includeCoAuthoredBy`, deprecated since Claude Code
    2.0.62 and ignored once `attribution` is set, so it could show "on" while attribution was off.
  - ✅ Step 10: Saved agents. `features/saved-agents` replaces `CCAgents`, `AgentExecution`,
    `AgentRunOutputViewer`, `AgentRunsList`, `CreateAgent`, `ExecutionControlBar` and `IconPicker` (about 2,900
    lines): a library, an editor, a run view and a past-run viewer, chosen by a small store; the view passes the
    hooks editor in (P4). Runs could never start: no folder was ever passed (A7); the run view now picks one,
    defaulting to the selected workspace. Recent runs open in the viewer (A8), which follows a still-running
    run. A run's output comes over a Channel passed to `execute_agent`, so none is lost before the view
    listens; each message is indexed once as it arrives (it was O(n²)), and one shared `TranscriptRows` renders
    runs and Threads (the fullscreen duplicate is gone). Duration and cost come from the run's own result.
    Fixed on the way: stopping a run recorded it as completed; editing an agent wiped its hooks; model names
    said "Claude 4". The dead run commands (`list_running_sessions`, `stream_session_output`,
    `load_agent_session_history`, `get_agent_run`) are gone. The unwired prompt UI (`FloatingPromptInput` and
    its pickers, about 3,100 lines) is parked in `features/saved-agents/unwired/` with a README (P1).
  - ✅ Step 11: wrap-up. The last legacy pieces moved and the legacy folders (`components/`, `lib/`, `hooks/`,
    `types/`) are gone with `lib/api.ts`. The hooks editor (958 lines) is `features/hooks`: one model for loading
    and saving (its two copies collapsed), validation of the draft (Save waits for valid patterns and no empty
    command), and components per event, group and command. Its templates are PowerShell (`shell: "powershell"`, so
    Git Bash never expands their `$`) instead of bash and macOS `osascript`; the auto-continue template is gone
    (it matched every later stop). The storage tab (889 lines) is `features/app-settings/storage` (table browser,
    row editor, SQL console, reset), searching once you stop typing, with one error line instead of two toast
    containers. The Claude-binary picker is a plain select on a query. `ProjectSettings` is parked in
    `features/hooks/unwired/`. ESLint's architecture rules are errors everywhere except `unwired/` folders.
    `CLAUDE.md` describes the finished layout.
The survey's remaining defects (A7–A23 in the doc's Appendix A) are folded into pass 3.

### 13. Fix the serious defects the architecture survey found (D11) — ✅ done
- ✅ A5: removed the `noir-web` server binary the installer shipped (open on `0.0.0.0:8080`, no auth). (commit `7efa467`)
- ✅ A6: API calls no longer hide backend errors behind opcode's web-mode fallback, or log their params. (commit `868b8c7`)
- ✅ A1: Settings › Save sends only changed keys; the backend merges them into `settings.json` and keeps
  `permissions.ask`/`defaultMode`/`additionalDirectories`, empty env values, and anything written meanwhile. (commit `a0cb308`)
- ✅ A2: Hooks › Save merges per event, keeps events the editor doesn't know (noir's `UserPromptSubmit`) and noir's
  own status hooks, and writes every event as matcher groups. (commit `2fed32c`)
- ✅ A3: the Files editor never saves a file it didn't load (failed or in-flight reads). (commit `bd31bba`)
- ✅ A4: each view and the left panel have their own error boundary, so a crash there no longer kills every agent. (commit `2579bba`)
- ✅ Follow-ups from an independent review of the above:
  - Settings re-syncs its rule and env lists after a save, and `settings.json` keeps its key order (serde_json `preserve_order`). (commit `36a1c8a`)
  - noir's hook is separated from user hooks command by command, in the merge and in uninstall, and is hidden in the editor. (commit `1f52a5b`)
  - Settings no longer re-sends a stale hooks snapshot on later saves or before the hooks load. (commit `8223481`)
  - Backend error strings reach the UI as messages. (commit `844bca2`)
  - The Files editor ignores a finished save after you've switched files. (commit `1147819`)
- ✅ A23: the 5 failing Rust tests had a test-helper bug (`/` vs `\`); `cargo test` is green. (commit `074891a`)

### 14. Editable agent names — ✅ done
- ✅ Preferences › Agent names: the names new agent cards get, one per line. The built-in list is
  `AGENT_NAMES` in `features/agents/model.ts`: Jak and Daxter characters (Jak, Daxter, Keira, Samos, …).
- ✅ Kept as `agentNames` in `~/.noir/prefs.json` (trimmed, no blanks or repeats); empty means the built-in
  list, and "Built-in names" goes back to it. `nextAgentName` keeps its rule (the first free name, repeating
  once all are taken). Cards already open keep their names.

### 16. Usage that survives deleted transcripts — ✅ done
- Usage & cost used to be built from the transcripts in `~/.claude/projects` alone, so deleting a thread's
  or a project's history removed its tokens and cost from every range. Claude Code also deletes transcripts
  older than `cleanupPeriodDays` (30 by default), so "All time" was really about the last month.
- ✅ noir keeps its own ledger, `~/.noir/usage.jsonl`: one line per API response (message id + request id,
  model, tokens, the transcript's own cost if it has one, session, project, time). It stores tokens, not
  cost, so price-table updates apply to old entries too. It's topped up from the transcripts on every Usage
  read, before a thread or a project's history is deleted, and at startup; Usage reports from it, so
  deleted transcripts still count. History from before the ledger existed was picked up on its first read.
- ✅ The page says what it covers: local usage only, Claude Code on this computer as noir has recorded it
  since the first day in the ledger. Use on other computers, in claude.ai or through the API isn't
  included.
- Not from Anthropic: subscription accounts have no per-project usage API, the Admin API's usage and cost
  reports need an admin key and break down by model and API key rather than project folder, and noir
  makes no network calls of its own.

### 15. Tray badge shows how many agents need you — ✅ done
- ✅ The tray icon's amber dot now carries the count: 1–9, then "9+", drawn with a 3×5 pixel font scaled to
  the dot (`paint_badge` in `commands/status.rs`, tested). The tooltip still spells it out.

## Code review (2026-12-14)

A whole-repo review: two bug reviewers (Rust, frontend), an architecture pass, and a dead-code scan
(`npm run knip`, `cargo machete`). Line refs are at `9dbcec4`. "Plausible" means traced in the code but not
reproduced.

### 17. Fix the bugs the review found
- ✅ The hook watcher stopped for good on one non-UTF-8 byte, and the PowerShell 5.1 helper wrote such bytes
  for any "–", accent or emoji in a prompt. (commit `4bb4b24`)
- ✅ A link clicked in a transcript replaced the whole app with that site, and getting back restarted every
  card. Web links now open in the browser. (commit `499b443`)
- ✅ Saved-agent Stop killed only the `cmd.exe` behind `claude.cmd`, so claude kept running. (commit `cd2f3ce`)
- ✅ Stop could `taskkill /T` an unrelated program through a pid an earlier run left in the database.
  (commit `5f47b11`)
- ✅ Medium:
  - ✅ A hidden terminal (another card fullscreen, another view showing) was fitted to a bogus 100px and its
    PTY shrunk to a few columns; Ctrl+Shift+V skipped bracketed paste. (commit `dd3a5a4`)
  - ✅ Only one noir runs: a second launch brings the first forward (`tauri-plugin-single-instance`).
    (commit `33dbe94`)
  - ✅ Closed cards leave the activity map, so the tray stops counting them. (commit `0c2763b`)
  - ✅ Usage ledger: only a missing ledger is empty; reads decode leniently and dedupe by key; a failed append
    stops the delete it came before. (commit `982e163`)
  - ✅ Multi-line saved-agent prompts with an npm install: Rust refuses a newline in a `.cmd` argument (the run
    couldn't start at all), so the task goes on stdin and the system prompt in a file. (commit `1fd8bcf`)
  - ✅ Resume brings forward the card already running the session. (commit `6cf6584`)
  - ✅ Closing a card keeps the other splits' sizes. (commit `524693e`)
  - ✅ Runs left "running" or "pending" are marked failed at startup. (commit `3f8f921`)
- ✅ Low:
  - ✅ Snips the same size as the last one are noticed (clipboard sequence number). (commit `045fce3`)
  - ✅ Slash-command descriptions and tools are quoted in the YAML header. (commits `e4c941d`, `e1aa934`)
  - ✅ A card notices its shell exiting: reproduced (no EOF while the ConPTY master is held), fixed by dropping
    it when the child exits. (commit `f0ab3fc`)
  - ✅ Turning the tray badge off clears it. (commit `0c2763b`)
  - ✅ The Files editor saves in one step (temp file + rename). (commit `753695d`)
  - ✅ Clearing a proxy field removes its variable. (commit `0f02b5b`)
  - ✅ The `claude` probes run off the async runtime (commit `8660c43`); the status scan counts only the lines
    a transcript gained (commit `ecd251c`).
  - ✅ Storage quotes table and column names. (commit `243cbe6`)
  - ✅ Failed queries show their error after one quick retry. (commit `c96e289`)
  - ✅ Saved agents: no endless spinner after a failed load. (commit `fd23fbb`)
  - ✅ "Delete history…" closes the open thread. (commit `028cd17`)
  - ✅ A rename or delete error shows only on its own thread. (commit `822f70c`)
  - ✅ "Try again" in the Claude binary section retries both lookups. (commit `1f67c2f`)
  - ✅ Links in Bash output open in the browser; the localhost regex lost its `g` flag. (commit `2c686bd`)
  - ✅ A live run keeps following its newest message (`scrollMargin`). (commit `7f0ec8d`)
  - ✅ Decided: running claude in a Terminal card makes it an agent card (tied to the session its own hooks
    report, never one selected in Workspaces), and exiting claude makes it a terminal again. New
    `SessionStart` / `SessionEnd` status hooks; `/clear` doesn't count as exiting. (commit `feb3483`)
  - ✅ Decided: one title rule everywhere, the Workspaces one (name, else first real prompt, else id); the
    Dashboard's own rule is gone. (commit `bd6926b`)

### 18. Readability pass: name the repeated shapes
1. ✅ Domain logic out of the command modules: `commands/status.rs` split into `domain/status`, `app/tray` and
   `app/status_watch` (`e996738`), so `app/` no longer imports from `commands/`; the Storage view's SQL in
   `domain/storage` (`b1bb797`); every `agent_runs` status change in `domain/saved_agents/runs.rs` (`f0ae781`).
   - Left: the saved-agent spawn, stream and monitor code is still in `commands/agents.rs`. It's
     timing-sensitive; move it behind a small sink trait when it next changes. (Decided again 2026-12-16 to
     leave it until then. Its three long argument lists carry an `allow(too_many_arguments)` until then.)
2. ✅ Transcript renderer: one `toolResultText()` (`c67c86d`), a `TOOL_WIDGETS` registry in place of the
   if-chain and the second list (`9551ec8`), the shared `getLanguage` (`a0322d7`), one `<Markdown>`
   (`d16d697`), `classifyToolResult` (`f7e3c21`), `StreamMessage` split by message kind (`1b5f67b`). Checked by
   rendering every message in the VM's transcripts through the old and new code: identical except the
   intended Write change.
3. ✅ Project folder and session file lookups named (`2ea2974`); one title rule, Workspaces' (`bd6926b`);
   `domain/transcripts` walks `projects/*/*.jsonl` and reads new lines from an offset for status, usage,
   projects, saved-agent runs and titles alike (`2b1c603`).
4. ✅ Decided: errors are `AppError`. Every command returns it and the frontend gets `{ kind, message }`
   (`010756d`).
   - ✗ Won't-do until a feature needs it (decided 2026-12-16): domain code still words most errors as strings
     (53 functions), which arrive as kind `failed`. Nothing in the frontend branches on `kind`, so converting
     them changes nothing visible. When a feature wants to tell errors apart (say, a calm "this session is gone"
     instead of a red error), give that module's errors real kinds (`notFound`, `invalid`, …) then.
5. ✅ One `sessionTitle` everywhere (`f70426e`). The session queries, mutations and `SessionList` live in
   `features/sessions`; `WorkspacePanel` takes a `renderSessions` slot; the sessions store keeps only which
   session is open, so `retitleSession` is gone (`1a8ffe9`). Clicked through in the VM: open, rename from the
   header and the panel, delete (closes the open thread), double-click to resume.
6. ✅ Shared UI pieces: `QueryState` (`87236a0`), `InlineError` (`4b55204`), `SaveButton` (`b70eea7`), `Field`
   (`b0e22cf`), `useConfirm` (`7280e3e`), `useChange` (`5270cc2`). A failed refetch no longer hides data
   (or unsaved edits) already on screen.
7. ✅ Decided 2026-12-16: all three. `create_agent` / `update_agent` / `slash_command_save` take one struct
   (`AgentFields`, `CommandDraft` with a `Scope` enum) (`f8722b4`); the older commands are `<domain>_<verb>`,
   e.g. `claude_settings_get`, `files_list`, `window_minimize` (`bf35307`); the saved-agent commands are
   `saved_agents_*` / `saved_agent_runs_*` and the card one `cards_register` (`1d01ff1`).
8. ✅ `createChannel`, and only `src/platform` imports Tauri (`6bb042d`); `logError` instead of
   `console.error` (`dc69a05`); the backend owns the `~/.claude` path (`e3ed93e`); non-Windows branches gone
   (`bf412ce`).
- Advised against: splitting `path_decode.rs` (60% of it is tests), a generic load-edit-save editor (the saves
  really differ), merging the two `JsonlEntry` structs, and helpers with only 2 call sites.

### 19. Remove the dead code the review found
- ✅ `shared/ui` files nothing imported (`dropdown-menu`, `pagination`, `radio-group`, `scroll-area`) and their
  `@radix-ui` packages; `SimpleSelect`, `hasLinks`, `getFirstLink`; re-exports no other feature used;
  `@types/react-syntax-highlighter` moved to devDependencies. (commit `69ddf88`)
- ✅ `onLinkDetected`, threaded through `StreamMessage` but never passed. (commit `2c686bd`)
- ✅ Rust is clean: no unused crates (`cargo machete`) and no functions used only by tests.
- ✅ Decided: delete, don't park. The `unwired/` folders (3.3k lines), the `popover`, `toast`, `tooltip` and
  `tooltip-modern` primitives, `@radix-ui/react-tooltip`, the `search_files` command and the ESLint/knip
  settings for parked code are gone. (commit `4542aa2`)
- ✅ The last unused exports and UI parts (`7913249`); `npm run check` runs knip, so unused code fails the
  check (`bd84465`).
- ✅ `cargo clippy` passes and `npm run check` runs it with warnings as errors, in place of `cargo check`;
  `terminal_create` takes a `TerminalSpec` (`b7bceaa`).

### 20. Show a failed tool call in transcripts — ✅ fixed
The Task, Edit, MultiEdit, MCP, TodoWrite and Write widgets hide their tool's result, because they draw the
call themselves. So a failed Edit or Write looks as if it worked. Show the result when it's an error (found
during #18.2). Now a failed result shows under the widget, and thread search finds it (`d8aeb26`).

### 21. Automatic updates — ✅ done
noir self-updates from its GitHub releases, no server beyond GitHub needed. `tauri-plugin-updater` checks
`releases/latest/download/latest.json` on startup; when a newer signed version exists, noir **asks** before
installing — a silent install-and-relaunch would kill every running agent PTY, so the user picks the moment.
Updates are verified against an embedded minisign public key (private key only in GitHub Actions secrets).
`.github/workflows/release.yml` builds + signs the installer on each `v*` tag and publishes the release plus
`latest.json` via `tauri-apps/tauri-action`. (commit `7ca71ed`)
- Releases are now driven by **pushing a `v*` tag** (CI builds/signs/publishes); the manual `gh release` +
  local build is superseded.
- The installer is still unsigned for SmartScreen — Authenticode is a separate paid step (see §3 code-signing,
  won't-do).

## New ideas (2026-12-16)

### 22. Open a thread at the bottom of the conversation — ✅ done
Opening a thread starts at the first message; it should start at the newest, like the conversation does in a
card. `ThreadsView` keys `ThreadTranscript` by session, so each thread mounts fresh at the top. The rows are
virtualized (`TranscriptRows`), so this means scrolling the virtualizer to the last row once the history has
loaded (as `follow` already does for runs), not setting `scrollTop`. (commit `09be64e`)

### 23. Jump-to-bottom button in threads — ✅ done
While you're scrolled up in a thread, show a button that jumps back to the newest message. Hide it when you're
already at the bottom. (commit `09be64e`)

### 24. Bug: pasted text shows raw `<pasted_content>` tags in transcripts — ✅ fixed
Claude Code stores a pasted block in the user message as `<pasted_content id="…">…</pasted_content id="…">`.
`UserMessage` already handles the `<command-name>` and `<local-command-stdout>` wrappers but not this one, so
threads show the tags and their random id as text. Render the pasted text without the tags. (commit `22b63a4`)

### 25. Thread search as a side panel with results in context (like Word's Navigation pane) — ✅ done
A dedicated right-side panel: type a term and get a list of every match, each a snippet of the surrounding
text with the term highlighted. Clicking a snippet scrolls the thread to that match; next/previous still step
through them. This is how Word's Ctrl+F Navigation pane works (Word docks it on the left by default; noir puts
it on the right).
- **Ctrl+F opens it** and replaces what Ctrl+F does today: Edge's built-in find bar, which WebView2 shows
  because nothing in noir handles the key (confirmed 2026-12-16: it opens in noir's `msedgewebview2.exe`).
  That bar only steps through matches, and it only finds rows that are rendered. In every other view Ctrl+F
  does nothing for now (decided 2026-12-16), so Edge's bar never opens; a focused terminal still gets the key.
- **Scope:** the open thread only, and everything in it: your messages, Claude's replies, tool calls and their
  output.
- **Highlight every match** in the thread while the panel is open, and mark the current one differently.
- The search has to run over the loaded messages, not the page: the transcript renders only the rows on screen,
  so a find over the DOM misses everything scrolled away. Jumping to a match scrolls the virtualizer to its row
  and opens a collapsed tool widget if the match is inside it.
- Shipped in `913423b`: `searchTranscript` (search over the rows, tested), `SearchPanel`, highlights with the
  CSS Custom Highlight API (`useSearchHighlights`), and `useRevealed` in nine collapsible widgets. Typing
  doesn't jump; Enter/↓ starts at the first match and Shift+Enter/↑ at the last. At most 1000 matches.
- Known limits: a match split across elements (a word half in bold, a token split by syntax colouring) is listed
  but not highlighted. When a widget draws text a different number of times than the transcript holds it (a
  file path in a header and the body), the "current" mark can land on a neighbouring match in the same row.
  TodoRead (a tool Claude Code no longer has) and the session-start row don't take part. In a narrow window the
  320px panel leaves the thread little room.
- Gotcha found on the way: WebView2's `scrollIntoView()` returns a Promise (TypeScript still says `void`), so a
  one-line effect `useEffect(() => el.scrollIntoView())` hands React a Promise as its cleanup and crashes the
  view on the next change. Write such effects with braces.

### 26. Bug: some rows draw as blank space in threads — ✅ fixed
Scrolling a thread shows tall empty gaps between some rows (about 100px, e.g. above a "Thinking…" row). They
seem to sit where a tool result holds an image (a screenshot read with the Read tool), but the cause isn't
confirmed yet. Seen 2026-12-16 while testing #22/#23.
- Cause: not images. A session's JSONL is mostly Claude Code's bookkeeping (`custom-title`, `agent-name`,
  `mode`, `attachment`, `api-request`, `data-flow-records`, hook and turn summaries…): 2,098 of one long
  session's 3,256 rows. `StreamMessage` drew nothing for them, but each still got a row and its 12px padding,
  so runs of up to 36 made gaps of up to ~430px. `messageKind()` is now the one rule for what is drawn and
  what gets a row. (commit `eb46393`)

### 27. Updates announced by a Windows notification, with the release notes after — ✅ done
Today (#21) noir checks at startup and asks in a dialog that shows only the two versions. Decided 2026-12-16:
- **When:** at startup only, plus a manual **Check for updates** in Preferences. No periodic checks.
- **How:** a Windows notification alone, "1.0.1 → 1.1.0", whose one button is **Install and restart**. Ignoring
  it means later; the next startup asks again. (The notification plugin reports a click only while the toast
  is on screen, not from the Action Center.)
- **After:** the first start on the new version shows the release notes once, in a popup you close.
- Install as today: noir closes, the installer replaces the installed copy in place, noir restarts, and the
  cards resume their sessions.
- Shipped in `491e5a0` (`features/updates`; `platform/notifications` wraps the one-button notification). The
  notes travel in localStorage (`noir:releaseNotes`), which every installed version shares.
- Tested in the VM 2026-12-16: the real 1.0.1 → 1.1.0 update through the old dialog (installed in place, one
  install entry, restarted in ~6s). Then this flow with the dev build set to 1.0.9: notification, its button,
  install, restart; release notes once on the next 1.1.0 start; both results of the manual check. A dev build's
  notification says "Windows PowerShell" as its sender; the installed app's says Noir.

## New ideas (2026-12-17)

### 28. Bug: after a restart a card opens a blank claude instead of resuming its conversation — ✅ done
Reported 2026-12-17: close noir or restart the computer, and an agent card that had a conversation comes back
as a fresh `claude`. A card resumes only if it recorded its session. noir learns a card's session from its
status hooks (their events carry the card's `NOIR_AGENT_ID`); the card then reopens with
`claude --resume <id>`, otherwise with plain `claude`. Leads to check:
- Are noir's status hooks installed on that machine? Without them no card records a session, so every
  restart is blank. (That's the dev VM today.)
- Shutdown: if killing the PTYs makes claude's `SessionEnd` hook fire while noir is still running,
  `endCardSession` drops the card's session. (That would reopen it as a plain terminal, though, not a claude.)
- What the card holds in `noir:agents` (`sessionId`, `initCommand`) before and after the restart.
- Possibly don't depend on the hooks alone, e.g. fall back to `claude --continue` (the folder's latest
  conversation), which is wrong when several cards share a folder.
- Found in the VM: claude ends its session with reason `other` whenever it's closed from outside (noir
  quitting, a webview reload, Windows shutting down), and `/exit` with `prompt_input_exit`. noir treated every
  `SessionEnd` as "you left claude", so if it read that event before going down, the card became a terminal and
  lost its session. A hard kill of noir didn't lose it (noir was already gone when claude wrote the event).
- Fix: only leaving claude yourself (`prompt_input_exit`, `logout`) ends a card's session. Closed from outside
  (`other`, or no reason), the card loses its highlight and keeps its session (`agent:session-closed`). The
  Hooks view and the Dashboard banner now say resuming needs the hooks, and list all seven events.
  (commit `4bab7f8`)
- Tested in the VM: with a closed-from-outside event in the log, the card resumed its conversation after a
  restart, and its "needs you" highlight cleared. Without the status hooks installed, cards still can't resume.

### 29. Drop images and files onto a card's terminal — ✅ done
Dropping a file on a card should type its path into that terminal, as Claude Code's own terminal drop does (an
image path becomes an attachment). Today noir has `dragDropEnabled: false` in `tauri.conf.json`, which Windows
needs for the HTML drag and drop that rearranges card tiles. With it off, a drop on the page gives the file's
contents but not its path. Options:
- Turn native drops on (`tauri://drag-drop` gives the paths and the drop position; the event is already in
  the bindings) and find another way to drag tiles. Check what react-mosaic needs.
- Keep it off and get the real path from WebView2: `chrome.webview.postMessageWithAdditionalObjects` hands the
  host `CoreWebView2File`s, which carry their paths. That needs Rust-side WebView2 code.
- Keep it off and save the dropped bytes to `~/.noir/drops/`, then type that path, as snips do. That's fine for
  images, but wrong for a file you want Claude to edit in place.
- Chose the first, 2026-12-18 (commit `e14abaa`):
  - Native drops are on.
  - Tiles drag with react-dnd's mouse backend through `MosaicWithoutDragDropContext`. They lose the browser's
    ghost image, but the drop zone still shows where a card will dock.
  - A drop pastes the paths with xterm's `paste()`, so bracketed paste reaches claude as a terminal drop would.
- Why not the WebView2 route: it needs unsafe COM code tied to wry's crate versions, and every message posted
  from the page also reaches Tauri's IPC handler, which logs a console error for one it can't parse.
- Tested in the VM with real OLE drops:
  - A PNG dropped on a claude card became `[Image #1]`.
  - Two files, one path with spaces, pasted both paths, the spaced one quoted.
  - The card under the pointer lit up while the files hovered over it.
  - Tile dragging still docks cards, without selecting text.

### 30. Terminal text size and font — ✅ done
Card terminals are fixed at 13px, line height 1.3, and the first installed font of "JetBrains Mono", Cascadia
Code, Consolas, … (only Inter is bundled), drawn by xterm.js's default renderer. Make size and font adjustable.
Decided 2026-12-17:
- **Preferences › Terminal** holds the defaults for every card: font (a list of common monospace fonts, plus
  one you type in), size (− / + buttons), line spacing (compact · normal · relaxed) and weight (regular ·
  medium), with a live preview drawn by a real terminal. It's saved in `~/.noir/prefs.json`.
- **Zoom one card:** Ctrl+mouse wheel over a card changes that card's size only, and the card keeps it across
  restarts. Ctrl+0 puts it back to the default. The card header shows the size briefly while it changes. The
  terminal re-fits, so Claude redraws at the new width.
- Not Ctrl+= / Ctrl+−: Ctrl+− reaches Claude Code as Ctrl+_, its undo. No renderer choice for now.
- Shipped 2026-12-18 (commit `d1534f4`):
  - Sizes 8–32px (default 13). Line spacing 1.1 / 1.3 / 1.5. Medium weight is 500.
  - Fonts offered: Cascadia Code, Cascadia Mono, Consolas, JetBrains Mono, Fira Code, Courier New, Lucida
    Console, or one you type. A font that isn't installed falls back to noir's list.
  - The rules live in `shared/theme/terminalTheme`; a card's zoom is `fontSize` on the card in `noir:agents`.
- Found while testing in the VM, and fixed in the same commit:
  - A card resized while claude printed its resumed conversation drew garbage, so the Code view waits for the
    settings before cards start.
  - A card hidden behind another view can't measure its text, so it fitted with the old size and clipped. New
    settings now apply when the card is shown.
  - The typed font dropped characters, and the font menu kept the keyboard from the box.
- Tested in the VM:
  - Every control, the preview, and saving to `prefs.json`.
  - Ctrl+wheel zoom and the size in the header; Ctrl+0.
  - A zoomed card kept its size across a restart.
  - Cards follow a change made while they're hidden.

### 31. Cards resume their conversation without noir's status hooks — ✅ done (follow-ups done too)
Resuming is core, so it shouldn't need an opt-in that edits `~/.claude/settings.json`. Today a card learns its
session id only from the status hooks; without them it never records one, and after a restart it opens a fresh
`claude` in its folder, which starts a new thread as soon as you type. noir already keeps the card → session
mapping (`noir:agents`) and knows each card's shell process; only learning the id is handed to the hooks.
Agreed 2026-12-17: noir finds out the id itself.
- **New agent card:** noir picks a UUID and starts `claude --session-id <uuid>` (a documented flag), saving the id
  at once. On relaunch, `claude --resume <id>`; if the card was never used (no transcript yet), `--session-id
  <id>` again.
- **Follow `/clear`** (and claude typed by hand in a Terminal card): each running claude writes
  `~/.claude/sessions/<pid>.json` with its `pid` and `sessionId`. Read the files, pick the one whose `pid` is a
  claude under the card's shell (any descendant: an npm install runs `node.exe` under `claude.cmd`), save its
  `sessionId`. Check about once a second, and once more on a normal quit before the cards close.
- **The hooks become optional,** for live status only (working, needs you, your turn). If installed, they're a
  second source for the session id.
- **Fail-safes for bad or mismatched state:**
  - A missing or unreadable sessions file, or a renamed field, keeps the id noir has, with no error.
  - Match on the `pid` field, not the file name. Accept `sessionId` or `session_id`.
  - Before `--resume`, check the transcript exists.
  - Keep each card's earlier ids, such as the conversation from before a `/clear`, to offer when a resume fails.
  - A test built from a real sample of the file.
- Found in the VM (Claude Code 2.1.332):
  - `/clear` keeps claude's process, switches its session id, rewrites the sessions file at once and creates
    the new transcript at once.
  - A claude that exits normally removes its sessions file. One that's killed (noir's dev restarts, a crash)
    leaves it behind, and Windows soon reuses its pid for another process.
  - A new session's transcript appears with its first message, so an unused card has none.
- Risk: `~/.claude/sessions/` is internal and undocumented. If Claude Code changes it, only following `/clear`
  breaks. The card then resumes the conversation from before the `/clear`, not a blank claude.
- The only gap is a crash within about a second of a `/clear`; that card resumes the conversation from before the
  `/clear`.
- Shipped the core 2026-12-18 (commit `3c8ac89`):
  - Every agent card has a session id; older cards without one get one at load, saved at once.
  - `terminal_create` types `--resume` or `--session-id` itself, after checking the transcript; only a UUID gets
    typed.
  - `domain/claude_sessions` finds a card's claude by the session the card started it in (no process tree
    needed), then follows its pid. Only claudes started since noir started count, newest first, so a killed
    claude's leftover file is ignored.
- Tested in the VM with noir's hooks uninstalled:
  - A new card started under the id noir picked, and resumed its conversation after a restart.
  - A `/clear` in another card was followed, and that card came back in the new session.
- Follow-ups, decided 2026-12-18 to ship later:
  - **(a)** Notice claude typed by hand in a Terminal card without the hooks. That needs a process-tree lookup.
  - **(b)** One last session check when noir quits, to close the ~1s gap after a `/clear`.
  - **(c)** Keep each card's earlier session ids, to offer when a resume fails.
- Follow-ups done 2026-12-18 (commit `3fb8203`):
  - **(a)** A card's claude is the one running under its shell in the process tree (a Toolhelp snapshot,
    `infra::process::parents`; nearest the shell wins), so claude typed in a Terminal card is noticed without the
    hooks. This replaced matching by session id and start time: a killed claude's leftover file (dead pid) or a
    reused pid is under no card.
  - **(b)** On `RunEvent::Exit`, a last check writes any newer session into `~/.noir/state.json` (`noir:agents`,
    through `UiState::update`), since the page won't save again.
  - **(c)** Decided: a history menu. Cards keep their last 10 earlier sessions (`earlierSessions`). A clock in the
    title bar lists those still on disk (`sessions_describe`); picking one restarts the card in it. When a card's
    conversation isn't on disk any more, a bar over its terminal says so and points to the clock. It isn't printed
    in the terminal, because claude clears the screen as it starts.
  - Tested in the VM with no hooks:
    - `claude` typed in a Terminal card turned it into an agent card within a second.
    - A `/clear` put the old conversation in the clock menu, and picking it brought the conversation back.
    - With its transcript moved aside, the card showed the bar.
    - With the poll slowed to 60s for the test, a `/clear` followed by Quit from the tray still reached
      state.json.

### 32. Manage a thread's tokens: delete, trim or cut its messages — ✅ done
Logged 2026-12-17, to design in detail later. Manage what a thread sends to the model, message by message, with
noir's own tools: delete messages, shorten them, or cut the conversation, to save on token costs. Consider how each
change affects usage and the balance of input vs output tokens.

What we know going in:
- **Where it lives:** a thread is Claude Code's transcript, `~/.claude/projects/<folder>/<id>.jsonl`. Its messages
  are chained by `uuid` / `parentUuid`. Changing the thread means writing that format, which is internal and
  undocumented (the same kind of risk as #31).
- **When edits apply:** a running claude holds its conversation in memory, so an edit only applies when the
  session is loaded again (`--resume`). Editing a card's live thread means restarting that card.
- **Safer than editing in place:** write the trimmed thread as a new session (a fork) and open that, leaving the
  original untouched. Claude Code has `--fork-session` for resumed sessions; check what it's for.
- **What is already native, so noir shouldn't redo it:** `/compact` summarizes the conversation and `/rewind`
  goes back to an earlier message. The new value is finer control: picking which messages go and seeing what
  each costs.
- **What can't be cut freely:**
  - A tool call and its result must stay together, or the next request fails.
  - Thinking blocks are signed and can't be edited.
  - Check what else the API rejects.
- **Where the tokens go:** every turn resends the whole context as input; output is only the new reply.
  Trimming lowers the input of every later turn but not the output. The big items are usually tool results:
  large file reads, command output, screenshots. A per-message token cost would show what's worth cutting.
- **Caching cuts both ways:** Claude Code's prompts are cached, and cache reads cost far less than fresh input.
  An edit invalidates the cache from that point on, so the next turn pays to write it again. A small trim can
  cost more than it saves; the tool should show the trade-off before you commit.
- **Usage stays honest:** noir's ledger (`~/.noir/usage.jsonl`) counts each response once, by its message and
  request ids, and keeps responses whose transcript is gone. Deleting messages doesn't erase spent tokens, and a
  fork that copies messages doesn't count them twice.

Found 2026-12-18, measuring this project's longest transcript (148 MB):
- The last turn resent **881k tokens**, nearly all as cache reads. Its 156 screenshots are only ~52k of that, and
  tool outputs over 8k chars ~10k. The bulk is ordinary file reads, edits and tool output spread over many turns,
  so a per-message size view matters more than any single bulk rule.
- The transcript is mostly not conversation: `api-request-blob` / `api-request` records, attachments,
  file-history snapshots, mode and session lines. It also keeps everything from before a `/compact`. The live
  context starts at the last compact boundary.
- `--fork-session` (with `--resume`) starts a resumed conversation under a new session id. noir writes its own copy
  instead, since it has to change the messages.
- Claude Code's cache is the 1-hour kind (`ephemeral_1h_input_tokens`), so a rewrite costs about 2× input against
  0.1× for a read. Cutting 50k near the start of an 880k conversation pays back only after ~300 turns. Cutting
  recent messages pays back almost at once. Once the cache has expired (over an hour idle, a restart, the next
  morning), the rewrite happens anyway, so trimming is free right before resuming. The hooks' SessionStart even
  reports `prompt_cache_likely_expired` and `estimated_cache_write_usd`.

Decided 2026-12-18:
- **Operations, all in the first version, always on a copy:**
  - **Empty tool results:** replace a screenshot, file read or command output with a short placeholder and keep the
    tool call. One at a time, or in bulk ("screenshots older than N turns", "outputs over X tokens").
  - **Remove whole turns:** a prompt together with the reply and tool calls it led to. Relink the chain over the
    gap.
  - **Start from here:** drop everything before a turn. No summary, since noir makes no model calls of its own and
    `/compact` already summarizes.
- **Where:** a "Context" mode on an open thread in Threads. It shows only what's sent (after the last compact
  boundary), with each message's size and the tools above. A card gets a "Trim this conversation" item that opens
  its thread there.
- **Apply:** noir saves the trimmed copy as a new conversation in the same project, titled "<title> (trimmed)", and
  leaves the original untouched. It then offers to switch the card running the original over (the original goes
  into that card's history menu, #31) or to open the copy in a new card.
- **Shown before saving:**
  - Context per turn, before and after, in tokens and as a share of the window.
  - The one-time cache rewrite, or "free now" when the cache has expired.
  - Turns until it pays off.
  - A dollar estimate from noir's price table, marked as one, since on a subscription it's usage-limit burn,
    not money.
  - Output tokens don't change.

Notes for building it:
- **Token sizes are estimates:** text is about chars/4, and an image is estimated from its size after the API's
  resize. Scale them so they add up to the last reply's real input (`input` + `cache_read` + `cache_creation`).
- **Writing the copy:**
  - Copy only the message chain and what Claude Code needs to resume, and give it the new session id.
  - Give copied messages new `uuid`s and remap `parentUuid`. The usage ledger keys on the API's message and request
    ids, so the copy doesn't count twice.
  - Never touch thinking blocks.
- **Check before switching a card:** parse the copy back and confirm every tool call still has its result.
- **If the format is unknown:** refuse to trim rather than write something Claude Code can't load.

Progress:
- Step 1, the Context view, done 2026-12-18 (commit `85998d2`): a Context button on an open thread shows what its
  next turn sends, turn by turn, with each turn's tool results. It shipped in v1.5.0 with #36, since it was on
  main and complete in itself. The trims, cost and switching come in a later release.
- Found in testing, then fixed: switching to another conversation went back to its transcript. Context stays on now.
- Steps 2 to 4 done 2026-12-20 (commit `532e75b`, v1.6.0):
  - **Trims** (`domain/trim`), on a copy saved beside the original as "Trimmed: <title>" (at first "<title>
    (trimmed)", which a narrow list cut off; renamed in v1.6.1): leave out turns, start from a later one, empty
    tool results one by one or in bulk (screenshots before the last N turns, results over N thousand tokens).
    The copy is one straight chain under new uuids and a new session id; a tool call is never parted from its
    result; the copy is read back before it counts as saved.
  - **Thinking:** the API binds a thinking block to everything before it and refuses one after an edit (on
    accounts it enforces; Opus 5.5 enforces it for accounts made since 2026-08-31). So thinking goes from the
    first changed turn on, the documented safe shape. Turns before the change keep theirs.
  - **Standing context:** Claude Code attaches CLAUDE.md, the skill list, tool lists and the environment to the
    first turn, and attaches them again when they're missing. A copy keeps them even from turns it leaves out, so
    the preview isn't ~10K tokens too optimistic and Claude Code doesn't add them twice.
  - **Cost** before saving: the next turn's context before and after (and its share of the window), the cache
    the copy rewrites against what every later turn saves, when that pays back, and dollars at list prices
    (marked as estimates; usage limits on a subscription). A 1-hour cache write is 2× input; reads are the model's
    own price (0.05× on Opus 5.5). Once the cache has expired, trimming is free. Each turn reports its thinking
    and standing context, so the preview counts what goes and what stays.
  - **Switching:** after saving, the card running the original switches to the copy (the original goes to its
    history menu) or the copy opens in a new card. A ✂ in an agent card's title bar opens its conversation in
    Context.
  - The copy's replies keep their output tokens but not the input the original measured, so its Context says
    "not measured yet" until its next reply, and Claude Code doesn't read the original's size as the copy's.
  - Tested against Claude Code 2.1.332 with `claude -p --resume` on a three-turn conversation: a turn removed
    (the earlier thinking kept and accepted), a result emptied ("REMOVED" back from the model), and a later start
    (with and without the standing context kept) all resume and answer from what they kept. The copy's unchanged
    prefix still read from the original's cache. In the app: the card ✂, choosing, the preview, saving, switching
    the card (it resumed the copy, the original in its history menu), the bulk selects, and Clear.

## New ideas (2026-12-18)

### 33. Keep the cards somewhere a WebView reset can't take them — ✅ done
Found 2026-12-18 in the VM: WebView2 deleted and recreated noir's whole Local Storage database, at one of the dev
restarts that kill noir outright. Every `noir:*` key went with it: the cards (and so their sessions, #31), the
layout, the workspace pins, the zoom per card. The storage logs had rotated, so the exact trigger isn't known; the
likely one is Chromium finding its database damaged after a kill mid-write and starting over.
- Why it matters outside the VM: a crash, a forced Windows shutdown or a killed process can kill noir the same
  way. The conversations stay in `~/.claude`, but the cards that point at them are gone, and #31's promise
  (a card always resumes its conversation) breaks with them.
- Proposal: keep the cards and the layout in noir's backend, in `~/.noir/cards.json`. `infra/settings_file`
  already writes atomically, so a kill leaves the old or the new file, never half of one. localStorage could stay
  for small view state (open panel, selected workspace) that's cheap to lose.
- To decide: which other `noir:*` keys deserve the same (workspace pins?), and whether to migrate what's in
  localStorage today on the first start.
- Done 2026-12-18 (commit `672f2ee`), for every `noir:*` key, since they all go through `platform/storage`:
  - The backend keeps them in `~/.noir/state.json` (`domain/ui_state`), rewritten in one step on each save.
  - localStorage stays a working copy: `main.tsx` puts the file's values back before the app loads (the stores
    read theirs at import), and every save also goes to the file. So no store changed.
  - On a first start the localStorage values move into the file.
  - A file that can't be read is set aside as `state.json.bad`. If the backend can't be reached, nothing is
    saved to the file, so it's never overwritten with less.
- Tested in the VM:
  - The first start moved the cards, layout, selection and theme into the file, and a zoom reached it at once.
  - Then, with noir stopped, I deleted the WebView's Local Storage folder. noir came back with all three cards,
    their layout and the zoom.

### 34. Bug: the floating status widget freezes noir — ✅ done
Reported 2026-12-18: opening the floating status widget makes the application freeze. Not reproduced yet.
- **Lead:** `app/window.rs::floating_toggle` is a synchronous `#[tauri::command]`, and the first call creates the
  widget's window (`WebviewWindowBuilder::build`). Tauri documents that creating a window in a synchronous command
  deadlocks on Windows: sync commands run on the main thread, which the new WebView2 window also needs. The usual
  fix is an `async` command.
- **Also check:**
  - The tray's "Toggle status widget" calls the same `toggle_floating_window` from the tray's event handler. Does
    it freeze too?
  - Showing the widget again after hiding it: it skips the build, so does it still freeze?
  - Since #33 the widget's page loads the saved values (`loadStoredValues`) before it starts, like the main
    window. Rule that out.
- **To do:** reproduce it in the VM, both from the titlebar button and from the tray, then fix and test both.
- Done 2026-12-18 (commit `a052e9b`, v1.4.1):
  - Reproduced from the titlebar button: the widget's window stayed blank white, and from then on nothing in the main
    window reached the backend (a workspace's sessions sat on "Loading…"). The windows still answered Windows, so
    it never showed as "not responding".
  - The cause was the lead. `floating_toggle` is now an `async` command, so it runs off the main thread.
  - The tray was never affected: its menu handler runs on the event loop, not inside a WebView2 callback. Showing
    the widget again after hiding it skips the build and was fine too. `loadStoredValues` is ruled out: it only
    copies the file into localStorage.
  - Tested in the VM after the fix: a first open from the titlebar and, on a fresh start, from the tray; hiding and
    showing again from the titlebar, the widget's × and the tray. Workspace sessions loaded after each.

### 35. Bug: some conversations are titled "<local-command-caveat>The command be…" — ✅ fixed
Found 2026-12-18 while testing #34, in the floating widget and the workspace panel. A conversation without a name
of its own is titled by its first prompt (`domain/projects::first_prompt`). That skips the lines Claude Code writes
itself only by their old wording ("Caveat: The messages below were generated…"). Newer Claude Code writes
`<local-command-caveat>…` instead, and marks such lines `isMeta`, so a conversation that began with a slash command
(a `/clear`, say) takes the caveat as its title.
- **Fix:** skip `isMeta` lines and `<local-command-caveat>` ones too. Check the other places that pick a first prompt
  (the dashboard, the card names).
- **Also seen:** `session_history` reads with `lines().map_while(Result::ok)`, which stops at the first line that
  isn't valid UTF-8, so a transcript with such a line shows only the part before it.
- Fixed 2026-12-21 (commit `861f76a`, v1.6.2): `first_prompt`, the one function behind every title (Workspaces,
  Threads, the history menu, the Dashboard, the floating widget; card names don't come from prompts), skips lines
  marked `isMeta` and the `<local-command-caveat>` wording too. It and `session_history` read past a line that
  isn't valid UTF-8 (`session_history` now uses `domain/context::read_records`).
  - A conversation with only a `/clear` in it has no prompt, so it's titled by its id, as the title rule says. In
    the VM that's the four that showed the caveat.

## New ideas (2026-12-20)

### 36. Collapse and resize the Workspaces panel the way VS Code's sidebar works — ✅ done
Asked 2026-12-20 by Stephen, for Code and Threads.
- Today the title bar's Toggle panel button hides the left panel completely, in every view at once
  (`noir:panelCollapsed`), and its width is fixed.
- Wanted:
  - Drag the panel's edge to make it wider or narrower. Dragging it far enough left collapses it completely.
  - Collapsed, it must still be obvious there's a panel to bring back: a thin edge at the left that can be dragged
    out or clicked. No rail of buttons, which would be overkill.
  - A collapse control in the panel's own header. The title bar button stays.
  - The width is remembered. Code and Threads share the state, as today.
- Done 2026-12-20 (commit `d79b61a`, v1.5.0), in `app/shell/SidePanel` and `shared/navigation`:
  - The edge resizes the panel between 220 and 560 px (`noir:panelWidth`). Under 120 px it collapses; back out in
    the same drag it opens. A panel dragged shut reopens at the width it had before the drag, not the narrowest
    one it passed.
  - Collapsed, a 12 px edge with a `›` stays at the left: click it or drag it out.
  - `PanelLayout`'s header has a hide button. The title bar's toggle stays. Files shares the panel too.
  - Tested in the VM: widening, dragging shut and reopening by click (back at the earlier width), hiding from the
    header and dragging out from the edge, the same width in Threads, the title bar toggle, and the state
    surviving a reload.

### 37. Bug: the Workspaces list reorders while you use it — ✅ fixed
Found 2026-12-18 while testing #32. Projects sort by their latest activity, and the list sorts again whenever it's
read again (the window regaining focus, a transcript being written). A project with a busy card jumps above
another between two clicks, so a click lands on the wrong conversation: it happened twice in testing.
- Ideas: keep the order while the panel is in use and sort again only later, or sort pinned projects first and
  the rest by name. To decide with Stephen.
- Decided 2026-12-21 (Stephen): A–Z, pinned first. No custom order: it would mean storing positions, and that would be
  noir's own UI state (beside the pins in `state.json`), not part of `Project`, which is read from `~/.claude`.
- Fixed 2026-12-21 (commit `c2a9256`, v1.6.1): `panelWorkspaces` sorts by folder name (ignoring case, numbers in
  order, the full path breaking ties), pinned first; picked folders without history sort in with the rest. The
  backend's sort by recent activity is gone, with `Project.created_at`, which only served as its tie-breaker.
  Conversations inside a project stay newest first. Tested in the VM: demo-app stayed above noir across several
  refreshes while this session wrote to noir, and pinning noir put it first.

## New ideas (2026-12-22)

### 38. Conversation titles that say what the conversation is about
Asked 2026-12-22 by Stephen. Without a name of its own, a conversation is titled by its first prompt. Most of his
start "Hey, Claude.", so a workspace shows ten rows that all read "Hey, Claude.", and the narrow list only fits about
three words anyway.
- **Decided:** a conversation with no prompt yet (only a `/clear`, say) reads "No prompt yet" instead of its session id.
- **Options for the default title** (a name you give it still wins):
  1. **Claude Code's own title.** Claude Code writes `{"type":"ai-title","aiTitle":"…"}` records into the transcript,
     the title its `/resume` list shows ("Latest release availability"). noir would only read it: no model calls or
     network use of its own. In the VM it's in 4 of 17 transcripts, all interactive and from 2026-12-16 on; `claude -p`
     runs get none. Not known yet: whether it's taken from the first exchange only (so "Hey, Claude." gives
     something like "Greeting") or updated once the real task shows up. A test in a real card settles it.
  2. **The latest prompt instead of the first.** Always there and current, but it changes as you go and is often
     "yes, do it".
  3. **When and how big**, e.g. "Today 3:42 PM · 24 turns". Stable and distinct, but says nothing about the topic.
     Could be a small second piece beside the title instead.
- Recommended: 1, falling back to the first prompt, then "No prompt yet"; 1 + 3 if the card test shows Claude Code
  doesn't retitle past a greeting. To decide with Stephen after that test.
- **Card test, 2026-12-22** (Agent cards in demo-app, Claude Code 2.1.332):
  - "Hey, Claude." sent on its own: titled **"Greeting"** after the first reply. It stayed "Greeting" after a real
    task in the second turn, a third turn and exit. Claude Code titles from the first exchange only and rewrites
    that same title after later turns.
  - "Hey, Claude. I want to add a dark mode toggle…" in one message: titled **"Dark mode toggle in settings"**.
  - Claude Code also writes `{"type":"last-prompt","lastPrompt":"…"}` after each turn, so option 2 can read the
    latest prompt from the transcript as well.
  - So option 1 works when the greeting and the task share the first message (as in Stephen's conversations in the
    VM), and gives "Greeting" when the greeting is sent alone. To decide with Stephen.
- Also: a title can still show `<pasted_content id="…">` markup (a conversation that began with a paste). #24
  cleaned it out of transcripts but not out of titles. Goes away with whatever replaces the first-prompt title,
  except where the first prompt is still the fallback.
- The title rule lives in `domain/projects::first_prompt` (Workspaces, Threads, the history menu, the Dashboard and
  the floating widget) and `shared/lib/session::sessionTitle`.

### 39. Bug: links don't open in the browser from a card — ✅ fixed
Found 2026-12-22 by Stephen. Claude Code opens the browser itself in some flows, such as connecting an account
for an MCP server (Gmail's sign-in). In a noir card nothing opens, and no link opens in the browser at all.
- Also 2026-12-22 (Stephen): Ctrl+click on a link in a card does nothing. Wanted: Ctrl+click opens it in the browser,
  as in VS Code and Windows Terminal; a plain click doesn't, so selecting text still works.
- **Not reproduced yet.** Two likely parts, to check in the VM:
  - **Clicking a link in a card:** the cards' xterm (`features/agents/terminal/TerminalPane`) loads only the fit
    addon. There's no web-links addon for plain URLs and no `linkHandler` for the OSC 8 links Claude Code prints,
    so xterm's default (a `confirm` and `window.open`) runs, which in noir's WebView likely goes nowhere. noir
    already has `platform/shell::openUrl` (Tauri's shell open, `shell:allow-open`), which the transcript widgets use.
  - **Claude Code opening the browser itself:** it runs from its own process in the card's PTY, which inherits
    noir's environment (`commands/terminal.rs`). Why that fails there isn't known: check whether `start <url>`
    from a card's shell opens the browser, and what Claude Code runs to open one on Windows.
- Done when an MCP sign-in from a card opens the browser, and Ctrl+click on a URL in a card (a plain one or an OSC 8
  link) opens it too.
- **Ctrl+click: fixed** 2026-12-22 (commit `511f899`). `TerminalPane` loads `@xterm/addon-web-links` for plain URLs and sets
  xterm's `linkHandler` for OSC 8 links; both open through `openUrl`, only with Ctrl held. Tested in the VM: in a
  Terminal card, Ctrl+click opened a plain URL and an OSC 8 link three times each; plain clicks opened nothing and
  showed no confirm dialog.
- **Claude Code opening the browser itself: not reproduced in the VM.** On Windows it runs `rundll32 url,OpenURL <url>`
  (or `BROWSER` / its `browser` setting, when set). From a noir card, `rundll32 url,OpenURL https://example.com/`
  opened Edge in front, and `/mcp` › claude.ai Google Calendar › Authenticate opened claude.ai's "Finish connecting
  a connector?" page. Waiting on Stephen: how his Gmail sign-in went (from `/mcp`, or Claude replying with a link to
  click, which Ctrl+click now covers) and whether it was the installed noir.
- **Closed 2026-12-22 (v1.6.3).** Stephen: the sign-in started from `/mcp`, in the installed noir, and he thinks the
  browser didn't open in a plain terminal either, so the auto-open isn't noir's. When it doesn't open, Claude Code
  shows "Browser didn't open? Use the URL below to sign in" with the URL as a link; in the VM, Ctrl+click on it opened
  the sign-in page 4 times in 5 (the miss was the first click after the test script brought noir forward). If it
  never opens on his machine, check for a `BROWSER` env var or Claude Code's `browser` setting: Claude Code runs that
  instead of `rundll32` when either is set.

---

## Known rough edges (reference)
- A card's needs-you (amber) and your-turn (blue) highlights need noir's status hooks installed: Hooks › noir's
  hooks › Install. They're installed in the user scope, so they cover every project.
- Agent card = shell auto-running `claude`; exiting claude leaves a PowerShell prompt (by design).
- noir derives opcode (AGPL-3.0) — fine for personal use; matters only if distributed.
