# Survey: frontend state and events (snapshot at commit 1042c9f)

# noir frontend: inventory of state and cross-component communication

**Method.** I read every file cited below. I wrote a scratch import-graph script, `C:\Users\NoirDev\AppData\Local\Temp\claude\9e1a54d1db1c74d2\d79d7ca1-a37c-4dde-9c61-f3980bf03085\scratchpad\graph.js`. It starts from `src/main.tsx`, follows static and dynamic imports and `React.lazy`, ignores type-only imports, and resolves names imported through barrel files. Every "unused" and "unreachable" claim was then confirmed with grep. No repo files were modified.

**Build note.** `npm run build` is a production `vite build`, so StrictMode's double-run of effects (main.tsx:65) does not happen in the app as it actually runs.

## 0. What the running app can reach

**Reachable from main.tsx → App.tsx → NoirShell:**
- Shell: NoirShell, NoirTitlebar, WorkspaceSidebar, FileTreePanel, AgentGrid, TerminalPane, StartupIntro, FloatingWidget (floating window), ErrorBoundary, AnalyticsErrorBoundary.
- Lazy-loaded destinations: FileEditorMain, WorkspacesManager, ThreadView, DashboardView, Settings (+ ProxySettings, HooksEditor, StorageTab, ClaudeVersionSelector), CCAgents (+ AgentExecution, AgentRunsList, CreateAgent, IconPicker, ExecutionControlBar, StreamMessage, ToolWidgets), UsageDashboard, MCPManager (+ MCPServerList, MCPAddServer, MCPImportExport), SlashCommandsManager.
- Contexts: ThemeContext, TabContext.
- Hooks: useTabState, useTheme, useAnalytics, useLiveProjects.
- lib: api, apiAdapter, analytics/*, noirPrefs, outputCache, projectPaths, logError, terminalTheme, hooksManager (dynamic import).
- Services: tabPersistence, sessionPersistence.

**Unreachable (no live importer):**
- Components: AgentExecutionDemo, AgentRunOutputViewer, AgentRunView, AgentsModal, ClaudeBinaryDialog, ClaudeFileEditor, ClaudeMemoriesDropdown, FilePicker(.optimized), FloatingPromptInput, ImagePreview, PreviewPromptDialog, ProjectList, ProjectSettings, RunningClaudeSessions, SessionList(.optimized), SessionOutputViewer, SlashCommandPicker, TokenCounter, ToolWidgets.new, Topbar, UsageDashboard.original, WebviewPreview.
- `components/index.ts` (barrel, nothing imports it), `components/widgets/*`.
- ui primitives: radio-group, scroll-area, split-pane, tooltip-modern.
- Hooks: useApiCall, useDebounce, useLoadingState, usePagination, usePerformanceMonitor.
- lib: api-tracker, domVisibility, tauriEvents, tauriEventsCore.
- `stores/*` (both zustand stores).
- `hooks/index.ts` is imported by reachable code, but only `useTheme` and the analytics hooks are ever pulled from it. The other hooks it re-exports are never called.

## 1. localStorage / sessionStorage

There is no sessionStorage, IndexedDB, cookie, BroadcastChannel or `storage`-event use anywhere in `src/`.

| Key | Write sites | Read sites | Value shape | Parse guarded? | Status |
|---|---|---|---|---|---|
| `noir:agents` | AgentGrid.tsx:361 (effect on every `agents` change) | AgentGrid.tsx:107 (`loadAgents`) | `Agent[]` = `{key, id, name, cwd?, initCommand?, sessionId?}` | try/catch; `as Agent[]` cast, no shape check | live |
| `noir:mosaic` | AgentGrid.tsx:350 (only when `persist=true`: onRelease and reconcile; `""` when the tree is null) | AgentGrid.tsx:117 | react-mosaic n-ary tree, leaves = agent keys | try/catch; cast; `""` is treated as absent | live |
| `noir:workspace` | NoirShell.tsx:70 | NoirShell.tsx:40 | full `Project` snapshot `{id, path, sessions: string[], created_at, most_recent_session?}` or `null`; only `.path` is ever consumed | try/catch; cast | live |
| `noir:extraWorkspaces` | NoirShell.tsx:77 | NoirShell.tsx:49 | `string[]` (paths) | try/catch | live |
| `noir:hiddenProjects` | NoirShell.tsx:84 | NoirShell.tsx:58 | `string[]` of project **ids** (other path-based keys use **paths**) | try/catch | live (not in CLAUDE.md's key list) |
| `noir:pinnedWorkspaces` | WorkspaceSidebar.tsx:88 | WorkspaceSidebar.tsx:80 → `loadSet` :45 | `string[]` of paths | try/catch | live; only WorkspaceSidebar uses it (WorkspacesManager ignores pins) |
| `noir:prefs` | noirPrefs.ts:43 (`setPrefs`, called only from DashboardView.tsx:66) | noirPrefs.ts:21 (`getPrefs`), called from NoirShell.tsx:90, AgentGrid.tsx:320, :427, DashboardView.tsx:62 | `{cardHighlight, notify, tray, notifyFinish}` booleans | try/catch, merged over defaults | live. The same string is also a CustomEvent name (§2) |
| `app_setting:startup_intro_enabled` | api.ts:1422 (`saveSetting`, from Settings.tsx:697) | App.tsx:19 (direct synchronous read); api.ts:1396 (`getSetting`, from App.tsx:31 and Settings.tsx:104) | `"true"`/`"false"` | try; no parse | live mirror of a SQLite row |
| `app_setting:theme_preference` | api.ts:1422 (from ThemeContext.tsx:138) | api.ts:1396 (from ThemeContext.tsx:70) | `'dark'\|'gray'\|'light'\|'custom'`; cast, no validation | try | live mirror |
| `app_setting:theme_custom_colors` | api.ts:1422 (from ThemeContext.tsx:159) | api.ts:1396 (from ThemeContext.tsx:83) | JSON `CustomThemeColors` | `JSON.parse` at ThemeContext.tsx:86, inside try | live mirror |
| `noir_tabs_v2` | tabPersistence.ts:87 (via TabContext.tsx:143 debounced, :157 beforeunload, :167 effect cleanup); :192 (migration); removed at :168, :178 | tabPersistence.ts:108, :190 | `SerializedTab[]` | try; clears the key on parse error | **written at runtime** for an invisible tab system (§5) |
| `noir_active_tab_v2` | tabPersistence.ts:91; removed :169, :179 | tabPersistence.ts:109 | tab id string | inside try | same as above |
| `noir_tab_persistence_enabled` | tabPersistence.ts:44 (from the Settings.tsx:670 "Remember Open Tabs" switch) | tabPersistence.ts:35 (from Settings.tsx:101 and inside save/load) | `"true"`/`"false"` | getItem/setItem not wrapped in try | live UI control for a feature nobody can see |
| `noir_tabs` (legacy) | never written | tabPersistence.ts:188; removed :193 | old tab array | try | read-and-delete migration only |
| `noir_session_<sessionId>` | sessionPersistence.ts:36. Only caller is TabContext.tsx:89, which rewrites an **existing** entry after a successful load | sessionPersistence.ts:54 (from TabContext.tsx:79) | `{sessionId, projectId, projectPath, lastMessageCount?, scrollPosition?, timestamp}` | try plus field check | no live code creates new entries; legacy data only |
| `noir_session_index` | sessionPersistence.ts:42, :82, :138; removed :114 | sessionPersistence.ts:93 | `string[]` | try | only :42 is reachable at runtime; removeSession, clearAllSessions and cleanupOldSessions have no callers |
| `noir-analytics-settings` | consent.ts:118; removed :81 | consent.ts:21 | `{enabled, hasConsented, userId, sessionId, consentDate?}` | try | **dead**: `ConsentManager` is never instantiated |

Cross-file pairs:
- `noir:prefs`: written in noirPrefs.ts, read in AgentGrid, DashboardView and NoirShell.
- `app_setting:*`: written in api.ts; read in api.ts and directly in App.tsx:19.
- The tab keys are written through TabContext and read in tabPersistence.
- Written but never read: none in live code.
- Read but never written: `noir_tabs`, and in practice `noir_session_*`.

## 2. Window DOM events

| Event | Payload | Dispatch sites | Listener sites | Notes |
|---|---|---|---|---|
| `noir:open-agent` | `{cwd, initCommand?, name?}` | NoirShell.tsx:140 `{cwd}`; NoirShell.tsx:147-155 `{cwd, initCommand: "claude --resume <id>", name}` | AgentGrid.tsx:448-459 (removed in cleanup) | **`name` is ignored**: AgentGrid.tsx:451-452 always picks a generic name. Parent-to-child only (NoirShell renders AgentGrid directly) |
| `noir:focus-agent` | `{agentId}` or `{sessionId}` | NoirShell.tsx:96 (re-sends the Tauri `tray:focus-needs-you` event); NoirShell.tsx:240-242 (DashboardView `onJump`) | AgentGrid.tsx:430-437, removed :442 | Matches `agent.id` or the persisted `agent.sessionId`, then fullscreens that card. AgentGrid is always mounted, so the listener always exists |
| `noir:prefs` | full `NoirPrefs` | noirPrefs.ts:48 (`setPrefs`) | AgentGrid.tsx:427-428, removed :441 | The listener ignores `detail` and re-reads localStorage. Same string as the storage key |
| `noir:projects-changed` | plain `Event`, no detail | WorkspacesManager.tsx:50 (`notifyChanged`, called at :127 and :140) | useLiveProjects.ts:24, removed :28 | WorkspaceSidebar is never mounted on the Workspaces destination, so in practice only WorkspacesManager's own hook instance receives it |
| `claude-output` / `claude-complete` / `claude-error` | message / bool / string | apiAdapter.ts:343-413 (web-mode WebSocket path only) | none (the would-be consumer `tauriEvents.listen` is unreachable) | dead in the desktop app |
| `open-agent-execution`, `open-create-agent-tab` | `{agent, tabId}` / none | AgentsModal.tsx:117, :275 | none | dead (unreachable, no listener) |
| `claude-session-selected` | `{session, projectPath}` | RunningClaudeSessions.tsx:67-70, SessionList.tsx:110-113 | none | dead |
| `claude-not-found` | none | Topbar.tsx:72 | none | dead |

Other `window` listeners:
- main.tsx:15 `unhandledrejection` and :18 `error`, both global with no cleanup (intended).
- useLiveProjects.ts:23 `focus`.
- TabContext.tsx:161 `beforeunload`.
- useAnalytics.ts:381 `beforeunload` (inside `useAppLifecycle`, which nothing calls).
- `keydown` listeners in FileEditorMain.tsx:59 and in the unreachable FilePicker and SlashCommandPicker.

## 3. Tauri events on the frontend

There are no frontend `emit`, `once`, `emitTo` or window-level `.listen` calls. All `listen` calls import `@tauri-apps/api/event` directly. The wrapper `lib/tauriEvents.ts` / `tauriEventsCore.ts` (`createListen`, which falls back to DOM events in web mode) has **no importers**.

| Event | Backend emitter | Frontend site | Cleanup |
|---|---|---|---|
| `tray:focus-needs-you` (payload: agent id string) | main.rs:226 | NoirShell.tsx:94 | OK: `un.then(f=>f())` at :99 |
| `agent:attention` `{agentId, needs}` | status.rs:409-412 | AgentGrid.tsx:412 | OK at :439 |
| `agent:session` `{agentId, sessionId}` | status.rs:402-405 | AgentGrid.tsx:416. Writes `sessionId` and `initCommand` into agents, which then persist to `noir:agents` | OK at :440 |
| `status:update` (`SessionStatus[]`) | status.rs:290, :449 | DashboardView.tsx:82 | OK at :87 |
| `status:update` | same | FloatingWidget.tsx:27 (floating window) | OK at :29 |
| `terminal:data` `{id, data: base64}` | terminal.rs:143 (broadcast to all windows) | TerminalPane.tsx:109. Every pane gets every chunk and filters by id | **Race.** It is awaited inside an async IIFE and cleanup calls `unlistenData?.()` (:154). If the pane unmounts before `listen` resolves, the unlisten is still undefined, and the `disposed` check at :118 returns without unlistening, so the listener leaks |
| `terminal:exit` `{id}` | terminal.rs:154 | TerminalPane.tsx:112 | same race (:155) |
| `agent-output:<runId>`, `agent-error:<runId>`, `agent-complete:<runId>`, `agent-cancelled:<runId>` | agents.rs:947, :978, :1069/:1125, :1248 | AgentExecution.tsx:322, :335, :348, :375. Registered inside the run handler, only after `executeAgent` resolves | Stored in a ref only at :385, after all 4 awaits. Removed on unmount (:213-217), on re-run (:303) and on back (:456). Same small unmount-mid-await leak window |
| same four, keyed by run/session id | — | AgentRunOutputViewer.tsx:282-311, SessionOutputViewer.tsx:205-228 | unreachable |
| drag-drop | — | FloatingPromptInput.tsx:367 `webview.onDragDropEvent` | unreachable |

Backend events with no frontend listener: `claude-output`, `claude-error`, `claude-complete`, `claude-cancelled` (each with a `:<sid>` variant) from claude.rs:1525-1737; the global `agent-output`, `agent-error`, `agent-complete`; and `session-output-update` (agents.rs:1480).

## 4. zustand stores

| Store | Holds | Importers | Reachable |
|---|---|---|---|
| `stores/sessionStore.ts` (`useSessionStore`, :189) | projects, sessions by project, current session, session outputs, loading/error flags; actions call `api.listProjects`, `getProjectSessions`, `getClaudeSessionOutput` | **none** (grep for `stores/`, `useSessionStore`, `zustand` outside `stores/` is empty) | No |
| `stores/agentStore.ts` (`useAgentStore`, :238) | agentRuns, runningAgents, sessionOutputs, polling interval (:218) | **none** | No |

`stores/README.md` itself calls these "example implementations" whose API calls don't match. zustand (package.json:64) is used nowhere else.

## 5. React contexts

| Context | Provider | Consumers | Holds | Status |
|---|---|---|---|---|
| ThemeContext (ThemeContext.tsx:34) | App.tsx:51 (main window only; FloatingWidget is outside it) | `useTheme` (useTheme.ts) → Settings.tsx:83, StreamMessage.tsx:59, ToolWidgets.tsx:404/701/1129/1206/1295/1600. `ThemeMode` type → claudeSyntaxTheme.ts | theme, customColors, setTheme, setCustomColors, isLoading | live (§9) |
| TabContext (TabContext.tsx:39) | App.tsx:53 | `useTabState` (useTabState.ts:53) only | tabs[], activeTabId, add/remove/update/reorder | **mounted, behaves as dead, but still has side effects** (below) |
| OutputCacheContext (outputCache.tsx:39) | App.tsx:52 | `useOutputCache` in AgentRunOutputViewer and SessionOutputViewer, **both unreachable** | cache of agent-run outputs | No live consumers, **yet it polls** (below) |
| AgentCtx (AgentGrid.tsx:140) | AgentGrid.tsx:522 | AgentHeader (:153), TileBody (:252) via `useAgentCtx` (:141) | agents, attention, cardHighlight, snippingKey, fullscreenKey + callbacks | live, local to AgentGrid |
| TabsContext (ui/tabs.tsx:4) | ui `Tabs` | `TabsTrigger` / `TabsContent` | selected value | UI primitive |

**TabContext / useTabState / tabPersistence (opcode's old tab system).** No component renders tabs; nothing reads `tabs` for display. It is still mounted, and at runtime:

1. **On mount** it:
   - runs `migrateFromOldFormat` (TabContext.tsx:57);
   - runs `loadTabs` (:60);
   - when nothing is saved, creates a default `projects` tab (:113-124) and persists it;
   - when saved chat tabs exist (legacy data only), calls `api.listProjects()` once (:69) and rehydrates sessions from `noir_session_*` through `projectPaths.ts`.
2. **It saves on every change.** There is a 500 ms debounced save (:142), and the second effect's cleanup also saves synchronously on every `tabs`/`activeTabId` change, not just on unmount (:166-168). It also saves on `beforeunload`.
3. **useTabState is a hard dependency.** It throws without the provider, and two reachable components call it:
   - AgentExecution.tsx:97 uses only `updateTabStatus`. Every call is guarded by `if (tabId)`, and CCAgents.tsx:275-281 never passes `tabId`, so these calls never run.
   - AgentRunsList.tsx:45 `createAgentTab`. `handleRunClick` (:80-88) falls back to it because CCAgents.tsx:497-499 passes no `onRunClick`. **Clicking a run in Agents → Recent Executions adds an invisible tab.** That tab has status `running`, so it is filtered out of persistence.
4. Settings.tsx:658-680 shows a "Remember Open Tabs" switch that toggles `noir_tab_persistence_enabled`.

**OutputCacheProvider.**
- It auto-starts at mount (outputCache.tsx:174-178).
- Every 3 s (:162) it invokes `list_running_sessions`. For each running opcode agent run it also invokes `get_session_output` (:117).
- This runs for the life of the app, though nothing consumes the cache.
- Side bug: because of how its callbacks capture state, the first cleanup's `stopBackgroundPolling` sees a null interval. `isPolling` ends up `false` while the interval keeps running.

## 6. Direct `invoke(` outside lib/api.ts

All `api.ts` methods go through `apiCall` (no raw `invoke` inside api.ts).

| File:line | Command | Reachable |
|---|---|---|
| AgentGrid.tsx:365 | `register_agents` | yes |
| AgentGrid.tsx:398 | `capture_snip` | yes |
| AgentGrid.tsx:399 | `terminal_write` | yes |
| TerminalPane.tsx:95, :134 | `terminal_write` | yes |
| TerminalPane.tsx:119 | `terminal_create` | yes |
| TerminalPane.tsx:137 | `terminal_resize` | yes |
| TerminalPane.tsx:156 | `terminal_close` | yes |
| NoirShell.tsx:166 | `toggle_floating` | yes |
| NoirTitlebar.tsx:125 | `minimize_main_window` | yes |
| noirPrefs.ts:31 | `set_noir_prefs` | yes |
| DashboardView.tsx:71 | `get_agent_statuses` | yes |
| DashboardView.tsx:92 | `status_hooks_installed` | yes |
| DashboardView.tsx:98 | `uninstall_status_hooks` | yes |
| DashboardView.tsx:101 | `install_status_hooks` | yes |
| FloatingWidget.tsx:26 | `get_agent_statuses` | yes (floating window) |
| ProxySettings.tsx:43 | `save_proxy_settings` | yes |
| ProxySettings.tsx:69 | `get_proxy_settings` | yes |
| CCAgents.tsx:204 | `export_agent_to_file` | yes |
| AgentsModal.tsx:188 | `write_file` | no. Also **not registered** in main.rs |
| apiAdapter.ts:141 | generic (`apiCall`) | yes |

`get_noir_prefs` is registered (main.rs:407) but never called from the frontend.

**apiAdapter.ts.** This is opcode's web/phone-browser compatibility layer.
- `apiCall` (:134) first tries `invoke`.
  - **If invoke rejects** (any Rust `Err`), it logs a warning (:143) and **falls through to web mode**:
    - most commands: `fetch(window.location.origin + mapped "/api/..." endpoint)` (:65-129, map at :165-266, unknown commands become `/api/unknown/<cmd>`);
    - `execute_claude_code`, `continue_claude_code`, `resume_claude_code`: a WebSocket to `ws://<host>/ws/claude` (:291-417).
  - So the caller receives an HTTP or JSON-parse error instead of the original Rust error. The exact error text on `tauri.localhost` is **uncertain**; I did not run it.
- It `console.log`s every call with its params (:139). That includes file contents, e.g. `save_claude_md_file` (api.ts:566). It runs every 5 s from useLiveProjects and every 3 s from OutputCache.
- `isTauriRuntime` is imported only by FloatingPromptInput and tauriEvents, both unreachable.
- `initializeWebMode` (:423) and `getEnvironmentInfo` (:280) have no callers.
- Its only live user is `api.ts:1`.

## 7. Analytics, api-tracker, resourceMonitor

- **analytics/index.ts.** `AnalyticsService` is all no-ops (:30-72). The header says PostHog was removed, and there is no posthog/sentry dependency in package.json. `PerformanceTracker` (:85) keeps metrics in memory only and has no callers.
  - `analytics.initialize()` at main.tsx:23 is a no-op.
  - Live callers of `track`: AnalyticsErrorBoundary.tsx:35; the useAnalytics hooks in AgentExecution.tsx:104-106, MCPAddServer.tsx:41, MCPServerList.tsx:60, Settings.tsx:89, SlashCommandsManager.tsx:121; and resourceMonitor.
- **consent.ts.** `ConsentManager` is exported but never instantiated, so it is dead.
- **events.ts.** Pure event builders and sanitizers with no side effects.
- **resourceMonitor.ts.** `startMonitoring(120000)` at main.tsx:26 runs **in both windows**: it executes at module top level, before the floating-window check at main.tsx:56. Its `setInterval` (:45) is never stopped. Each tick it reads `performance.memory` and `performance.getEntriesByType('resource')`, builds an event, and calls the no-op `track` (:98-111). It logs once at start.
- **api-tracker.ts.** It wraps `api` with no-op tracking and has **no importers**, so it is dead.
- **useAnalytics.ts.** Thin no-op wrappers. `useComponentMetrics` and `useFeatureAdoptionTracking` only touch refs.
- **AnalyticsErrorBoundary** (main.tsx:70) sits inside `ErrorBoundary` (main.tsx:69). It catches render errors first and shows its own fallback, so the outer boundary is effectively shadowed.
- **Network: none possible from analytics.** The only frontend network code is in apiAdapter, and it targets `window.location.origin` only. The CSP is `connect-src 'self' ipc: https://ipc.localhost` (tauri.conf.json:28). The frontend never imports `@tauri-apps/plugin-http`. `tauri-plugin-http` is in Cargo.toml:36 and in the capabilities file but is not `.plugin()`-registered in main.rs.

## 8. hooks and services

| File | What it does | Used by | Status |
|---|---|---|---|
| hooks/index.ts | barrel | AgentExecution:35, MCPAddServer:10, MCPServerList:22, Settings:29, SlashCommandsManager:32, StreamMessage:15, ToolWidgets:55 (live); SlashCommandPicker:21 (unreachable) | partly used |
| useAnalytics.ts | no-op tracking hooks | see §7 | live but does nothing |
| useApiCall.ts | loading/error wrapper | barrel only | **unused** |
| useDebounce.ts | debounce value/callback | barrel only | **unused** |
| useLoadingState.ts | async state | barrel only | **unused** |
| usePagination.ts | client paging | SessionList.optimized.tsx:129 (unreachable) | **unused** |
| usePerformanceMonitor.ts | render timing → no-op analytics | barrel only | **unused** |
| useLiveProjects.ts | polls `list_projects` every 5 s, on window focus and on `noir:projects-changed`; then `existing_dirs` whenever the projects array changes (so also about every 5 s) | WorkspaceSidebar.tsx:76, WorkspacesManager.tsx:83 | live, one instance per mount |
| useTabState.ts | facade over TabContext | AgentExecution.tsx:97, AgentRunsList.tsx:45 (live); AgentRunOutputViewer.tsx:60, AgentsModal.tsx:41 (unreachable) | live but effectively dead (§5) |
| useTheme.ts | `useThemeContext` alias | see §5 | live |
| services/tabPersistence.ts | tab localStorage I/O | TabContext.tsx:57/60/143/157/167/254, Settings.tsx:101/670 | live (invisible feature) |
| services/sessionPersistence.ts | per-session restore records | TabContext.tsx:79/89/98 only | legacy-only path. `removeSession`, `clearAllSessions`, `cleanupOldSessions`, `isSessionRestorable`: **no callers** |

## 9. noirPrefs and the theme system

**noirPrefs data flow:**
1. DashboardView toggles (DashboardView.tsx:148-173) call `updatePref` (:63), which updates local `prefs` state (:62) and calls `setPrefs`.
2. `setPrefs` writes localStorage (noirPrefs.ts:43), calls `pushPrefs` → `invoke set_noir_prefs` (:31), and dispatches `noir:prefs` (:48).
3. AgentGrid's listener (:427) re-reads `cardHighlight` into its own state (:320).
4. NoirShell.tsx:89-91 pushes the stored prefs to Rust once, on mount.

The Rust copy (`StatusState.prefs`, status.rs:72) is **in memory only**. It falls back to defaults on every launch until NoirShell mounts, and the floating window never pushes. Rust reads `notify_on_attention`, `notify_on_finish` and `tray_badge` (status.rs:414, :424, :435). **`card_highlight` is sent but never read by Rust**; only AgentGrid uses it.

**Sources of truth for noir prefs:** localStorage, DashboardView state, AgentGrid `cardHighlight` state, and Rust memory. They are kept in sync by the push and the event, never by reading back.

**Theme data flow:**
- `ThemeProvider` starts at `'gray'` (ThemeContext.tsx:61) while index.html:2 has `class="dark"`.
- `api.getSetting` (api.ts:1392) returns the **localStorage mirror** `app_setting:*` when it exists and only otherwise reads SQLite `app_settings` through `storageReadTable` (:1402).
- `saveSetting` writes the mirror first, then SQLite (:1417-1436).
- So once the mirror exists, the DB row is effectively write-only for these keys. Editing or resetting `app_settings` from Settings → Storage (StorageTab; storage.rs:467 drops the table) does not touch the mirror, and the mirror wins on the next read.

**Theme bug:** ThemeContext.tsx:88 checks a stale `theme` (always `'gray'` at that point). Saved custom colors are therefore never applied at startup when the saved theme is `custom`; the defaults are applied at :75 instead.

**Theme copies:**
- Context state.
- localStorage mirror.
- SQLite row.
- `<html>` classes (:107-110).
- Two things ignore the theme entirely: the terminal theme is hardcoded (terminalTheme.ts:9-10), and FloatingWidget uses fixed zinc classes with no provider.
- Unrelated to theme but stored the same way: the startup-intro pref has the same dual store. App.tsx:19 reads the mirror directly, then App.tsx:31; Settings.tsx:94/104 keep their own state.
- Proxy settings and the claude binary path live only in SQLite (Rust reads them directly, proxy.rs:46, claude_binary.rs:45).
- Settings is split by location: noir prefs live in DashboardView, app_settings prefs live in Settings.

## 10. Component-local state that is effectively global, and prop drilling

**NoirShell holds app-wide state in `useState`** (only the three workspace-list values are persisted):

| State | Line | Persisted as | Consumed by |
|---|---|---|---|
| `dest` | :36 | — | NoirTitlebar `active` |
| `collapsed` | :37 | — | panel visibility |
| `workspace` | :38 | `noir:workspace` | WorkspaceSidebar `activePath` :174, AgentGrid `cwd` :193 |
| `extraWorkspaces` | :47 | `noir:extraWorkspaces` | WorkspaceSidebar :176, WorkspacesManager :205 |
| `hiddenProjects` | :56 | `noir:hiddenProjects` | WorkspaceSidebar :177, WorkspacesManager :206 |
| `session` | :65 | — | WorkspaceSidebar `activeSessionId` :175, ThreadView :215 |
| `selectedFile` | :66 | — | FileTreePanel :171, FileEditorMain :231 |

Callbacks `addWorkspace`, `removeWorkspace`, `toggleHiddenProject`, `openWorkspace`, `openTerminal`, `resumeInTerminal` go to WorkspaceSidebar and WorkspacesManager (one level). NoirShell → AgentGrid communication is via window events, not props or refs.

**AgentGrid** owns `agents`, `tree`, `attention`, `cardHighlight`, `fullscreenKey` and `home` (:311-320). It exposes them only inside its subtree through AgentCtx, and outward only to the backend (`register_agents`).

**WorkspaceSidebar** owns `pinned` (:80, persisted) and a per-project sessions cache (:78).

**Pass-through chains (props carried through components that don't use them):**
- FileTreePanel `selected`/`onSelect` → `FileTree` `selectedPath`/`onSelect` (FileTreePanel.tsx:92-115 → :59-63, recursive). FileTreePanel itself does not use them.
- StreamMessage `onLinkDetected` → `CommandOutputWidget` (StreamMessage.tsx:358). AgentExecution never supplies it (:783, :924).
- AgentGrid `home` → TerminalHost → TerminalPane `cwd` fallback. TerminalHost also uses it for its label, so this is not a pure pass-through.

**Dead props:**
- `onBack` is required by UsageDashboard (:20; destructured as `({ })` at :30), MCPManager (:16) and Settings (:36), and NoirShell passes it (:232, :233, :246). None of the three uses it.
- `tabId` on AgentExecution and `onRunClick` on AgentRunsList are never passed by CCAgents.

All other chains are a single level and the props are used.

## 11. Duplicated state and fetches

| Data | Copies |
|---|---|
| ~/.claude project list | useLiveProjects state (useLiveProjects.ts:13), one instance in WorkspaceSidebar.tsx:76 and another in WorkspacesManager.tsx:83, each polling every 5 s while mounted (never both at once); TabContext.tsx:69 one-shot (legacy restore); sessionStore.ts:9/55 (dead) |
| Missing-folder set | useLiveProjects.ts:14, per instance |
| Per-project sessions | WorkspaceSidebar.tsx:78/130 and WorkspacesManager.tsx:85/103, each fetched on expand and cached for the component's lifetime with no refresh; `Project.sessions` ids inside every Project, plus a stale snapshot inside `noir:workspace`; sessionStore.ts:10 (dead) |
| Selected session | NoirShell.tsx:65 only. Deleting it in WorkspacesManager (:138) does not clear it |
| Agent cards | AgentGrid `agents` (:311) + `agentsRef` (:322) + `noir:agents` + Rust `agent_names` (status.rs:68, through AgentGrid.tsx:365) |
| Agent → session link | AgentGrid `agent.sessionId`/`initCommand` (persisted, :416-425) + Rust `agent_sessions` (status.rs:71) |
| Needs-you / attention | Rust `agent_attention` and `attention` (status.rs:65-67); AgentGrid `attention` (:319), event-driven only and never seeded at mount, so lost on reload; DashboardView `sessions[].attention` (:59); FloatingWidget `sessions` (:23) |
| Session statuses | Rust `StatusState.sessions` (status.rs:63); DashboardView.tsx:59; FloatingWidget.tsx:23. Each calls `get_agent_statuses` and listens to `status:update` itself. The `SessionStatus` interface is duplicated at DashboardView.tsx:7 and FloatingWidget.tsx:8 |
| Noir prefs | 4 copies (§9) |
| Theme / startup intro | context or component state + localStorage mirror + SQLite (§9) |
| Home directory | AgentGrid.tsx:316/340 and FileTreePanel.tsx:99/102, each calling `get_home_directory` |
| Running opcode agent runs | OutputCacheProvider (outputCache.tsx:54, 3 s poll); CCAgents runs (CCAgents.tsx:104); agentStore (dead) |
| Saved agents (SQLite) | CCAgents.tsx:90; AgentsModal.tsx:65 (dead) |
| Usage stats | module-level `dataCache` Map with a 10-minute TTL (UsageDashboard.tsx:24) |

**Duplicated helper logic:**
- `baseName`: AgentGrid.tsx:55, WorkspaceSidebar.tsx:34, WorkspacesManager.tsx:41.
- `synthProject`: WorkspaceSidebar.tsx:39, WorkspacesManager.tsx:46, plus inline in NoirShell.tsx:105 and :220-225.
- Folder-picker dialog: NoirShell.tsx:129, WorkspaceSidebar.tsx:116, WorkspacesManager.tsx:115.

## Uncertain items
- The exact error a caller sees when `apiCall` falls back to `fetch` against `tauri.localhost` after an invoke failure. Inferred from reading the code, not executed.
- Whether any machine still holds legacy `noir_session_*` or `noir_tabs` data, which is what would activate TabContext's restore path.
