# Noir architecture proposal

> **Status:** draft v0.3, pass 2 of 3 · 2026-12-09 · based on commit `23dfd25`
> Decisions **[D1]**–**[D11]** were accepted on 2026-12-09 (§6), and the D11 defect fixes are done. Pass 2 (§10–§14) adds decisions **[P1]**–**[P6]**, also accepted on 2026-12-09. Phases 0–2 (guardrails, backend, frontend platform and shell) are done; the navigation regroup (P6) is done too; next is Phase 3 (§13).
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
| `shared/` | `shared/` and `platform/` (the nav store saves to storage; the transcript opens links) |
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
| D5 spike | `tauri-specta` (pinned RC) on the terminal domain, with terminal output over a per-card Channel: generated bindings work end to end. **Go.** | Done 2026-12-10 (`853de4e`) |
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
- **The "agent" split matters most.** Right now both the UI and the backend use "agent" for two unrelated things (`cards_register` vs `saved_agents_list`).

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
| 357–368 | `cards_register` sync with the backend |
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
                                        syncs open cards to the backend (cards_register)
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

**Decided 2026-12-10 (P6): these four groups, done straight away.** The titlebar shows Work (Workspaces, Code, Threads) | Monitor (Dashboard, Usage) | Claude Code (Claude settings, Hooks, MCP, Commands, Files, Saved agents), with Preferences at the right end. Settings split into *Claude settings* (`settings.json`: general, permissions, environment, advanced) and *Preferences* (appearance, notifications, Claude binary, proxy, storage). *Hooks* is its own view: the hooks editor plus noir's status-hook switch, so hooks have one home. The Dashboard keeps only the live status and points to Hooks when detection is off. Settings' duplicate Commands tab is gone, and "Agents" is now "Saved agents". *2026-12-11:* Workspaces then folded into the panel beside Code and Threads (right-click menus), so Work is Code and Threads.

---

# Pass 2: the full map

Pass 2 maps every view and every backend module onto the target, and sets the migration order.

**How to read it:**
- **§10** lists the new decisions this pass raises.
- **§11** goes view by view: what each view becomes, where today's code moves, and which defects and dead pieces land there.
- **§12** does the same for the backend.
- **§13** is the step-by-step migration order.
- **§14** is the checklist the pass-3 review applies to each view, plus the VM smoke tests.

Line numbers refer to `23dfd25` unless they're marked otherwise.

## 10. Decisions for pass 2

| # | Question | Decision (all accepted 2026-12-09) |
|---|---|---|
| **P1** | What happens to each dead or unwired piece? (table below) | Remove what's inert or duplicated; keep the headless-run UI parked in its feature; wire the run viewer |
| **P2** | One transcript renderer for Threads and saved agents? | Yes. Move StreamMessage and ToolWidgets into `shared/transcript/` as pure presentational components, so Threads gets the rich tool rendering too |
| **P3** | Settings saving | Each section saves itself (its own form state and Save button). This replaces today's single Save, which pulls child state out through refs and loses hook edits when you switch tabs |
| **P4** | A feature that needs another feature's UI (the saved-agent run view embeds the hooks editor) | The view passes it in as a slot (`hooksEditor={(path) => <HooksEditor …/>}`). That keeps D2's "features don't import each other" |
| **P5** | Where all app preferences live | Move everything to `~/.noir/prefs.json`, owned by the backend: notifications, tray, card highlight, notify-on-finish, theme, custom colours, startup intro, proxy, Claude binary path. Migrate once from localStorage and SQLite `app_settings`. Today these are spread over 3 stores, and `agents.db` belongs to the saved-agents feature, not to noir |
| **P6** | When to do the navigation regroup (§9) | Decide it before Phase 3 reaches Dashboard and Settings, because it moves noir's preferences and the hooks toggle. Until then, views keep today's layout, composed from the new features. **Decided 2026-12-10:** the four groups in §9, done before Phase 3 |

### P1: what to do with each dead or unwired piece

| Piece (Appendix B) | Recommendation | Why |
|---|---|---|
| Analytics layer (~2.2k lines, all no-ops) | **Remove** | It does nothing, and noir's privacy rule says no analytics. It's call-site noise in 6 files |
| opcode tab system: `TabContext`, `useTabState`, `tabPersistence`, `sessionPersistence`, "Remember Open Tabs" | **Remove** | Invisible, still writes to localStorage, and the source of A8 |
| `OutputCacheProvider` | **Remove** | Polls every 3 s for viewers that aren't mounted. The run viewer gets its output from a Channel instead |
| Duplicate variants: `FilePicker.optimized`, `SessionList*`, `UsageDashboard.original`, `ToolWidgets.new`, `widgets/*` | **Remove** | Live versions exist (or both copies are dead) |
| `AgentRunOutputViewer` | **Wire it in** as the saved-agent run viewer, opened from Recent Executions | Fixes A8. Of the three near-duplicate viewers, this is the most complete |
| `AgentRunView`, `SessionOutputViewer`, `AgentsModal`, `AgentExecutionDemo` | **Remove** | Superseded by the wired viewer and CCAgents. `AgentsModal` also calls an unregistered command |
| Headless prompt UI: `FloatingPromptInput`, `FilePicker`, `SlashCommandPicker`, `ImagePreview`, `TokenCounter`, `WebviewPreview`, `PreviewPromptDialog`, `linkDetector` | **Park** in `features/saved-agents/unwired/` | Only useful if saved agents ever get an interactive headless session. Parked code is excluded from the lint rule that requires it to be wired, and listed in the feature's README |
| `RunningClaudeSessions` + the `execute/continue/resume/cancel_claude_code` commands + the managed-session half of the process registry | **Remove** | PTY cards never register as managed sessions, so this can only ever show an empty list |
| opcode project UI: `ProjectList`, `Topbar`, `ClaudeBinaryDialog`, `ClaudeFileEditor`, `ClaudeMemoriesDropdown` | **Remove** | Superseded by Workspaces, the titlebar, Settings and the Files view |
| `ProjectSettings` (per-project hooks, commands, CLAUDE.md) | **Park** in `features/hooks/unwired/` | Per-project hooks and commands are a real feature gap. Wire it when the navigation regroup gives it a home. Its `.gitignore` check needs a project-scoped command: `files_read` only reads inside `~/.claude` |
| Generic hooks `useApiCall`, `useLoadingState`, `usePagination`, `usePerformanceMonitor` | **Remove** | TanStack Query and `shared/components/Pagination` replace them. **Keep `useDebounce`** (Storage search needs it) |
| zustand example stores | **Remove** | The real per-feature stores replace them |
| UI primitives `split-pane`, `tooltip-modern` | **Remove** | `radio-group` and `scroll-area` stay in `shared/ui` as part of the kit |
| Unused api wrappers and backend commands (33 / 34) | **Remove with their UI**, domain by domain | The generated bindings make "no caller" a compile-time fact |
| Unused npm packages and crates (B.2a, B.3) | **Remove**, except zod (D3) | |
| macOS and Linux leftovers (target deps, plists, mobile icons, `macos-private-api`, `cfg!` branches) | **Remove** | Settled won't-do. They come out as each backend module is migrated |
| `cc_agents/*.opcode.json`, `asterisk-logo.png`, dead CSS classes | **Remove** | |

---

## 11. View-by-view map

Each view below shows its target composition, the features it uses, where today's code moves, and what gets fixed along the way. "→" means "moves to / becomes".

### 11.0 Shell (`app/`) and shared pieces

```
app/main.tsx            window switch (main | floating) + global error listeners
app/App.tsx             QueryClientProvider, ThemeProvider, Toaster, StartupIntro gate
app/navigation.ts       VIEWS registry
app/subscriptions.ts    tray:focus-needs-you → go("code") + agents.focus(id); starts feature subscriptions
app/shell/Shell.tsx     Titlebar + ViewHost
app/shell/Titlebar.tsx  brand, NavBar, panel toggle, widget toggle, window controls
app/shell/NavBar.tsx    renders VIEWS by group
app/shell/ViewHost.tsx  keepAlive views + the current view, each in Suspense + ErrorBoundary
app/shell/StartupIntro.tsx
shared/navigation.ts    ViewId, useNav(): current, go(id), panelCollapsed (persisted)
```

**Where `NoirShell`'s state goes:**

| Today (`NoirShell.tsx`) | Target |
|---|---|
| `dest`, `collapsed` (:36-37) | `shared/navigation` store; collapse becomes persisted |
| `workspace`, `extraWorkspaces`, `hiddenProjects` (:38-64, 68-88) | `features/workspaces` store. `noir:workspace` keeps only the path. Keys are migrated |
| `session` (:65) | `features/sessions` store (`selectedSession`) |
| `selectedFile` (:66) | `features/claude-files` store |
| `pushPrefs` on mount (:89-91) | Gone: the backend owns prefs (P5) |
| Tray listener (:93-101) | `app/subscriptions.ts` |
| `addWorkspace`, `pickWorkspace`, `openTerminal`, `resumeInTerminal` (:103-156) | Workspaces store actions plus view-level wiring (§7.3) |
| The `dest ===` chain (:169-248) and the nav arrays (`NoirTitlebar.tsx:23-57`) | `VIEWS` + `ViewHost` |

**As built in Phase 2:** the registry names each view's panel (`ViewDef.panel`) and `ViewHost` renders it, so Code and Threads share one panel instance. Today's `WorkspaceSidebar` keeps its expanded rows and loaded sessions inside the component, so two instances would disagree. Whether each view renders its own panel through `ViewLayout` gets decided in Phase 3 step 2, once that state is in the workspaces store and the query cache. *Decided in Phase 3 step 2:* panels stay in the registry. The panel's data is now in the store and the query cache, but one shared instance still keeps its expanded rows, search and scroll position as you switch between Code and Threads, and the registry already shows which panel each view has.

**Other shell changes:**
- `main.tsx`:
  - macOS detection, `analytics.initialize()` and `resourceMonitor` go (P1).
  - The floating window gets `ThemeProvider` and an error boundary. Today it has neither.
- `App.tsx`: `TabProvider` and `OutputCacheProvider` go (P1). The startup-intro preference comes from prefs (P5); there's no more synchronous localStorage read.
- `StartupIntro`:
  - Uses the same logo asset as the titlebar.
  - Fixes the invalid `radial-gradient` declaration (`StartupIntro.tsx:31`).
  - Drops the no-op motion props.
- Window controls: add the missing `.catch`es (`NoirTitlebar.tsx:125,132,139`); the maximize title should flip to "Restore".

**Shared pieces built in Phase 2:** `ViewLayout`, `PanelLayout`, `EmptyState`, `ErrorState`, `LoadingState`, `ConfirmDialog`, the toast API, `StatusDot`, `KeyValueEditor`, `Pagination`, `InlineRename`. Also `shared/lib`: `baseName` (3 copies today), path compare (case-insensitive on Windows), and the formatters (currency, tokens, relative time).

### 11.1 Workspaces view

```
views/workspaces/WorkspacesView.tsx   <ViewLayout title="Workspaces" actions={<AddFolderButton/>}>
                                        <WorkspaceManager onOpen=… onOpenTerminal=…/>
features/workspaces/
  model.ts               Workspace = { kind: "project" | "folder", path, … }; dedupe(projects, folders);
                         isMissing; sort/filter                                          + model.test.ts
  workspaces.queries.ts  useProjects() (5 s poll, focus refetch, paused while hidden, keeps last good
                         data on error); useMissingFolders(); useProjectSessions(id) (on expand);
                         deleteProject / deleteSession mutations (invalidate)
  workspaces.store.ts    selectedPath, pickedFolders, pinned, hidden, pinnedOnly, search;
                         addFolder / removeFolder (also unpins) / togglePin; persisted
  hooks/usePickFolder.ts the one folder dialog (3 copies today)
  components/
    WorkspacePanel.tsx   the left panel (used by Code and Threads): header, search, pinned filter, list
    WorkspaceRow.tsx     pin, remove, missing badge, single- vs double-click
    SessionList.tsx      expandable sessions with loading / error / empty (2 copies today)
    WorkspaceManager.tsx full-page list with delete-history actions
```

**Where the code moves from:**
- `WorkspaceSidebar.tsx` (369) → `WorkspacePanel` + `WorkspaceRow` + `SessionList`.
- `WorkspacesManager.tsx` (358) → `WorkspaceManager` + the shared `SessionList` + `ConfirmDialog`.
- `hooks/useLiveProjects.ts` → `useProjects` / `useMissingFolders`.

**Behaviour kept on purpose:** the panel hides missing folders, while the manager shows them badged with Open disabled (backlog #4).

**Fixes that come with it:**
- A18: removing a folder unpins it, session lists refresh, and errors show as errors.
- Per-project loading state instead of a single `loadingId` slot.
- Click timers are cleared on unmount.
- No re-render on identical polls.
- Windows-safe path comparison.
- `window.alert` becomes the toast API.
- `noir:projects-changed` is replaced by query invalidation.

### 11.2 Code view

Covered in §7. In short, it's `views/code/CodeView.tsx` = `WorkspacePanel` + `AgentGrid` from `features/agents`, which includes `terminal/`.

**Pass-2 additions:**
- The `cardHighlight` pref comes from the prefs query (P5).
- `attention` is seeded from `get_agent_statuses` when the view mounts, so it survives a reload. Today it's event-only.

### 11.3 Threads view

```
views/threads/ThreadsView.tsx   <ViewLayout panel={<WorkspacePanel onOpenSession={select}/>}>
                                  <ThreadTranscript session={selected} onResume={…}/>
features/sessions/
  model.ts               transcript line → entry parsing (typed; today renderEntry, ThreadView.tsx:16-64)
                                                                                   + model.test.ts
  sessions.queries.ts    useSessionHistory(sessionId, projectId)
  sessions.store.ts      selectedSession { id, projectId, projectPath, title }
  components/
    ThreadTranscript.tsx header (title, Resume in a card) + message list (uses shared/transcript, P2)
shared/transcript/       Message, ToolCall, ToolResult, and per-tool widgets (from StreamMessage +
                         ToolWidgets, split one widget per file)
```

**Fixes that come with it:**
- A19: query keys stop stale responses from showing.
- Entries clear when you switch threads.
- Errors and empty threads show differently.
- Stable keys for messages.
- Resume no longer builds a fake `Project` (`NoirShell.tsx:217-225`).

### 11.4 Saved agents view (today "Agents")

```
views/saved-agents/SavedAgentsView.tsx   library | editor | run, chosen by feature state;
                                         passes the hooks-editor slot (P4)
features/saved-agents/
  model.ts               generated SavedAgent / AgentRun types; icon registry (today exported from
                         CCAgents.tsx:54-56, which makes a circular import with AgentRunsList);
                         one list of model options (2 copies today)
  savedAgents.queries.ts list / create / update / delete / import / export; runs list
  run/
    useAgentRun.ts       starts a run with a Channel for output; bounded message buffer;
                         no 10 Hz re-render timer
    RunView.tsx          RunHeader + RunConfig + RunOutput + controls
    RunConfig.tsx        task, model, **project picker** (A7)
    RunOutput.tsx        virtualized list over shared/transcript (one copy; today the fullscreen
                         modal duplicates it, AgentExecution.tsx:806-936)
    RunViewer.tsx        past run viewer (today AgentRunOutputViewer, wired in per P1, fixes A8)
  components/
    AgentLibrary.tsx  AgentCard.tsx  AgentEditor.tsx  IconPicker.tsx  AgentRunsList.tsx
  unwired/               parked headless prompt UI (P1) + README
```

**Where the code moves from:**
- `CCAgents.tsx` (564) → `AgentLibrary` + view state + the import/export queries.
- `AgentExecution.tsx` (999) → `run/*`.
- `CreateAgent.tsx` → `AgentEditor`.
- `StreamMessage.tsx` + `ToolWidgets.tsx` (3,739 lines together) → `shared/transcript/` (P2).

**Fixes that come with it:**
- A7 (project picker) and A8 (run viewer).
- A16, backend: Windows PATH handling and Windows process kill.
- Duration is always undefined today: the start time is read from a stale closure.
- Output growth is O(n²), and the tool-result map is rebuilt for every message.
- Output can be lost before the listeners attach. Channels fix this.
- Model names: "Claude 4 Sonnet/Opus" becomes the current names.
- Fullscreen overlays no longer cover the titlebar.

### 11.5 Files view

```
views/files/FilesView.tsx   <ViewLayout panel={<ClaudeFileTree/>}><ClaudeFileEditor/></ViewLayout>
features/claude-files/
  files.queries.ts      useDirectory(path), useFile(path), useSaveFile()
  files.store.ts        selectedFile, expanded folders (kept when a folder collapses)
  components/
    ClaudeFileTree.tsx  TreeNode.tsx  ClaudeFileEditor.tsx (keeps the A3 guard; asks before
                        discarding unsaved edits; editor theme follows the app, D8)
```

**Backend:**
- `read_claude_md_file` / `save_claude_md_file` → `files_read` / `files_write`, restricted to `~/.claude` (part of A21).
- Non-UTF-8 files show a clear "can't edit this file" message.

**Fixes that come with it:**
- The tree keeps nested expansion state.
- The home-directory fallback stops producing `//.claude`.
- CodeMirror extensions are memoized per path; today they're recreated on every keystroke.

### 11.6 Usage view

```
views/usage/UsageView.tsx  <ViewLayout title="Usage & cost" actions={<RangePicker/> <Refresh/>}>
features/usage/
  usage.queries.ts      useUsageStats(range), useSessionStats(range) (cache replaces the module Map)
  model.ts              one date-range convention, model display names that match real model ids
  components/
    UsageSummary.tsx  ModelBreakdown.tsx  ProjectBreakdown.tsx  DailyChart.tsx (hand-rolled, kept)
```

**Fixes that come with it:**
- The "By Session" tab actually lists projects, so it gets merged or renamed.
- The duplicated pagination goes to `shared/Pagination`.
- The effect re-runs and resets pagination after every load (`UsageDashboard.tsx:166`).
- UTC vs local dates are mixed.
- Division by zero.
- A15, backend: usage commands go async + `spawn_blocking`.
- **Pricing:** the backend prices only Opus 4 and Sonnet 4 and charges $0 for every other model (`usage.rs:66-137`). This needs an updated table, which I'd treat as its own small task.

### 11.7 MCP view

```
views/mcp/McpView.tsx
features/mcp/
  mcp.queries.ts        servers list; add / addJson / remove / importDesktop / test mutations
  model.ts              transport + scope types, argument parsing that respects quotes and spaces
  components/
    McpServerList.tsx  McpServerRow.tsx  AddServerForm.tsx (one form, transport switch, KeyValueEditor)
    ImportExport.tsx
```

**Backend (A10):**
- `claude mcp` runs with the selected project as its working directory, so local and project scopes hit the right folder.
- Claude Desktop import reads the Windows config (`%APPDATA%\Claude\claude_desktop_config.json`).
- The list stops hardcoding transport, scope and "running".

**Decisions to make during migration:**
- `mcp_serve` spawns an orphan process. I'd remove it.
- `mcp_get_server_status` is a stub. Remove it or implement it.

**Fixes that come with it:**
- Confirm before delete.
- Success messages no longer show as error toasts.
- The list keeps its state on refresh instead of unmounting.

### 11.8 Commands view

```
views/commands/CommandsView.tsx   passes the selected workspace's path (A11)
features/slash-commands/
  commands.queries.ts   list(projectPath?), save, delete
  components/  CommandList.tsx  CommandEditor.tsx (dialog)
```

**Fixes that come with it:**
- **A11:**
  - Project commands become visible.
  - Renaming deletes the old file (`slash_command_save` takes the previous id).
  - The view scrolls (`ViewLayout`).
- Save errors show inside the dialog.
- Windows path splitting for namespaced commands (`slash_commands.rs:97`).

**Settings › Commands** is gone (P6): the Commands view is the one home.

### 11.9 Dashboard view and the floating widget

*After P6:* the notification switches moved to Preferences and the status-hook switch to Hooks; the Dashboard links to Hooks when detection is off.

```
views/dashboard/DashboardView.tsx  <ViewLayout title="Dashboard">
                                     <StatusList onJump={focusAgentBySession}/>
                                     <NotificationPrefs/>   (app-settings, until P6)
                                     <StatusHooksToggle/>   (hooks)
floating/FloatingApp.tsx           compact StatusList; ThemeProvider + ErrorBoundary
features/status/
  status.queries.ts     useSessionStatuses(): seeded by get_agent_statuses, updated by status:update
  model.ts              generated SessionStatus (2 copies today), counts, display name
  components/  StatusList.tsx  StatusRow.tsx  StatusLegend.tsx  (StatusDot from shared)
```

**Fixes that come with it:**
- The title changes from "Agents" to "Dashboard".
- A20: the backend sends the decoded project path, so names stop being lossy.
- `onJump` to an unbound session says so instead of doing nothing.
- Hook-toggle errors become visible.
- The floating widget's "No active sessions" copy is wrong (it lists idle sessions too), and the widget follows the theme (D8).

**Backend:**
- `status:update` carries only what changed, or stays as is, but the scan moves off the async runtime onto a blocking thread (A15).
- Prefs are persisted (P5, fixes A17).

### 11.10 Settings view

*After P6:* this splits into three views. *Claude settings* keeps General's Claude options, Permissions, Environment and Advanced. *Hooks* gets the hooks editor and the status-hook switch. *Preferences* gets theme, colours, intro, notifications, Claude binary, proxy and storage, each section saving itself (P3). The Commands tab is gone.

```
views/settings/SettingsView.tsx   tabs, each a self-saving section (P3):
  General      app-settings: ThemePicker, CustomColors, StartupIntro, ClaudeBinary
               claude-settings: includeCoAuthoredBy, verbose, cleanupPeriodDays
  Permissions  claude-settings: RuleList ×3 (allow / ask / deny, one component; today allow and
               deny are copy-pasted and ask isn't editable)
  Environment  claude-settings: KeyValueEditor
  Advanced     claude-settings: apiKeyHelper + an accurate "will be saved" preview
  Hooks        hooks: HooksEditor
  Commands     slash-commands (until P6)
  Storage      app-settings/storage: TableBrowser, RowEditor, SqlConsole, ResetDialog
  Proxy        app-settings: ProxySettings
features/claude-settings/
  model.ts              buildSettingsPatch (moved from Settings.tsx, A1)            + model.test.ts
  claudeSettings.queries.ts   useClaudeSettings(), useSaveClaudeSettings(patch)
features/hooks/
  model.ts              matcher-group ⇄ editor conversion (moved from HooksEditor, A2),
                        validation, Windows (PowerShell) templates                 + model.test.ts
  hooks.queries.ts      get / update per scope; status-hook install / uninstall / installed
  components/  HooksEditor.tsx  EventTabs.tsx  MatcherGroupEditor.tsx  CommandRow.tsx
               TemplatesDialog.tsx  StatusHooksToggle.tsx
  unwired/ProjectSettings.tsx (P1)
features/app-settings/
  prefs.queries.ts      usePrefs() / setPrefs() against ~/.noir/prefs.json (P5)
  components/  ThemePicker.tsx  CustomColors.tsx  NotificationPrefs.tsx  ProxySettings.tsx
               ClaudeBinary.tsx (today ClaudeVersionSelector, simplified mode only)
  storage/     TableBrowser.tsx  RowEditor.tsx  SqlConsole.tsx  ResetDialog.tsx (+ useDebounce)
```

**Where the code moves from:**
- `Settings.tsx` (1,022) is split by tab.
- `HooksEditor.tsx` (930) is split into the components above, and its duplicated initializer and serializer collapse into `model.ts`.
- `StorageTab.tsx` (955) → `storage/*`.

**Fixes that come with it:**
- The `key={activeTab}` hook-edit loss goes away with P3.
- A14 (custom theme colours at startup) and A13 (settings mirror) go away with P5.
- Hook templates no longer use macOS `osascript` and bash.
- Storage search is debounced.
- Two toast containers collapse into one.
- "Remember Open Tabs" goes (P1).

---

## 12. Backend module map

| Today (lines) | Target | Notes |
|---|---|---|
| `main.rs` (421) | `main.rs` (3 lines) → `lib.rs` builder; `app/setup.rs`, `app/tray.rs`, `app/window.rs` | DB init once; proxy loaded through `app_settings`; tray reads status through `domain/status` |
| `lib.rs` (14, unused) | the real builder | One module tree |
| `commands/claude.rs` (2,671) | `domain/projects` (list, delete, path encode/decode + cache + the 31 existing tests), `domain/sessions` (history, delete), `domain/claude_settings` (merge patch), `domain/claude_files` (read, write, list inside `~/.claude`), `domain/hooks` (get, update, merge), plus thin `commands/*` | The headless execute/continue/resume/cancel commands go (P1). `validate_hook_command` (`bash -n`) is removed or reimplemented for PowerShell |
| `commands/agents.rs` (1,863) | `infra/db.rs` (connection + migrations, using the managed connection only); `domain/saved_agents/{library, runs, runner, import_export}`; `domain/claude_binary` (binary-path setting) | Windows PATH and process kill (A16), runs unregistered on completion. **Changed in step 7:** the runner stays a Tauri-bound adapter in `commands/agents.rs`, and run output stays on events, not a Channel, because a run viewer opened after the run started must be able to subscribe |
| `claude_binary.rs` (720) | `domain/claude_binary` + `infra/process` (`create_command_with_env` with `CREATE_NO_WINDOW`, one copy instead of 4) | Unix discovery goes |
| `process/registry.rs` (537) | `domain/saved_agents/registry.rs` | The managed-session half goes (P1). Bounded output buffer |
| `commands/mcp.rs` (726) | `domain/mcp` | Working directory, Windows Desktop path, real list parsing (A10) |
| `commands/usage.rs` (714) | `domain/usage` | Async + blocking pool (A15); pricing table |
| `commands/storage.rs` (530) | `domain/storage` | Validate column names, not just table names (A21) |
| `commands/slash_commands.rs` (471) | `domain/slash_commands` | Rename deletes the old file; Windows paths (A11) |
| `commands/status.rs` (453) | `domain/status` | Scans on a blocking thread; prefs persisted (P5); drop the never-read `sessions` / `agent_sessions` writes |
| `commands/terminal.rs` (226) | `domain/terminal` | Output over a Channel; kill on id reuse; remove on exit (A12) |
| `commands/hooks.rs` (152) | `domain/hooks/status_hooks.rs` | Writes through `infra/settings_file`; `installed` uses the structural check |
| `commands/proxy.rs` (162) | `domain/app_settings/proxy.rs` | The single loader, also used at startup (today main.rs has a copy) |
| `commands/screenshot.rs` (68) | `domain/screenshot` | |
| `commands/floating.rs` (42) | `app/window.rs` | |
| (new) | `error.rs`, `events.rs`, `infra/{paths, settings_file, process, db, jsonl}` | `settings_file` takes over the 5 read-modify-write sites, including the A1/A2 merge functions |

**Commands are renamed** to `<domain>_<verb>` as each domain is migrated. The generated bindings (D5) make each rename a compile-checked edit on the frontend.

**Capabilities:**
- The floating window gets its own capability: statuses, window toggle and hide only.
- `fs:*` and `clipboard-manager:*` go with their unused plugins.

---

## 13. Migration order

Each step is one or a few commits, and leaves the app working (definition of done in §8).

**Phase 0: guardrails** (no behaviour change)
1. Prettier: config, one formatting commit.
2. `rustfmt`: one formatting commit.
3. ESLint flat config as warnings: typescript-eslint, react-hooks, the boundaries rule, and the raw-colour ban.
4. Vitest + `mockIPC`. First tests: `buildSettingsPatch`, the hooks conversion, the layout-tree functions.
5. Remove `bun.lockb`; `npm run check` grows to tsc + lint + test + cargo check + cargo test.
6. Write `docs/smoke-checklist.md` (§14).
7. Fix or quarantine the 5 failing Rust tests (A23), so `cargo test` is green.

**Phase 1: backend**
1. `error.rs` (`AppError`) + `infra/paths.rs`; replace the ~20 duplicated path lookups.
2. `infra/settings_file.rs` (merge, atomic write, backup, lock); move all 5 `settings.json` writers onto it.
3. `infra/db.rs`: one connection, migrations once, no panic on a bad DB. Proxy loader de-duplicated.
4. `main.rs` / `lib.rs` / `app/` split: setup, tray, window.
5. **Spike:** `tauri-specta` on the terminal domain, including terminal output over a Channel. Go or no-go for D5.
6. Split `claude.rs` into projects, sessions, claude_settings, claude_files and hooks.
7. Split `agents.rs` into saved_agents and claude_binary; move the process registry.
8. The remaining modules: mcp, usage, storage, slash_commands, status (+ `~/.noir/prefs.json`, P5), proxy, screenshot.
9. Generated bindings for everything; `api.ts` wrappers delegate to them; command renames; per-window capabilities.
10. Remove the dead commands, crates and plugins agreed in P1.

**Phase 2: frontend platform and shell**
1. `platform/ipc` (generated), `platform/events`, `platform/storage` (with localStorage key migrations), `platform/window`.
2. QueryClient, the `shared/navigation` store, the `VIEWS` registry, `Shell` and `ViewHost`.
3. `shared/components` patterns; `success`/`warning`/`info` tokens; `StatusDot`. *As built:* only the patterns the shell and status dots use landed in Phase 2 (`StatusDot`, `ErrorState`, `LoadingState`, `ErrorBoundary`), with the shadcn primitives moved to `shared/ui`. The rest land with the first view that uses them, so none sits unused.
4. Remove `TabProvider`, `OutputCacheProvider`, the analytics layer and macOS detection (P1). Floating window gets ThemeProvider + error boundary.

**Phase 3: views, one at a time** (each includes its pass-3 review, §14)
1. **Dashboard + floating widget.** Smallest; proves subscriptions, query cache and backend prefs.
2. **Workspaces.** Builds `WorkspacePanel`, which Code and Threads need.
3. **Threads.** Builds `shared/transcript` (P2).
4. **Code.** The heart of the app; needs workspaces and status first (§7).
5. **Files.**
6. **Commands.**
7. **MCP.**
8. **Usage**, plus the pricing-table task.
9. **Settings:** claude-settings, hooks, app-settings, storage, proxy.
10. **Saved agents.** Largest and least used; the ToolWidgets split is already done by step 3.
11. **Wrap-up.** Delete the emptied legacy folders (`components/`, `hooks/`, `contexts/`, `services/`, `stores/`); turn lint rules into errors; update CLAUDE.md's architecture map.

**Why this order:**
- Backend first: smaller, compiler-checked, and it unblocks the generated contract.
- Small noir-native views next, to prove the patterns.
- Code after the features it depends on.
- opcode's views last; saved agents, the biggest and least used, at the very end.
- The navigation regroup (P6) slots in before Phase 3 step 1, or after step 11 if you'd rather keep today's layout until the end.

---

## 14. Pass 3: review checklist and smoke tests

### 14.1 The per-view review checklist

Every line of the view's code is read against this list during its Phase 3 step:

1. **Structure.** Files sit where §11 says. The view file only composes and wires. No component over ~250 lines without a reason. No imports across features (lint is clean).
2. **State.** Every piece of state has the home D3 gives it. No window events, no direct localStorage, no `listen` outside subscriptions.
3. **Data.** Every backend call goes through a query or mutation. Loading, error and empty states are all present and distinct. Mutations invalidate what they change.
4. **Backend boundary.** Generated bindings only; errors shown via `ErrorState` or a toast, never swallowed.
5. **UI.** Shared patterns used. Semantic tokens only. Compact density. Motion only through primitives.
6. **Logic.** Data transformations live in `model.ts` and have tests.
7. **Defects.** Every Appendix A item mapped to this view is fixed or explicitly deferred in `BACKLOG.md`.
8. **Dead code.** Every P1 item in this feature is removed, parked with a README entry, or wired.
9. **Smoke.** The view's smoke checklist passes in the VM.

### 14.2 VM smoke tests (seed for `docs/smoke-checklist.md`)

| View | Checks |
|---|---|
| Shell | App starts; every nav item opens its view; minimize hides to tray and tray restores; floating widget toggles; a forced error in one view leaves the agents running |
| Workspaces | Projects listed; deleting a folder on disk shows it as missing; pin and unpin; add and remove a picked folder; delete history asks for confirmation |
| Code | New card in the selected workspace; rename; split and drag; fullscreen; screenshot inserts a path; close a card; restart noir and cards resume (`claude --resume`); needs-you highlight with hooks installed |
| Threads | Open a thread; switch quickly between two threads; Resume in a card |
| Files | Open, edit and save a file; switching files mid-load doesn't cross-save; an unreadable file shows an error and can't be saved |
| Dashboard / floating | Statuses update live; jump to a card; install and uninstall status hooks; notification prefs persist across restarts |
| Settings | Changing one setting leaves unrelated `settings.json` keys untouched; hooks save keeps `UserPromptSubmit`; theme persists; proxy saves |
| Commands, MCP, Usage, Saved agents | List, create, edit, delete; errors show the backend message |

---

## Appendix A: defects found during the survey

**Verification levels:**
- **Confirmed:** I re-read the code myself and the defect is there.
- **By reading:** a survey agent traced it in the code. Neither was reproduced in the running app.

Line references are at `23dfd25`.

| # | Sev | Area | Defect | Evidence | Level |
|---|---|---|---|---|---|
| A1 | High | Settings › Save | Rebuilds `permissions` as `{allow, deny}` only, dropping `ask`, `defaultMode` and `additionalDirectories`. Drops env vars with empty values. Overwrites the whole file from the snapshot taken when Settings opened, so writes made by running agents in the meantime are lost. | `Settings.tsx:188-200`, `claude.rs:1140-1151` | Confirmed · ✅ fixed `a0cb308`, `36a1c8a`, `8223481` |
| A2 | High | Settings › Hooks › Save | Replaces the whole `hooks` key with the 5 events the editor knows. Removes noir's `UserPromptSubmit` status hook and any other event. Rewrites matcher groups in the wrong shape. | `claude.rs:2041`, `types/hooks.ts:16-22`, `hooks.rs:30` | Confirmed · ✅ fixed `2fed32c`, `1f52a5b`, `8223481` |
| A3 | High | Files editor | A failed read puts an error string in the editor, and Ctrl+S saves it over the real file (any non-UTF-8 file triggers this). Switching files mid-load can write file A's content into file B. | `FileEditorMain.tsx:22-61`, `claude.rs:1252` | By reading · ✅ fixed `bd31bba`, `1147819` |
| A4 | High | Shell | The only error boundary is at the root. A render error or chunk-load failure in any lazy view unmounts AgentGrid, and every TerminalPane cleanup kills its PTY. | `main.tsx:69-73`, `NoirShell.tsx:196-247`, `TerminalPane.tsx:156` | By reading · ✅ fixed `2579bba` |
| A5 | High | Installer | Ships `noir-web.exe`: listens on `0.0.0.0:8080`, no auth, any origin. Exposes `~/.claude` history. Its WebSocket runs `claude --dangerously-skip-permissions` in a folder the client chooses. Not started by noir.exe. | `installer.nsi:400`, `web_server.rs:776-835` | Confirmed · ✅ fixed `7efa467` |
| A6 | High | IPC | `apiCall` catches every Rust error and retries the call as HTTP, so callers see an unrelated fetch error. It also logs every call's parameters, including file contents. | `apiAdapter.ts:134-160` | Confirmed · ✅ fixed `868b8c7`, `844bca2` |
| A7 | Med | Saved agents | Execute is always disabled: `projectPath` has no setter and is never passed. | `AgentExecution.tsx:91`, `CCAgents.tsx:275-281` | Confirmed · ✅ the run view picks a folder (default: the selected workspace), Phase 3 step 10 |
| A8 | Med | Saved agents | Clicking a Recent Execution adds an invisible tab to the dead tab system. After about 19 clicks this may throw. | `AgentRunsList.tsx:45,80-88`, `TabContext.tsx:176` | By reading · ✅ Recent runs open in a run viewer, Phase 3 step 10 |
| A9 | Med | Background | Three leftovers keep running: `OutputCacheProvider` polls `list_running_sessions` every 3 s forever, `TabContext` keeps persisting invisible tabs, and `resourceMonitor` runs a timer in both windows. | `outputCache.tsx:158-177`, `TabContext.tsx:142-168`, `main.tsx:26` | By reading · ✅ fixed `fd377ee` (all three removed) |
| A10 | Med | MCP | Claude Desktop import always fails on Windows. `claude mcp` runs in noir's own working directory, so local and project scopes hit the wrong folder. The list shows hardcoded transport, scope and "running" values. | `mcp.rs:99-108, 286-303, 472-489` | By reading · ✅ backend part `46542fb`; project folder and real list data in Phase 3 step 7 |
| A11 | Med | Commands | The view never passes a project path, so project commands are invisible. Renaming writes a new file and leaves the old one. Long lists are likely clipped and unscrollable. | `NoirShell.tsx:234`, `slash_commands.rs:370-373`, `SlashCommandsManager.tsx:303` | By reading · ✅ backend `591f14e`; project commands and scrolling in Phase 3 step 6 |
| A12 | Med | Terminal | The `listen()` race can leak data and exit listeners when a card closes quickly. `terminal_create` with an existing id overwrites it without killing the old process. A PTY exit doesn't remove its registry entry. | `TerminalPane.tsx:104-156`, `terminal.rs:154-166` | By reading · ✅ fixed `853de4e`, `9c16ee6` |
| A13 | Med | App settings | `saveSetting` never inserts new keys into SQLite (the update returns Ok on 0 rows). The localStorage mirror wins on read, so Storage › Reset doesn't reset. | `api.ts:1392-1442`, `storage.rs:279-286` | By reading · ✅ fixed `82db854` (appearance moved to prefs.json; the SQLite setting helpers are gone) |
| A14 | Med | Theme | Saved custom colours are not applied at startup (stale theme check). | `ThemeContext.tsx:88` | By reading · ✅ fixed `82db854` (the last appearance is applied before the first paint) |
| A15 | Med | Backend performance | Sync commands do heavy IO on the main thread: `get_usage_*` walks every JSONL, and `get_agent_statuses` rescans and line-counts every transcript. The status watcher repeats that scan every 4 s. | `usage.rs`, `status.rs:125-202, 282-295` | By reading · ✅ fixed `764dcdb`, `f471105` |
| A16 | Med | Saved-agent runner | Splits PATH on `:` and appends Unix directories, which mangles the Windows PATH. Uses `kill -TERM` on timeout. | `agents.rs:1683-1694, 1039-1052` | By reading · ✅ fixed `9847a76` |
| A17 | Low | Prefs | Rust uses default prefs until the main window mounts. `card_highlight` is sent but never read. | `status.rs:72`, `NoirShell.tsx:89-91` | By reading · ✅ fixed `94d4fd7` (card_highlight is now read by the frontend only, as before) |
| A18 | Low | Workspaces | Removing a picked folder leaves its pin behind. Session lists never refresh. A fetch error is cached as "No sessions". | `WorkspacesManager.tsx:223`, `WorkspaceSidebar.tsx:78-138` | By reading · ✅ fixed in Phase 3 step 2 (pins live in the workspaces store; session lists follow the projects poll; errors show) |
| A19 | Low | Threads, Usage | No stale-response guard, so a fast switch can show the wrong session or date range. | `ThreadView.tsx:78-89`, `UsageDashboard.tsx:91-166` | By reading · ✅ Threads in Phase 3 step 3 (history is a query keyed by session); Usage in step 8 (a query keyed by range) |
| A20 | Low | Dashboard | Project names are decoded lossily (`C--Users-NoirDev-dev-demo-app` shows as `demo/app`). | `DashboardView.tsx:28-32` | By reading · ✅ rows show the real folder name (`baseName(project_path)`), `4e47f33` |
| A21 | Low | Hardening | Any window can call all 97 commands. `read_claude_md_file` and `save_claude_md_file` accept any path. `storage_*` interpolates column names into SQL, and `storage_execute_sql` runs arbitrary SQL. | `build.rs`, `claude.rs:1244-1271`, `storage.rs:250-350` | By reading · ✅ `ad7ea74` (safe_join), `5cdf14d` (column names); ✗ per-window capabilities dropped 2026-12-10 (same-bundle windows, no remote content); file reads and writes limited to `~/.claude` (`files_read` / `files_write`, Phase 3 step 5); `storage_execute_sql` running any SQL is the SQL console, by design |
| A22 | Med | Bundle | Startup still preloads `editor-vendor` (1.7 MB) and `syntax-vendor` (636 KB), contrary to `BACKLOG.md` §3F. The likely cause is the `manualChunks` object in `vite.config.ts:49-58`, which also pins unused packages into chunks. | `dist/index.html` (built 2026-12-09) | Confirmed · ✅ fixed `dd7a08a` (startup loads 844 KB instead of ~3.2 MB) |
| A23 | Low | Rust tests | 5 of the 31 pre-existing unit tests fail: `test_issue_465_decode_{dot_folder,hyphen,mixed_separators,underscore}_in_path` and `test_resolve_project_path_falls_back_to_filesystem_without_sessions`. Seen while fixing A1/A2. | `cargo test --bin noir` at `23dfd25` | Confirmed (fails at `23dfd25`) · ✅ fixed `074891a` (test helper bug; the decoder was right) |

---

## Appendix B: dead and unwired code (kept for now)

Kept per the ground rule. Each item needs a later decision: **wire it in**, **keep it as is**, or **remove it**. The target structure gives each one a home inside its feature, so nothing stays orphaned in a flat folder.

**How this was measured:** a symbol-level TypeScript analysis from `main.tsx`. It follows barrel re-exports name by name, so a file only counts as live if something live uses one of its exports. "Live" means referenced from live code, not proven to run.

**Where it came from:** every dead file arrived in the initial opcode import (`5bba71d`). None was written for noir.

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
