# Noir architecture proposal

> **Status:** draft v0.2, pass 1 of 3 · 2026-12-09 · based on commit `1042c9f`
> Nothing here is implemented yet. Decisions **[D1]**–**[D11]** were accepted on 2026-12-09 (§6).
> The raw survey this draft is based on, with file:line references, is in [`architecture-survey/`](architecture-survey/). It's a snapshot and will go stale as the code changes.

**The three passes**

1. **This doc.** What's wrong today, the principles, the target structure, the decisions, and one view worked through end to end (Code).
2. **Every view and every backend module** mapped to the target, plus the migration order.
3. **A line-by-line code review**, done view by view against the agreed design, as part of the migration.

**Ground rule:** every feature stays, including opcode code that isn't wired up. Nothing is deleted without your call. Appendix B lists what's dead, so we can decide piece by piece later.

The only exception decided so far: `noir-web` and the frontend's web mode are removed ([D10]), because noir is local-only.

---

## 1. Summary

noir grew in two layers that never merged:

- **opcode's screens:** Agents, Usage, MCP, Commands, Settings. They're built around a headless `claude -p --output-format stream-json` model and a SQLite agent library.
- **noir's own screens:** Code, Workspaces, Threads, Files, Dashboard, the floating widget. They're built around interactive PTY cards and Claude Code hooks.

Neither layer has feature boundaries. Each screen fetches, stores, styles and reports errors in its own way. Screens talk to each other through window events and localStorage, and the backend contract is a 1,600-line object with a fallback that hides every error.

**Proposal:**

1. **Views compose features.** A *view* is one top-nav screen, and its file reads like a table of contents for that screen. A *feature* is a domain (agents, workspaces, MCP, …) that owns its components, state and data access. Both sit on a shared UI kit and one *platform* layer, the only code that touches Tauri.
2. **One home per kind of state.** Backend data goes through a query cache. App state goes in small persisted stores. Local UI state stays in components. No window events and no ad hoc localStorage.
3. **One typed backend contract.** It's generated from Rust and returns structured errors. The backend is split into thin commands over plain, testable services, with shared infrastructure for paths, `settings.json` writes and process spawning.
4. **Guardrails keep it that way:** lint rules for the dependency direction, a formatter, frontend tests and Rust tests.
5. **Migrate incrementally:** backend first, then one view at a time, with the app working after every commit.

**The survey also found six serious defects (Appendix A, A1–A6):**

- Settings › Save and Settings › Hooks › Save can drop data from your real `~/.claude/settings.json`. Hooks › Save also removes noir's own status hook.
- The Files editor can overwrite a file with an error message.
- A crash in any lazy-loaded view kills every running agent.
- The installer ships an unauthenticated network server.
- The API layer replaces every backend error with an unrelated one.

I recommend fixing these before the rewrite starts **[D11]**.

---

## 2. What noir is made of

The architecture should follow the real domains, not the current file layout.

| Domain | What it is | Source of truth today | Where it shows up |
|---|---|---|---|
| **Live agents** | PTY sessions running `claude`, their layout, rename and screenshot actions | localStorage (`noir:agents`, `noir:mosaic`) plus the backend PTY registry | Code |
| **Live status** | Hook events and a transcript scan produce needs-you, notifications and the tray badge | Backend `StatusState` (memory) | Card dots, Dashboard, floating widget, tray |
| **Workspaces** | `~/.claude/projects` plus picked folders, pins, missing-folder detection | `~/.claude` plus localStorage | Left panel, Workspaces |
| **History** | Session transcripts | `~/.claude/projects/*.jsonl` | Threads |
| **Claude config** | `settings.json` (permissions, env), hooks, MCP servers, slash commands, CLAUDE.md and other files | `~/.claude`, project `.claude/` | Settings, MCP, Commands, Files |
| **Saved agents** (opcode) | Agent templates and headless runs | `agents.db` (SQLite) | Agents |
| **Usage** | Token and cost aggregation | `~/.claude/projects/*.jsonl` | Usage |
| **App preferences** | Theme, notifications, tray, startup intro, proxy, Claude binary path | Split across localStorage, SQLite `app_settings` and Rust memory | Settings *and* Dashboard |
| **Shell** | Main window, titlebar and nav, tray, floating window | n/a | Everywhere |

There are two ways of running Claude in the codebase:

- **noir's interactive PTY cards**, used everywhere that matters.
- **opcode's headless stream-json runs**, which only the saved-agent runner uses (and it can't currently start, see A7). The plumbing still costs a lot: about 34 backend commands, an output cache, ToolWidgets (3,000 lines), StreamMessage and so on.

The architecture keeps both, but isolates the headless model inside the saved-agents feature.

---

## 3. Diagnosis: the pitfalls we're in

### 3.1 By the numbers

| | Frontend (`src/`) | Backend (`src-tauri/src/`) |
|---|---|---|
| Size | 122 files, ~34.2k lines | 20 files, ~10.7k lines |
| Live | 76 files, ~24.0k lines reachable from `main.tsx` | 63 of 97 commands used by the live UI |
| Dead or unwired | 45 files, ~10.2k lines unreachable; ~1.1k more lines of unused declarations in live files; ~3.2k lines live but inert | 32 commands called only by dead code, 2 never referenced; ~1.7k lines of helpers behind them |
| Tests | none | 31 unit tests, all on project-path resolution |
| Lint / format | `tsc` only | `cargo check` only |

### 3.2 Pitfalls

**P1. A flat `components/` folder with no feature boundaries.**
- 60 files sit side by side, with noir and opcode code interleaved.
- The only way to see what a view is made of is to read imports.
- Six files are over 900 lines: ToolWidgets (3,000), Settings (1,022), AgentExecution (999), StorageTab (955), HooksEditor (930), plus the dead FloatingPromptInput (1,333).

**P2. Navigation is defined in four places.**
- `NoirTitlebar.tsx:23-57` holds the `Destination` type, `DESTS_WITH_PANEL` and the `PRIMARY`/`TOOLS` arrays.
- `NoirShell.tsx:13-27` holds the lazy imports, and `NoirShell.tsx:169-248` a conditional chain.
- Adding or moving a view means editing all four, and routing config lives inside a presentational component.

**P3. The shell is a god component.** `NoirShell` holds:
- seven pieces of app-wide state;
- three copies of localStorage persistence;
- the workspace and session domain actions;
- a Tauri listener;
- a fake `Project` it builds from a `Session` (`NoirShell.tsx:36-156, 217-225`).

**P4. Five ways for components to talk, and no rule for which to use.**
- The five ways:
  - **Props.**
  - **Window `CustomEvent`s:** four live ones (`noir:open-agent`, `noir:focus-agent`, `noir:prefs`, `noir:projects-changed`).
  - **localStorage:** 17 keys.
  - **React contexts:** Theme, Tab, OutputCache, AgentCtx.
  - **Tauri events.**
- zustand is installed and unused.
- `NoirShell` renders `AgentGrid` directly but drives it through global window events. Payload fields are silently ignored (`name` in `noir:open-agent`).

**P5. The same data lives in several places.**
- **Prefs have 4 copies:** localStorage, Dashboard state, AgentGrid state and Rust memory. Rust runs on defaults until the shell mounts.
- **Theme and startup-intro settings have 3 copies:** context, a localStorage mirror and SQLite. The mirror wins, so editing or resetting SQLite does nothing.
- **Session statuses are fetched twice**, independently, by Dashboard and the floating widget. The `SessionStatus` type is declared twice too.
- **The home directory is fetched twice.** The project list is fetched once per hook instance.

**P6. There's no real IPC boundary.**
- **`api.ts`:** 1,596 lines, 82 methods in one object, four different error-handling styles.
- **Bypasses:** 20 direct `invoke()` calls in 10 files. Every noir-native command skips `api.ts`.
- **`apiAdapter.apiCall` hides every Rust error:** on any failure it retries as an HTTP request (A6), and it logs every call's parameters, including file contents.
- **Unused wrappers:** 33 of the 82 wrappers have no live caller.
- **Type drift:** `AgentRun` vs `AgentRunWithMetrics`, `Agent` missing fields, `getClaudeSettings` unwrapping a `.data` field that doesn't exist.
- **Event names are untyped strings** on both sides.

**P7. Components do everything.**
- `AgentGrid` has eight jobs (§7). `TerminalPane` is one 100-line effect.
- `Settings` pulls child state out through refs. `HooksEditor` and `StreamMessage` mix parsing, state and rendering.
- **Pure logic is buried in components:** layout-tree maths, transcript parsing, settings and hook serialization. So it can't be tested, and the serialization code is exactly where the data-loss defects are (A1, A2).

**P8. Every screen invents its own data loading.**
- There are seven different patterns, with no shared loading, error or empty handling.
- **Errors usually become `[]`,** so a failure looks like "no data" (useLiveProjects, ThreadView, the file tree, the session lists).
- **No cancellation or stale-response guards:** ThreadView, FileEditorMain and Usage can render the wrong data.
- The existing `useApiCall` and `useLoadingState` hooks are unused.

**P9. Two UI generations and no shared kit.**
- **opcode screens:** `text-heading-1`, `p-6`, framer-motion, toasts, back buttons.
- **noir screens:** compact `text-sm`, no motion, hand-rolled controls.
- **Copied blocks:**

  | What | Copies |
  |---|---|
  | View-header markup | 9 |
  | Error banner | 9 |
  | Toast state + container | 5 |
  | Delete-confirm dialog | 3 |
  | Env-var editor | 2 |
  | Pagination | 4 different ways |
- shadcn primitives exist (`switch`, `badge`, `input`, `tooltip`), but noir screens hand-roll them. `cn()` is never used.

**P10. Theme tokens aren't enforced.**
- There are no `success` or `warning` tokens, so every status colour is a raw palette class:
  - 291 such classes across opcode screens, 203 of them in ToolWidgets;
  - noir screens use `bg-white/5` hovers, which are invisible in the light themes.
- Status-dot colour rules differ in three places.
- The terminal, the code editor and the floating widget ignore the theme.
- The CLAUDE.md rule against hardcoded colours exists but nothing checks it.

**P11. opcode leftovers are still running.**
- `TabContext` persists tabs nobody can see.
- `OutputCacheProvider` polls the backend every 3 s for a dead viewer.
- `resourceMonitor` runs a timer in both windows.
- A ~2.2k-line no-op analytics layer still has live call sites.
- macOS branches, a web-mode adapter, and the `noir-web.exe` server that the installer ships (A5).

**P12. The backend has no layering.**
- **Startup is tangled:**
  - The `main.rs` setup closure is about 190 lines: the DB is initialised twice, proxy SQL is inline, and the tray is built inline.
  - `lib.rs` declares a second, unused module tree.
- **Domain modules are oversized:** `claude.rs` (2,671 lines) spans six domains, and `agents.rs` is 1,863 lines.
- **No error type:** `Result<_, String>` everywhere.
- **Duplicated helpers:**
  - Home and `~/.claude` lookups in about 20 places.
  - The `agents.db` path in 4.
  - `settings.json` read-modify-write in 5 places, with no merge rules or atomic write. Two of those are A1 and A2.
- **Main-thread blocking:**
  - Sync commands do heavy file IO on the main thread (usage, status scans).
  - Async commands do blocking IO inline.
- **Inconsistencies:**
  - "Agent" means two unrelated things: saved agents vs live cards.
  - Command naming is mixed.
  - Every window can call all 97 commands.
- **Unix assumptions run on Windows:** PATH is split on `:` (A16).

**P13. No guardrails.**
- **No ESLint,** although the code contains `eslint-disable` comments.
- **No formatter,** so quote styles are mixed.
- **No frontend tests.**
- **Two lockfiles:** `bun.lockb` and `package-lock.json`.
- **Unused dependencies** on both sides.

---

## 4. Principles

1. **Views compose, features own.** A view wires features together and decides the layout. A feature owns a domain's components, state and data access.
2. **Dependencies point one way:** `app → views → features → shared, platform`. Features don't import each other. When two features need the same thing, it moves down to `shared/`, or the view wires them together.
3. **One home per kind of state** ([D3]).
4. **The backend owns anything on disk.** The frontend caches backend data; it never keeps its own mirror.
5. **One door to the backend.** Only `platform/` calls `invoke` or `listen`. Every command, event and error is typed.
6. **Logic lives in plain functions and hooks; components render.** Anything that transforms data gets a unit test.
7. **Failures are visible.** No silent `[]`. Every query has loading, error and empty states. Background failures go through `logError`.
8. **One UI kit, semantic tokens only.**
9. **Small files with one job each.** Guideline: about 250 lines per component. Split before that.
10. **Windows-only and local-only.** No web mode, no network listeners, no macOS branches in new code.
11. **Rules are enforced by tools:** types, lint, tests. Not by memory.

---

## 5. Target architecture

### 5.1 Frontend

```
src/
  app/                         bootstrap + shell; imports views and features, nothing imports it
    main.tsx                   entry: main window vs floating window
    App.tsx                    providers: QueryClient, theme, toaster
    shell/                     Shell, Titlebar, NavBar, ViewHost (Suspense + ErrorBoundary per view)
    navigation.ts              view registry (the single source of truth for the nav)
    subscriptions.ts           starts app-wide backend subscriptions once (tray, attention, status)
  views/                       one folder per top-nav screen; composition and wiring only
    code/  threads/  workspaces/  dashboard/  files/
    usage/  mcp/  commands/  saved-agents/  settings/
  floating/                    the floating widget window (a second, tiny app)
  features/                    domains; each owns components, hooks, state and queries
    agents/                    live PTY cards: store, layout, grid, card, terminal
    status/                    session-status feed (Dashboard, floating widget)
    workspaces/                projects, picked folders, pins, the workspace panel
    sessions/                  transcript parsing + thread rendering
    claude-files/              ~/.claude file tree + editor
    claude-settings/           settings.json editor (permissions, env, advanced)
    hooks/                     Claude hooks editor + noir status-hook install (one owner of "hooks")
    mcp/  slash-commands/  usage/
    saved-agents/              opcode agent library, headless runner, stream renderer (ToolWidgets)
    app-settings/              theme, notifications, tray, startup intro, proxy, storage, claude binary
  shared/
    ui/                        shadcn primitives (today's components/ui)
    components/                app patterns: ViewLayout, PanelLayout, EmptyState, ErrorState,
                               LoadingState, ConfirmDialog, StatusDot, KeyValueEditor, Pagination
    hooks/                     generic hooks (useDebounce, …)
    lib/                       pure helpers: paths, formatting, cn
    theme/                     tokens, ThemeProvider, terminal + syntax themes
    navigation.ts              ViewId type + tiny nav store (go(viewId)), usable by views
  platform/                    the only code that touches Tauri
    ipc/                       generated bindings + per-domain wrappers ([D5])
    events.ts                  typed subscribe helpers
    storage.ts                 versioned, validated localStorage
    window.ts                  window controls, dialogs, floating window
```

**Inside a feature:**

```
features/<name>/
  index.ts             public API; the only path other code may import
  model.ts             types + pure functions (unit-tested)
  <name>.queries.ts    backend reads and mutations (query hooks), if any
  <name>.store.ts      client state (zustand), if any
  hooks/               useX: wire components to queries/stores
  components/          one component per file; presentational below the top level
  *.test.ts(x)
```

**A view is short and explicit:**

```tsx
// views/threads/ThreadsView.tsx (illustrative)
export function ThreadsView() {
  const openAgent = useAgentActions().open;
  const selected = useSelectedSession();
  return (
    <ViewLayout panel={<WorkspacePanel onOpenSession={selectSession} />}>
      <ThreadTranscript
        session={selected}
        onResume={(s) => { openAgent({ cwd: s.projectPath, initCommand: resumeCommand(s.id) }); go("code"); }}
      />
    </ViewLayout>
  );
}
```

**The view registry replaces the four nav definitions:**

```ts
// app/navigation.ts (illustrative)
export const VIEWS: ViewDef[] = [
  { id: "workspaces", label: "Workspaces", icon: Folders, group: "primary", component: lazy(() => import("@/views/workspaces")) },
  { id: "code", label: "Code", icon: SquareTerminal, group: "primary", keepAlive: true, component: CodeView },
  // …
];
```

The shell renders the nav from `VIEWS`. Each view renders inside its own `Suspense` and error boundary, so one broken view can't take down the agents (fixes A4). `keepAlive` keeps Code mounted while you're elsewhere.

**Dependency rules (enforced by lint, [D7]):**

| Layer | May import |
|---|---|
| `app/` | everything |
| `views/` | `features/*/index`, `shared/`, `platform/` (rarely; prefer feature hooks) |
| `features/x/` | its own files, `shared/`, `platform/`. **Not** other features |
| `shared/` | `shared/` only (and `platform/` for `shared/theme`) |
| `platform/` | Tauri packages only |

### 5.2 Backend

```
src-tauri/src/
  main.rs                fn main() { noir_lib::run() }
  lib.rs                 builder: plugins, managed state, command registration
  app/                   setup.rs, tray.rs, window.rs (square corners, minimize/close-to-tray), state.rs
  error.rs               AppError (thiserror + Serialize): { kind, message } to the frontend
  events.rs              every event name + payload type in one place
  infra/
    paths.rs             home, ~/.claude, ~/.noir, agents.db: one implementation each
    settings_file.rs     the only way to touch ~/.claude/settings.json: merge, never drop unknown keys,
                         atomic write, backup, lock
    process.rs           spawn with CREATE_NO_WINDOW, kill, liveness (Windows only)
    db.rs                one SQLite connection + migrations, run once
    jsonl.rs             shared transcript reading
  domain/                plain Rust: no tauri types, unit-tested with tempdirs
    terminal/  status/  projects/  sessions/  claude_settings/  hooks/  mcp/
    slash_commands/  usage/  saved_agents/  app_settings/  claude_binary/  screenshot/
  commands/              thin #[tauri::command] adapters: parse args, call domain, map AppError
    <one file per domain, mirroring domain/>
  web_server/            quarantined (see [D10]); not part of the desktop build
```

**Rules:**

- **Commands are thin.** File, process and DB work runs off the main thread: async commands use `spawn_blocking`, and sync commands do no IO.
- **One owner per file on disk.** Every write to `settings.json` goes through `infra/settings_file`.
- **Streams use Tauri channels; broadcasts use events.**
  - Terminal output moves from the global `terminal:data` event to a per-terminal `Channel` passed to `terminal_create`.
  - That gives ordered, per-card delivery: no client-side filtering of every chunk, and no listener-leak race (A12).
  - Status, attention and tray stay as events.
- **Naming:** `<domain>_<verb>` for commands (`projects_list`, `terminal_create`, `mcp_add`), and `domain:event` for events (`agent:attention`).
- **Restrict commands per window.** The floating window gets only what it uses (statuses, window toggle), via Tauri capabilities.

### 5.3 The contract between them

| Kind | Used for | Mechanism |
|---|---|---|
| Command | Request/response (list projects, save settings) | Generated typed function, returns `Result<T, AppError>` |
| Channel | A stream owned by one caller (terminal output, a headless run's output) | `Channel<T>` argument on the command |
| Event | Broadcast state changes (status, attention, session link, tray) | Typed `subscribe(event, handler)` in `platform/events.ts` |

---

## 6. Decisions to confirm

Each decision lists the options, the trade-offs and the recommendation.

**Decision log:**

| | Decision | Status |
|---|---|---|
| D1–D9 | The recommended option in each section below | Accepted 2026-12-09 |
| D8, terminal theming | Option 2: the terminal stays dark on purpose; the code editor and floating widget follow the app theme | Accepted 2026-12-09 (with D8) |
| D10 | Remove `noir-web` and the frontend's web mode | Accepted 2026-12-09 |
| D11 | Fix A1–A6 now, as separate commits, before the rewrite | Accepted 2026-12-09 · done: A1–A6 fixed |

### [D1] Vocabulary

We need shared words before anything else. They'll appear in folder names, docs and commit scopes.

| Term | Meaning | Today's word |
|---|---|---|
| **View** | One top-nav screen | "destination", "tab", "mode" |
| **Panel** | The contextual left side panel of a view | "sidebar", "rail" |
| **Feature** | A domain slice with its own state, data and components | none |
| **Pattern** | An app-level shared component (ViewLayout, EmptyState) | none |
| **Primitive** | A shadcn building block (Button, Dialog) | "ui" |
| **Agent / card** | A live PTY session in the Code view | "agent", "card", "terminal" |
| **Saved agent** | opcode's SQLite agent template, plus its runs | "agent", "CC agent" |

- **Alternatives for "view":** *page* (web-ish), *screen* (fine), *section* (vague). I recommend **view**: it's short and common in desktop apps.
- **The "agent" split matters most.** Right now both the UI and the backend use "agent" for two unrelated things (`register_agents` vs `list_agents`).

### [D2] Folder structure

- **A. Layer folders** (roughly today: `components/`, `hooks/`, `stores/`, `lib/`).
  - Simple.
  - But a view's contents are only discoverable by reading imports, and unrelated code mixes freely. This is P1.
- **B. View folders only** (`views/<view>/` holds everything for that view, plus `shared/`).
  - Very clear per view.
  - But domains used by several views don't fit: workspaces are used by Code, Threads and Workspaces, and status by Dashboard, floating and cards. They'd drift into `shared/` or be duplicated.
  - Moving a feature to another view means moving its code. You said the layout will change, so this costs us repeatedly.
- **C. Views plus features (recommended).**
  - Views are thin, so you open `views/code/` and see exactly what the Code screen is made of.
  - Features hold the substance. Rearranging the nav touches only `views/` and the registry, never the features.
  - Costs: one more concept, and a lint rule to keep the layers honest.

**Sub-decision:** may features import each other?

- **Recommended: no.** Views wire features together. This keeps features independent and movable.
- If that proves too strict in practice, we can relax it to "only through `index.ts`, and no cycles".

### [D3] State: one rule per kind

| Kind of state | Examples | Home | Today |
|---|---|---|---|
| **Backend data** (on disk, owned by Rust) | projects, sessions, MCP servers, usage, saved agents, statuses | **Query cache** ([D4]) | ad hoc `useEffect` + `useState`, copies per component |
| **App state** (shared across views, client-owned) | open cards and their layout, selected workspace, picked folders, pins, nav, panel collapsed | **zustand store per feature**, persisted where needed | NoirShell `useState`, AgentGrid `useState`, 15 hand-written localStorage blocks |
| **Local UI state** | an expanded row, an input value, an open dialog | `useState` in the component | same (fine) |
| **Preferences** (noir's notify, tray, card highlight; theme; intro) | | **Backend-owned** (one file or table), read through the query cache | 3–4 copies each (P5) |

**Rules that come with it:**

- **No window `CustomEvent`s.** Cross-feature actions become store actions called by views: `agents.open({cwd, initCommand})`, `go("code")`. These are typed, searchable and testable.
- **Backend events are subscribed once,** in `app/subscriptions.ts` or a feature's `subscribe()`. They write into a store or the query cache. Components never call `listen` themselves.
- **React context is only for subtree-scoped state** (for example a card's mosaic window) **and for providers.** Never for app-wide state.
- **localStorage only through `platform/storage.ts`:** versioned keys, validated on load (zod is already a dependency), with migrations.
  - Existing keys (`noir:agents`, `noir:mosaic`, …) are migrated, not dropped. Your open cards survive the refactor.

**Why zustand rather than Context + `useReducer` or Jotai:**

- It's already a dependency.
- Its `persist` middleware replaces the hand-written localStorage code.
- Stores are readable outside React, which Tauri event handlers and the tray need.
- Selectors stop one change from re-rendering the whole grid.
- **Jotai** (atoms) is equally capable but less familiar for "a store per feature".
- **Context + `useReducer`** re-renders every consumer on each change. It's fine for small trees, poor for the agent grid.

**Why prefs move to the backend:**

- Rust already acts on them: notifications and the tray.
- Today it runs on defaults until the main window mounts, and the floating window never sends them (A17).
- With one owner, the four copies become one.

### [D4] Data fetching

- **A. Keep `useEffect` + `api.*`, standardised with a small in-house hook.**
  - No new dependency.
  - But we'd have to rebuild caching, deduplication, cancellation, polling, refetch on window focus and invalidation ourselves. That's half the bugs in P8.
- **B. TanStack Query (recommended).** It's about 13 kB gzipped and works with any async function, including `invoke`. Concretely, it gives us:
  - **Loading, error and empty states** on every query. That fixes the "error shows up as empty" problem.
  - **Deduplication and a shared cache.** The project list, home directory and statuses are fetched once and shared by every consumer.
  - **Stale-response protection.** That fixes the ThreadView, Files and Usage races.
  - **Built-in polling and focus refetch.** `refetchInterval` and `refetchOnWindowFocus` replace `useLiveProjects`' timer and listener.
  - **Invalidation after mutations.** That replaces the `noir:projects-changed` event.
  - **A place for backend push events:** they update the cache with `setQueryData`.
  - Cost: one dependency and one concept to learn.
- **C. Put backend data in zustand stores** (what opcode's unused example stores do). This mixes backend data with client state and reinvents caching. Not recommended.

### [D5] The backend contract

- **A. Hand-written wrappers, split by domain** (`platform/ipc/projects.ts`, …).
  - Simple, no build step.
  - Types are still maintained twice, in Rust and TS. We already have three drift bugs.
- **B. Generate the TS bindings from Rust (recommended).**
  - `tauri-specta` generates typed command functions, event types and every payload struct from the Rust code.
  - Rust is the single source of truth, drift becomes a compile error, and renaming commands to the new convention becomes cheap.
  - Costs: an attribute on each command and struct, a generation step in `npm run check`, and a dependency on `tauri-specta`'s Tauri 2 support.
  - Fallback if `tauri-specta` isn't solid enough: `ts-rs` generates only the types, and we keep thin hand-written command wrappers.

**Recommendation:** B. Start with a spike on one domain (terminal) to confirm the tooling before converting everything.

**Either way:**

- Remove the web-mode fallback from the desktop path, so real Rust errors reach the UI (A6).
- Introduce `AppError` on the Rust side, so the frontend gets `{kind, message}` instead of arbitrary strings.

### [D6] Tests

**Frontend: Vitest + Testing Library + Tauri's `mockIPC` (recommended).**

- Vitest reuses `vite.config.ts` with no extra setup.
- `@tauri-apps/api/mocks` fakes the backend, so hooks and components can be tested without running the app.
- **What we test:**
  - **Pure functions:** layout tree, path helpers, transcript parsing, settings and hook serialization. These are the A1 and A2 bugs.
  - **Store actions.**
  - **Query hooks** against mocked IPC.
  - **A handful of component tests** for critical flows: open a card, resume a session, save settings.
- **What we don't do:** snapshot tests or coverage targets.

**Backend: unit tests on `domain/` with temp dirs** (`tempfile` is already a dependency).

- The `settings.json` merge is the first candidate: a test that "unknown keys survive a save" would have caught A1 and A2.

**End-to-end:** WebDriver via `tauri-driver` works on Windows, but I recommend deferring it. Until then, keep a written manual smoke checklist and run it in the VM after each migration step.

### [D7] Guardrails

- **ESLint** (flat config):
  - `typescript-eslint` and `react-hooks`, so the existing `eslint-disable` comments finally mean something.
  - A boundaries rule (`eslint-plugin-boundaries` or `import/no-restricted-paths`) for the table in §5.1.
  - A rule that bans raw palette colours (`bg-white/*`, `text-green-500`, hex) outside `shared/theme`.
- **Prettier** for formatting. This settles the mixed quote and indent styles in one commit, kept separate from logic changes.
- **Rust:** `rustfmt` + `clippy`, with warnings as errors once the existing warnings are cleaned up.
- **One lockfile:** CLAUDE.md says npm, so `bun.lockb` goes.
- **`npm run check`** grows to: `tsc` + lint + `vitest run` + `cargo check` + `cargo test`.

Rules start as *warnings* during migration and become *errors* once each area is migrated.

### [D8] UI kit and styling

**One set of patterns in `shared/components`, used by every view:**

| Pattern | Replaces |
|---|---|
| `ViewLayout` | 9 header copies + scroll containers + back buttons |
| `PanelLayout` | 2 left-panel shells |
| `EmptyState` / `ErrorState` / `LoadingState` | ~20 hand-rolled variants |
| `ConfirmDialog` | 3 delete dialogs + `window.confirm` / `alert` |
| One toast API | 5 toast state copies, 2 stacked containers |
| `StatusDot` | 3 different colour rules |
| `KeyValueEditor` | 2 env editors |
| `Pagination` | 4 ways of paginating |

**Tokens:**

- Add semantic `success`, `warning` and `info` tokens next to `destructive`, so status colours follow the theme.
- Hovers use `accent`, not `bg-white/x`.

**Sub-decisions:**

- **Typography.**
  - Option 1: keep opcode's scale (`text-heading-1`, `text-body-small`, …), defined in `styles.css`.
  - Option 2: plain Tailwind sizes.
  - Recommendation: opcode's named scale, applied everywhere, because names carry intent.
- **Motion.** framer-motion is used 112 times on opcode screens and never on noir's.
  - Option 1: motion only inside shared primitives (dialog, toast, panel).
  - Option 2: keep it per screen.
  - Recommendation: Option 1, for a calmer and consistent feel.
- **Terminal, code editor and floating widget theming.** Today all three stay dark in every theme.
  - Option 1: follow the app theme.
  - Option 2: keep the terminal always dark on purpose, but make the editor and widget follow the theme.
  - This is your call; I'd lean to Option 2.
- **Density.** noir's compact rows vs opcode's roomy cards.
  - Recommendation: noir's compact density everywhere, since it's a power-user tool.

### [D9] Backend conventions

The structure in §5.2, plus:

- **Commands:**
  - Async by default, with blocking work in `spawn_blocking`.
  - Sync only for trivial in-memory work.
  - Every command returns `Result<T, AppError>`.
- **No `cfg!(not(windows))` branches in new code.** Existing macOS and Linux branches get removed as each module is migrated (non-Windows is a settled won't-do).
- **Startup must never panic on user data:**
  - A corrupt `agents.db` should show an error in the UI, not abort launch.
  - DB init runs once.
- **Register only the plugins we use.** Today `global-shortcut` and `process` are registered but unused, while `fs`, `http` and `clipboard-manager` are dependencies with permissions but never initialised.

### [D10] `noir-web` and web mode: remove

**What it is.** It isn't a hosted service.

- `noir-web.exe` is a second program, inherited from opcode, that the installer puts next to `noir.exe`.
- If someone starts it, it runs a web server on your PC so a phone or browser could use noir remotely:
  - port 8080, open to the whole local network, no password, any origin allowed;
  - it serves your `~/.claude` history;
  - it can start `claude … --dangerously-skip-permissions` in a folder the client chooses.
- `noir.exe` never starts it.
- Its frontend half is `apiAdapter`'s "web mode". That fallback is also what masks every backend error (A6).

**Decision (2026-12-09):** remove it.

- noir works only with local Claude sessions and runs no servers.
- This is a deliberate exception to the keep-everything rule.

**What goes:**

- **Backend:** `web_server.rs`, `web_main.rs` and the `noir-web` `[[bin]]`.
- **Crates only it uses:** axum, tower-http, clap, futures-util, uuid. Each gets confirmed unused before it's dropped.
- **Frontend web mode:**
  - `apiAdapter`'s REST and WebSocket fallback, so the API layer calls Tauri directly;
  - `lib/tauriEvents*`.
- **`tauri-plugin-http`,** never initialised, plus its permissions in `capabilities/default.json`.

**When:** together with the A5/A6 fixes if [D11] goes ahead. Otherwise it's the first step of Phase 1.

### [D11] Fix the serious defects now, or during the rewrite?

A1–A6 (Appendix A) touch your real `~/.claude`, your running agents, or your network. Each fix is small and local.

- **Recommendation:** fix them now as separate commits, before the rewrite, each with a test where possible.
- The rewrite will take a while, and these shouldn't wait for it.
- The rest of Appendix A gets folded into the pass-3 review of each view.

---

## 7. Worked example: the Code view

### 7.1 Today

The Code view is `NoirShell` (state, events) → `AgentGrid.tsx` (594 lines) → `TerminalPane.tsx` (185 lines), plus `WorkspaceSidebar.tsx` (369 lines) in the panel.

**What `AgentGrid.tsx` contains:**

| Lines | Responsibility |
|---|---|
| 30–59 | Agent type, name list, `baseName` helper |
| 61–103 | Pure layout-tree maths (`addLeaf`, `removeLeaf`, `reconcileTree`) |
| 105–123, 345–368 | localStorage load/save for agents and layout |
| 127–145 | A context for tile chrome |
| 152–248 | Card header: status dot, inline rename, drag wiring, actions |
| 262–295 | Terminal portal and DOM reparenting (the "PTY never restarts" trick) + footer |
| 339–343 | Home-directory fetch (races card creation, see §7.4) |
| 357–368 | `register_agents` sync with the backend |
| 376–407 | Actions, including the screenshot flow |
| 409–460 | 5 listeners: 2 Tauri, 3 window events |
| 505–548 | Toolbar and two empty states |
| 551–587 | Mosaic, terminal layer, fullscreen overlay |

**How other screens reach it:** only through window events, sent from `NoirShell` on their behalf:

- `noir:open-agent` from the sidebar and Threads;
- `noir:focus-agent` from Dashboard and the tray;
- `noir:prefs` from Dashboard.

### 7.2 Target

```
views/code/CodeView.tsx                 the whole screen, ~30 lines:
                                          <ViewLayout panel={<WorkspacePanel …/>}>
                                            <AgentGrid cwd={selectedWorkspace} onPickFolder={…}/>
                                          </ViewLayout>
features/agents/
  index.ts                              AgentGrid, useAgentActions, subscribeAgents
  model.ts                              Agent type, nextAgentName(), resumeCommand(id)
  layout.ts                             addLeaf / removeLeaf / reconcile (pure)        + layout.test.ts
  agents.store.ts                       agents, layout, fullscreen, attention;
                                        open / close / rename / setSession / setAttention / focus;
                                        persisted via platform/storage (migrates noir:agents, noir:mosaic)
                                                                                     + agents.store.test.ts
  agents.subscriptions.ts               agent:attention, agent:session → store;
                                        syncs open cards to the backend (register_agents)
  hooks/useSnip.ts                      capture → type path into the card → transient note
  components/
    AgentGrid.tsx                       composition: toolbar | empty state | mosaic + terminal layer + overlay
    AgentGridToolbar.tsx
    AgentGridEmpty.tsx
    AgentTile.tsx                       MosaicWindow + header + body slot
    AgentCardHeader.tsx                 presentational: StatusDot, name, actions
    AgentCardFooter.tsx
    InlineRename.tsx
    TerminalLayer.tsx                   the portal/reparenting trick, isolated and documented
    FullscreenOverlay.tsx
  terminal/
    TerminalPane.tsx                    renders the container, uses useXterm
    useXterm.ts                         xterm lifecycle, fit (skipped while hidden), resize
    clipboard.ts                        Ctrl+Shift+C/V handler (pure)                + clipboard.test.ts
platform/ipc/terminal.ts                create(id, opts, channel) / write / resize / close (generated)
shared/components/StatusDot.tsx         one colour rule, used by cards, Dashboard and the floating widget
```

### 7.3 How the flows change

| Flow | Today | Target |
|---|---|---|
| Double-click a workspace | Sidebar → NoirShell callback → `window.dispatchEvent("noir:open-agent")` → AgentGrid listener | CodeView passes `onOpenTerminal={(p) => openAgent({cwd: p.path})}` to `WorkspacePanel` |
| Resume a thread in a card | ThreadView → NoirShell builds a fake `Project` → window event | ThreadsView: `openAgent({cwd, initCommand: resumeCommand(id)}); go("code")` |
| Tray "go to a waiting agent" | Tauri event → NoirShell → window event → AgentGrid | `app/subscriptions.ts`: `go("code"); agents.focus(agentId)` |
| Needs-you highlight | Each AgentGrid instance listens; the pref arrives via a window event | `agents.subscriptions` writes the store; the card reads `attention[id]` and the `cardHighlight` pref from the prefs query |
| Terminal output | Every pane listens to every `terminal:data` chunk and filters by id | Each pane owns a `Channel` passed to `terminal_create` |

### 7.4 What this fixes along the way

- A per-view error boundary means a crash elsewhere can't kill running agents (A4).
- Channels remove the listener-leak race and the per-chunk filtering (A12).
- Closing a card cleans up its container, its tile node and its attention entry (today all three leak).
- The card's working directory is resolved when the card is created, not passed later as a prop (fixes the home-directory race).
- The name counter has one implementation (today `add` and open-agent are off by one from each other).
- `bg-white/5` buttons become `Button` primitives with theme tokens, so they show in the light theme.

### 7.5 Tests that come with it

- `layout.test.ts`: add, remove and reconcile keep structure and never lose a card.
- `agents.store.test.ts`:
  - `open` creates a card in the right working directory;
  - `setSession` rewrites the relaunch command to `claude --resume <id>`;
  - `close` cleans up;
  - persistence migrates the old `noir:agents` shape.
- `clipboard.test.ts`: key handling.
- With `mockIPC`: opening a card calls `terminal_create` with the agent id and the working directory.

---

## 8. Migration approach

Pass 2 will give the exact order. These are the mechanics I propose.

**Phase 0: guardrails.**
- Add ESLint, Prettier, Vitest and Rust lint, with rules as warnings.
- Remove one lockfile.
- Apply the formatter in a single commit.
- No behaviour change.

**Phase 1: backend, first.**
- **Why first:** it's the smaller codebase (10.7k vs 34k lines), the compiler catches breakage, and the generated contract unblocks the frontend platform layer.
- **Order of work:**
  1. `error.rs`, then `infra/`.
  2. Split `claude.rs` and `agents.rs` into `domain/` + `commands/`.
  3. The `settings_file` service.
  4. Generate the bindings.
  5. Rename commands to the new convention.

**Phase 2: frontend platform and shell.**
- `platform/ipc` on the generated bindings, without the web fallback.
- `platform/storage` with key migrations.
- The QueryClient.
- The view registry and per-view error boundaries.
- The `shared/` patterns.

**Phase 3: views, one at a time.**
- For each view: move its features into place, review every line against this doc (pass 3), and write its tests.
- Order to be set in pass 2. Likely small and noir-native views first (Workspaces, Threads, Dashboard), then Code, then the opcode views.

**Each step is done when:**
1. `npm run check` passes: types, lint for the migrated area, tests, cargo check and test.
2. `npm run build` succeeds.
3. The VM smoke checklist passes for the affected views.
4. One conventional commit is made per step.
5. `BACKLOG.md` is updated.

---

## 9. Navigation observations (input for pass 2, no decision needed now)

You said the layout will change. These are the frictions the survey surfaced:

- **"Agents" names two different things.** The Dashboard is titled "Agents" (live cards), while the "Agents" nav item is opcode's saved agents.
- **noir's own preferences live in the Dashboard:** notifications, tray, card highlight and the status-hook install. Settings holds opcode's preferences and the Claude config.
- **Settings mixes two worlds:**
  - noir app settings: theme, intro, proxy, storage, Claude binary path;
  - Claude Code config: `settings.json` permissions and env, hooks, commands.
- **Slash commands appear twice:** their own view and a Settings tab.
- **Hooks are edited in two places that overwrite each other:** Settings › Hooks and the Dashboard install toggle (A2).
- **The Files view can edit anything in `~/.claude`,** overlapping the dedicated editors.

**A possible regrouping to discuss in pass 2:**

- **Work:** Code, Threads, Workspaces.
- **Monitor:** Dashboard (live status), Usage.
- **Claude config:** Settings (`settings.json`), Hooks, MCP, Commands, Files, Saved agents.
- **Noir:** Preferences (theme, notifications, tray, intro, proxy, storage, binary path).

With the view registry in place, regrouping is a matter of editing `VIEWS` and a few view files.

---

## Appendix A: defects found during the survey

**Verification levels:**
- **Confirmed:** I re-read the code myself and the defect is there.
- **By reading:** a survey agent traced it in the code. Neither was reproduced in the running app.

Line references are at `1042c9f`.

| # | Sev | Area | Defect | Evidence | Level |
|---|---|---|---|---|---|
| A1 | High | Settings › Save | Rebuilds `permissions` as `{allow, deny}` only, dropping `ask`, `defaultMode` and `additionalDirectories`. Drops env vars with empty values. Overwrites the whole file from the snapshot taken when Settings opened, so writes made by running agents in the meantime are lost. | `Settings.tsx:188-200`, `claude.rs:1140-1151` | Confirmed · ✅ fixed `bd1fbe2` |
| A2 | High | Settings › Hooks › Save | Replaces the whole `hooks` key with the 5 events the editor knows. Removes noir's `UserPromptSubmit` status hook and any other event. Rewrites matcher groups in the wrong shape. | `claude.rs:2041`, `types/hooks.ts:16-22`, `hooks.rs:30` | Confirmed · ✅ fixed `5aa210f` |
| A3 | High | Files editor | A failed read puts an error string in the editor, and Ctrl+S saves it over the real file (any non-UTF-8 file triggers this). Switching files mid-load can write file A's content into file B. | `FileEditorMain.tsx:22-61`, `claude.rs:1252` | By reading · ✅ fixed `7f6dae5` |
| A4 | High | Shell | The only error boundary is at the root. A render error or chunk-load failure in any lazy view unmounts AgentGrid, and every TerminalPane cleanup kills its PTY. | `main.tsx:69-73`, `NoirShell.tsx:196-247`, `TerminalPane.tsx:156` | By reading · ✅ fixed `7603007` |
| A5 | High | Installer | Ships `noir-web.exe`: listens on `0.0.0.0:8080`, no auth, any origin. Exposes `~/.claude` history. Its WebSocket runs `claude --dangerously-skip-permissions` in a folder the client chooses. Not started by noir.exe. | `installer.nsi:400`, `web_server.rs:776-835` | Confirmed · ✅ fixed `8f45529` |
| A6 | High | IPC | `apiCall` catches every Rust error and retries the call as HTTP, so callers see an unrelated fetch error. It also logs every call's parameters, including file contents. | `apiAdapter.ts:134-160` | Confirmed · ✅ fixed `6a68cfd` |
| A7 | Med | Saved agents | Execute is always disabled: `projectPath` has no setter and is never passed. | `AgentExecution.tsx:91`, `CCAgents.tsx:275-281` | Confirmed |
| A8 | Med | Saved agents | Clicking a Recent Execution adds an invisible tab to the dead tab system. After about 19 clicks this may throw. | `AgentRunsList.tsx:45,80-88`, `TabContext.tsx:176` | By reading |
| A9 | Med | Background | Three leftovers keep running: `OutputCacheProvider` polls `list_running_sessions` every 3 s forever, `TabContext` keeps persisting invisible tabs, and `resourceMonitor` runs a timer in both windows. | `outputCache.tsx:158-177`, `TabContext.tsx:142-168`, `main.tsx:26` | By reading |
| A10 | Med | MCP | Claude Desktop import always fails on Windows. `claude mcp` runs in noir's own working directory, so local and project scopes hit the wrong folder. The list shows hardcoded transport, scope and "running" values. | `mcp.rs:99-108, 286-303, 472-489` | By reading |
| A11 | Med | Commands | The view never passes a project path, so project commands are invisible. Renaming writes a new file and leaves the old one. Long lists are likely clipped and unscrollable. | `NoirShell.tsx:234`, `slash_commands.rs:370-373`, `SlashCommandsManager.tsx:303` | By reading |
| A12 | Med | Terminal | The `listen()` race can leak data and exit listeners when a card closes quickly. `terminal_create` with an existing id overwrites it without killing the old process. A PTY exit doesn't remove its registry entry. | `TerminalPane.tsx:104-156`, `terminal.rs:154-166` | By reading |
| A13 | Med | App settings | `saveSetting` never inserts new keys into SQLite (the update returns Ok on 0 rows). The localStorage mirror wins on read, so Storage › Reset doesn't reset. | `api.ts:1392-1442`, `storage.rs:279-286` | By reading |
| A14 | Med | Theme | Saved custom colours are not applied at startup (stale theme check). | `ThemeContext.tsx:88` | By reading |
| A15 | Med | Backend performance | Sync commands do heavy IO on the main thread: `get_usage_*` walks every JSONL, and `get_agent_statuses` rescans and line-counts every transcript. The status watcher repeats that scan every 4 s. | `usage.rs`, `status.rs:125-202, 282-295` | By reading |
| A16 | Med | Saved-agent runner | Splits PATH on `:` and appends Unix directories, which mangles the Windows PATH. Uses `kill -TERM` on timeout. | `agents.rs:1683-1694, 1039-1052` | By reading |
| A17 | Low | Prefs | Rust uses default prefs until the main window mounts. `card_highlight` is sent but never read. | `status.rs:72`, `NoirShell.tsx:89-91` | By reading |
| A18 | Low | Workspaces | Removing a picked folder leaves its pin behind. Session lists never refresh. A fetch error is cached as "No sessions". | `WorkspacesManager.tsx:223`, `WorkspaceSidebar.tsx:78-138` | By reading |
| A19 | Low | Threads, Usage | No stale-response guard, so a fast switch can show the wrong session or date range. | `ThreadView.tsx:78-89`, `UsageDashboard.tsx:91-166` | By reading |
| A20 | Low | Dashboard | Project names are decoded lossily (`C--Users-NoirDev-dev-demo-app` shows as `demo/app`). | `DashboardView.tsx:28-32` | By reading |
| A21 | Low | Hardening | Any window can call all 97 commands. `read_claude_md_file` and `save_claude_md_file` accept any path. `storage_*` interpolates column names into SQL, and `storage_execute_sql` runs arbitrary SQL. | `build.rs`, `claude.rs:1244-1271`, `storage.rs:250-350` | By reading |
| A22 | Med | Bundle | Startup still preloads `editor-vendor` (1.7 MB) and `syntax-vendor` (636 KB), contrary to `BACKLOG.md` §3F. The likely cause is the `manualChunks` object in `vite.config.ts:49-58`, which also pins unused packages into chunks. | `dist/index.html` (built 2026-12-09) | Confirmed |
| A23 | Low | Rust tests | 5 of the 31 pre-existing unit tests fail: `test_issue_465_decode_{dot_folder,hyphen,mixed_separators,underscore}_in_path` and `test_resolve_project_path_falls_back_to_filesystem_without_sessions`. Seen while fixing A1/A2. | `cargo test --bin noir` at `1042c9f` | Confirmed (fails at `1042c9f`) |

---

## Appendix B: dead and unwired code (kept for now)

Kept per the ground rule. Each item needs a later decision: **wire it in**, **keep it as is**, or **remove it**. The target structure gives each one a home inside its feature, so nothing stays orphaned in a flat folder.

**How this was measured:** a symbol-level TypeScript analysis from `main.tsx`. It follows barrel re-exports name by name, so a file only counts as live if something live uses one of its exports. "Live" means referenced from live code, not proven to run.

**Where it came from:** every dead file arrived in the initial opcode import (`daad6f4`). None was written for noir.

### B.1 Frontend files nothing reaches (45 files, ~10.2k lines)

| Group | Files | Notes |
|---|---|---|
| Duplicates and old variants | `FilePicker.optimized`, `SessionList.optimized`, `UsageDashboard.original`, `ToolWidgets.new`, `widgets/*` (Todo, LS, Bash) | The live versions are `FilePicker`, `SessionList`, `UsageDashboard` and `ToolWidgets`. `FilePicker` and `SessionList` themselves are also dead. |
| opcode headless-session UI | `FloatingPromptInput` (1,333), `AgentRunOutputViewer` (828), `SessionOutputViewer` (680), `AgentRunView`, `AgentsModal`, `RunningClaudeSessions`, `SlashCommandPicker`, `TokenCounter`, `PreviewPromptDialog`, `ImagePreview`, `WebviewPreview`, `AgentExecutionDemo` | Belongs to the stream-json model. These would only matter if saved-agent runs get a viewer. |
| opcode project UI | `ProjectList`, `ProjectSettings`, `ClaudeMemoriesDropdown`, `ClaudeFileEditor`, `ClaudeBinaryDialog`, `Topbar` | Superseded by noir's Workspaces, Files and Settings. |
| Infrastructure | `components/index.ts` (barrel), `stores/agentStore`, `stores/sessionStore`, `lib/tauriEvents*`, `lib/api-tracker`, `lib/domVisibility`, `lib/analytics/consent.ts` | The stores are the only zustand users. |
| Hooks | `useApiCall`, `useDebounce`, `useLoadingState`, `usePagination`, `usePerformanceMonitor` | Reachable only through the `hooks/index.ts` barrel; no live caller. |
| UI primitives | `radio-group`, `scroll-area`, `split-pane`, `tooltip-modern` | |

### B.2 Reachable but effectively dead (~3.2k lines live but inert, plus ~1.1k lines of unused declarations)

**Inert code that still runs:**
- **Analytics, ~2.2k lines:** `lib/analytics/*`, `useAnalytics`, `AnalyticsErrorBoundary`, `resourceMonitor`. All no-ops.
- **The opcode tab system, ~1.0k lines:** `TabContext`, `useTabState`, `tabPersistence`, `sessionPersistence`, and the "Remember Open Tabs" setting.
- `OutputCacheProvider`.
- `apiAdapter`'s web mode: decided, remove ([D10]).
- macOS detection in `main.tsx`.
- `ClaudeVersionSelector`'s full (non-simplified) mode.

**The saved-agents chain:** ToolWidgets (3,000 lines), StreamMessage and `claudeSyntaxTheme` are live only through Agents → AgentExecution, whose run button can't fire (A7).

**Unused declarations inside live files (112 in total).** The largest groups:
- 33 of the 82 `api` methods.
- 10 analytics hooks.
- `HooksManager.mergeConfigs` and its helpers.
- `sessionPersistence` cleanup functions.
- `PerformanceTracker`.

**Unused exports of live UI primitives:**
- `dialog`: `DialogTrigger`, `DialogClose`.
- `dropdown-menu`: 11 of its exports.
- `select`: `SelectGroup`, `SelectLabel`, `SelectSeparator`.

### B.2a npm dependencies, assets and other files

- **Never imported:** html2canvas, react-resizable-panels, react-hook-form, zod, @hookform/resolvers, ansi-to-html, recharts, @radix-ui/react-label, @radix-ui/react-toast, @tauri-apps/plugin-opener, @tauri-apps/plugin-global-shortcut, @tailwindcss/cli, sharp, @types/sharp, @types/diff (diff ships its own types).
  - [D3] proposes using zod for storage validation. Everything else on this line is unused today.
- **Only pinned by `vite.config.ts` `manualChunks`:** date-fns, @radix-ui/react-popover, react-switch, react-tabs.
- **Imported only by dead files:** @radix-ui/react-radio-group, zustand.
- **Several `ui/*` files are hand-rolled and don't use their own `@radix-ui` package:** popover, switch, tabs, toast, label.
- **Unreferenced files:**
  - `src/assets/nfo/asterisk-logo.png` (opcode's logo).
  - `cc_agents/*.opcode.json`.
  - The `.shimmer-once` and `.shimmer-fallback-visible` CSS classes.
  - `.rotating-symbol` and `.shimmer-hover` are defined twice: `styles.css` and `shimmer.css`.

### B.3 Backend

- **22 commands have a frontend wrapper that nothing calls.** `create_project`, `open_new_session`, `get_system_prompt`, `save_system_prompt`, `execute_claude_code`, `continue_claude_code`, `resume_claude_code`, `cancel_claude_execution`, `validate_hook_command`, `get_agent`, `list_agent_runs_with_metrics`, `get_session_status`, `cleanup_finished_processes`, `get_live_session_output`, `import_agent`, `get_usage_details` (its arguments also mismatch), `mcp_get`, `mcp_reset_project_choices`, `mcp_get_server_status` (a stub), `mcp_read_project_config`, `mcp_save_project_config`, `slash_command_get`.
- **10 commands are called only from dead files.** `check_claude_version`, `find_claude_md_files`, `list_running_claude_sessions`, `get_claude_session_output`, `search_files`, `get_agent_run`, `get_agent_run_with_real_time_metrics`, `stream_session_output`, `export_agent`, `load_agent_session_history`.
- **2 commands are never referenced:** `terminal_list`, `get_noir_prefs`.
- **13 events have no listener:** the unsuffixed `agent-output`, `agent-error`, `agent-complete`; `session-output-update`; and `claude-output`, `claude-error`, `claude-complete`, `claude-cancelled`, each with and without the session-id suffix.
- **About 1.7k lines of helpers are reachable only from those dead commands.**
  - Examples: `spawn_claude_process` (169 lines), `search_files_recursive`, `find_claude_md_recursive`, the managed-session half of `process/registry.rs`.
  - `#[allow(dead_code)]` hides several of them.
- **Plugins:**
  - `global-shortcut` and `process` are registered but unused.
  - `fs`, `http` and `clipboard-manager` are dependencies with granted permissions in `capabilities/default.json`, but are never initialised.
- **Crates:**
  - Unused per cargo's lint: async-trait, futures, sha2, zstd, tauri-plugin-clipboard-manager, tauri-plugin-http.
  - Also unused per grep: libc, glob, tower, tauri-plugin-fs.
  - axum, tower-http, clap, futures-util and uuid are used only by `noir-web`.
- **`cargo check` warnings:**
  - 1 for the `noir` binary (`register_sidecar_process` unused).
  - 2 for the lib target.
  - About 199 for `noir-web`, which compiles the command modules without registering them.
- **`lib.rs::run()` is a bare builder** that neither binary uses. Both declare their own module trees.
- **Non-Windows leftovers:** macOS target dependencies (window-vibrancy, cocoa, objc), `Info.plist`, `entitlements.plist`, `icons/android`, `icons/ios`, and the `macos-private-api` feature.
- **The `noir-web` binary and `web_server.rs`:** decided, remove ([D10]).

---

## Appendix C: current view → file map

| View | Entry | Main files (lines) |
|---|---|---|
| Workspaces | `WorkspacesManager` | WorkspacesManager (358), `hooks/useLiveProjects` (51) |
| Code | `AgentGrid` | AgentGrid (594), TerminalPane (185), panel: WorkspaceSidebar (369) |
| Threads | `ThreadView` | ThreadView (181), panel: WorkspaceSidebar |
| Agents (saved agents) | `CCAgents` | CCAgents (564), CreateAgent (357), IconPicker (462), AgentExecution (999), StreamMessage (739), ToolWidgets (3,000), AgentRunsList (200), ExecutionControlBar (101), HooksEditor (930) |
| Files | `FileEditorMain` | FileEditorMain (99), panel: FileTreePanel (118) |
| Usage | `UsageDashboard` | UsageDashboard (723) |
| MCP | `MCPManager` | MCPManager (194), MCPServerList (433), MCPAddServer (464), MCPImportExport (368) |
| Commands | `SlashCommandsManager` | SlashCommandsManager (729) |
| Dashboard | `DashboardView` | DashboardView (210) |
| Settings | `Settings` | Settings (1,022), HooksEditor (930), StorageTab (955), ClaudeVersionSelector (379), ProxySettings (167), SlashCommandsManager |
| Floating window | `FloatingWidget` | FloatingWidget (84) |
| Shell | `NoirShell` | main (76), App (62), NoirShell (253), NoirTitlebar (149), StartupIntro (104), ThemeContext (188), TabContext (287), outputCache (194) |
