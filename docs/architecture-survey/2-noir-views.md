# Survey: noir-built views (snapshot at commit 1042c9f)

# noir frontend: per-destination audit (read-only, nothing modified)

Paths are relative to `C:\Users\NoirDev\dev\noir\src`. "Possible" means I worked it out from reading the code but did not run it.

## 0. Shell-level tree and shared plumbing

```
main.tsx (76)
├─ [label=="floating"] FloatingWidget.tsx (84)        ← no ErrorBoundary, no ThemeProvider
└─ ErrorBoundary (84) → AnalyticsErrorBoundary (86) → App.tsx (62)
   ├─ ThemeProvider (contexts/ThemeContext 188) → OutputCacheProvider (lib/outputCache 194) → TabProvider (contexts/TabContext 287)
   ├─ NoirShell.tsx (253)
   │  ├─ NoirTitlebar.tsx (149)
   │  ├─ left panel: WorkspaceSidebar.tsx (369) [code, threads] | FileTreePanel.tsx (118) [files]
   │  ├─ AgentGrid.tsx (594) [always mounted, hidden via display:none] → TerminalPane.tsx (185)
   │  └─ <Suspense> → WorkspacesManager (358) | ThreadView (181) | FileEditorMain (99) | DashboardView (210) | inherited views
   └─ StartupIntro.tsx (104)
```

**NoirShell.tsx responsibilities**
- 13-27: implicit route table, made of lazy imports.
- 36-66: all cross-destination state: `dest`, `collapsed`, `workspace`, `extraWorkspaces`, `hiddenProjects`, `session`, `selectedFile`.
- 38-64 + 68-88: three copies of localStorage load/save boilerplate.
- 89-91: pushes prefs to the backend.
- 93-101: Tauri `tray:focus-needs-you` → `setDest` + dispatches `noir:focus-agent`.
- 103-156: workspace/session domain actions.
  - 127-134: folder dialog.
  - 140 and 147-155: dispatch `noir:open-agent`.
- 166: raw `invoke("toggle_floating")`.
- 169-248: layout plus a conditional `dest ===` chain. 203-246 is mis-indented inside Suspense.
- Inline adapters:
  - 181-185: `onOpenSession`.
  - 217-227: builds a fake `Project` from a `Session`.
  - 238-243: `onJump` → `noir:focus-agent`.
- `noir:workspace` persists the whole `Project`, including its `sessions` array snapshot, but only `.path` is read (174, 193). `collapsed` is not persisted.

**NoirTitlebar.tsx responsibilities**
- 23-36: `Destination` type and `DESTS_WITH_PANEL`. This is routing config sitting in a presentational file.
- 45-57: nav config.
- 66-82: `navBtn` render function.
- 124-144: window controls. Minimize uses the custom `invoke("minimize_main_window")` (hides to tray); maximize/close use the window API directly. None of the three have a `.catch` (125, 132, 139).
- The maximize `title` is always "Maximize" (133).
- `onToggleSidebar` is live on destinations that have no panel. The state carries over, so Code can come back collapsed.

**App.tsx**
- 14-25: reads `app_setting:startup_intro_enabled` from localStorage. `api.getSetting` does the same cache read again (api.ts:1395-1400).
- 52-53: `OutputCacheProvider` and `TabProvider` serve only the inherited Agents path. TabProvider still creates and persists a default "Projects" tab on every launch (TabContext.tsx:111-124, 131-150).

**main.tsx**
- 22-26: `analytics.initialize()` is a no-op, but `resourceMonitor.startMonitoring(120000)` runs in both windows.
- 28-37: macOS class detection. Dead, since the app is Windows-only.
- 3: `App` is a static import, so the floating window also loads the full main module graph.

## 1. Workspaces → WorkspacesManager.tsx (358)

**Tree:** WorkspacesManager → `MissingBadge` (52-61, local) → `ui/button` (64) + `ui/dialog` (118). These are the only shadcn primitives used anywhere in noir's own destinations.
- Data: `hooks/useLiveProjects.ts` (51), shared with WorkspaceSidebar, plus `api.getProjectSessions/deleteProject/deleteSession`.

**Mixed responsibilities**

| Lines | Responsibility |
|---|---|
| 41-50 | Helpers: `baseName`, `synthProject`, `notifyChanged` |
| 83-95 | Data + UI state; `markBusy` set-toggle |
| 97-111 | Lazy session fetch and expand state machine |
| 113-120 | Folder dialog |
| 122-146 | Mutations, with `window.alert` errors (129, 142) and a `noir:projects-changed` dispatch |
| 148-165 | Confirm-dialog builders |
| 167-172 | Dedupe derivation |
| 174-189 | Header |
| 199-231 | Picked-folder rows |
| 234-330 | Project rows plus nested sessions |
| 333-355 | Confirm dialog |

**Data loading**
- Projects come from `useLiveProjects`: a 5s `setInterval`, a window `focus` listener, and `noir:projects-changed`.
- There is no loading state for the project list. The initial `[]` shows "No workspaces yet" (192-196) until the first poll returns.
- A failed `listProjects` sets `[]` (useLiveProjects.ts:19). The same empty state then appears and all rows vanish until the next poll.
- Sessions show "Loading…" (302). A fetch error caches `[]` permanently and shows "No sessions."
- `notifyChanged` (50, 127, 140) has only one listener, the manager's own `useLiveProjects`, because WorkspaceSidebar is never mounted at the same time. In effect it is "refresh myself".

**Observations**
- Missing folders get a badge and the open button is disabled (209, 216, 239, 275). The sidebar instead drops missing rows entirely (WorkspaceSidebar.tsx:169).
- `disabled:pointer-events-none` (218, 277) suppresses the "Folder no longer exists" `title` tooltip.
- Remove (223) doesn't clean the pinned set. That cleanup exists only in WorkspaceSidebar.tsx:149-157, so stale `noir:pinnedWorkspaces` entries are left behind.
- `busy` only disables buttons; there is no progress UI.

## 2. Code → AgentGrid.tsx (594) + TerminalPane.tsx (185) + WorkspaceSidebar.tsx (369)

**Tree**
- AgentGrid contains:
  - `AgentCtx` (127-145)
  - `AgentHeader` (152-248)
  - `TileBody` (251-254)
  - `TerminalHost` (262-295): portal + DOM reparenting → TerminalPane
- External pieces: react-mosaic, `assets/mosaic-noir.css` (semantic tokens), and `lib/terminalTheme.ts` (47) + `assets/terminal.css` (34) via TerminalPane.
- Uses `lib/noirPrefs` and `lib/logError`.
- WorkspaceSidebar is shared with Threads. It is the same element position, so it stays mounted across Code↔Threads but resets when you visit any other destination or toggle collapse.

**AgentGrid responsibilities**

| Lines | Responsibility |
|---|---|
| 30-59 | Agent model, `NAMES`, `baseName` |
| 61-103 | Pure layout-tree algebra (`addLeaf`/`removeLeaf`/`reconcileTree`) |
| 105-123 | localStorage load (`noir:agents`, `noir:mosaic`) |
| 147-248 | Header: presentation, rename editing, react-dnd drag wiring, needs-you derivation |
| 256-295 | Terminal portal, plus the footer (289-291), which hardcodes "· claude" |
| 326-337 | DOM container registry, created during render |
| 339-343 | Home-dir fetch |
| 345-355 | Mosaic persistence |
| 357-368 | Agents persistence + `invoke("register_agents")` |
| 370-374 | Tree reconcile |
| 376-407 | Actions; `snip` = capture + `terminal_write` + transient note |
| 409-444 | Tauri `agent:attention`/`agent:session` (session → `initCommand` rewrite is business logic), window `noir:prefs`, `noir:focus-agent` |
| 446-460 | Window `noir:open-agent` → creates an agent |
| 505-520 | Toolbar |
| 524-548 | Empty states |
| 551-587 | Mosaic, terminal layer, fullscreen overlay |

**TerminalPane responsibilities:** one 100-line mount effect (60-162) covering:
- xterm construction
- clipboard keymap (77-102)
- Tauri listeners (104-117)
- PTY create (119-130)
- input/resize forwarding (133-138)
- ResizeObserver (140-147)
- cleanup (149-160)

The refit effect is at 164-176.

**WorkspaceSidebar responsibilities**

| Lines | Responsibility |
|---|---|
| 34-53 | Helpers |
| 76 | `useLiveProjects` |
| 77-84 | State, including persisted `pinned` (80) |
| 86-92 | Pinned persistence |
| 94-112 | Single- vs double-click timer disambiguation |
| 114-121 | Folder dialog |
| 123-138 | Lazy session fetch, which also calls `onSelect` (124) |
| 140-157 | Pin and remove |
| 159-173 | Row derivation: dedupe, missing, hidden, pinned-only, search, sort |
| 175-249 | Header and search |
| 251-366 | Rows and session sub-list |

**Data loading**
- AgentGrid: synchronous localStorage init, one `api.getHomeDirectory`, Tauri events, window events. No loading UI.
- Sidebar: same pattern as Workspaces.

**Observations**
- Pin ownership is split: pinned lives in the sidebar, hidden lives in the shell.
- The empty state demands a folder when there's no `cwd` (527-536), but the header "+ Agent" (514-519) works without one.
- Stale comments:
  - WorkspaceSidebar.tsx:147-148 says ~/.claude projects are "never hidden", but line 170 filters `hiddenProjects`.
  - The docstring at 55-63 describes hiding, but this component has no hide action.

## 3. Threads → ThreadView.tsx (181) + WorkspaceSidebar

**Tree:** ThreadView only. Helpers `truncate` (11-13) and `renderEntry` (16-64) are local. Uses `api.loadSessionHistory`.

**Responsibilities**
- 16-64: JSONL transcript normalisation. This is domain parsing, typed `any`.
- 78-89: fetch.
- 91-97: empty state.
- 103-122: header with back and resume buttons.
- 123-178: bubble, tool and result rendering.

**Data loading**
- `useEffect` + `api.loadSessionHistory`, keyed on `session.id` / `project_id`.
- No cancellation and no live refresh.
- An error becomes `[]` and shows "No messages in this session.", so errors look the same as empty sessions.
- The previous session's entries stay visible under the new header while loading, because `entries` isn't cleared at 83.
- Messages use index keys (130).

**Props**
- `onBack` is used (106) and always goes to "code".
- `onResume` is optional, but the guard at 113 is effectively dead: the component returns early when `session` is null.

## 4. Files → FileTreePanel.tsx (118) + FileEditorMain.tsx (99)

**Tree**
- FileTreePanel → recursive `FileTree` (19-89).
- FileEditorMain → CodeMirror + `langExt` (9-14).
- `selectedFile` state lives in NoirShell.

**Responsibilities**
- FileTree:
  - 23-37: fetch plus sort.
  - 43-88: render, with inline padding styles at 61 and 70.
  - Collapsing a folder unmounts its child `FileTree` (76), which loses nested expansion state and refetches.
- FileTreePanel:
  - 101-106: home fetch.
  - The `.catch(() => setRoot(".claude"))` at 105 is dead: `api.getHomeDirectory` never rejects; it returns "/" (api.ts:352-359), which gives root `//.claude`.
  - 108-116: layout.
- FileEditorMain:
  - 22-37: load.
  - 39-50: save; the error is swallowed at 45-46.
  - 52-61: global `window` Ctrl+S.
  - 85-95: editor, with `theme="dark"` hardcoded (87) and an inline style (89).
  - Uses `api.readClaudeMdFile` / `saveClaudeMdFile` for any file. The wrappers are misnamed for this use.

**Loading, error and empty states**
- Tree: loading shows "…" (40). An error becomes `[]` silently, and empty directories render nothing.
- Editor: no loading state. A read error is written into the editor content (34).

## 5. Dashboard → DashboardView.tsx (210)

**Tree:** DashboardView → local `StatusDot` (34-45). Helpers `relativeTime` (17-26) and `decodeProject` (28-32). Uses `lib/noirPrefs`.

**Responsibilities**
- 7-15: `SessionStatus` type, duplicated in FloatingWidget.
- 59-67: prefs persistence via `setPrefs`.
- 69-89: raw `invoke("get_agent_statuses")` + `listen("status:update")`. The backend pushes every 4s (status.rs:290).
- 91-107: hooks installed check and install/uninstall. This is config mutation; errors are swallowed at 104-106.
- 113-141: header (counts, hooks toggle, refresh).
- 143-177: notification-pref checkboxes, using raw `<input type=checkbox>` although `ui/switch` exists. These are settings UI living in the dashboard; Settings has no equivalent.
- 179-207: list.

**Naming:** the title "Agents" (118) clashes with the nav label "Dashboard" (NoirTitlebar.tsx:56) and with the separate "Agents" destination (NoirTitlebar.tsx:49).

**Props**
- `onBack` is used (115) and always goes to "code".
- `onJump` is optional, but the shell always passes it, so the guards at 189-193 are dead.

## 6. Floating widget → FloatingWidget.tsx (84)

- Its own `SessionStatus` copy (8-16), plus the same invoke + listen as the Dashboard (25-31) and the same counts (33-34). Everything is in one component.
- Error handling: `logError`. No loading state.
- The empty text "No active sessions." (63) is wrong: the list includes idle sessions.
- `getCurrentWindow().hide()` (54) has no catch.
- Uses its own zinc palette throughout (38-79). It can't follow the theme anyway, because main.tsx:66-67 renders it without ThemeProvider.

**StartupIntro.tsx (104)**
- Pure presentation.
- Imports its logo from `../../src-tauri/icons/icon.png` (2). That file differs from `assets/noir-logo.png`, which the titlebar (NoirTitlebar.tsx:21) and favicon (main.tsx:11) use.

---

## 7. Cross-cutting

### 7.1 Data-loading patterns compared

| Dest | Mechanism | Live? | Loading | Error | Empty |
|---|---|---|---|---|---|
| Workspaces | `useLiveProjects` (api.ts) + on-demand sessions | 5s poll + focus + event | none (list), "Loading…" (sessions) | `[]` → looks empty; `alert` on delete | centered py-6 |
| Code sidebar | same hook | 5s poll | sessions only | `[]` cached forever | 3 text variants |
| Code grid | localStorage + raw invoke + Tauri events | events | none | note text (snip) | 2 CTA variants |
| Threads | useEffect + api.ts | no | text | → "No messages" | centered |
| Files | per-node useEffect + api.ts | no | "…" / none | silent / written into editor | centered (editor), none (tree) |
| Dashboard | raw invoke + `listen` | backend push 4s | text | swallowed | text |
| Floating | raw invoke + `listen` | push | none | logError | text |

- noir-specific commands are always raw `invoke`: `register_agents`, `capture_snip`, `terminal_*`, `get_agent_statuses`, the hooks commands, `toggle_floating`, `minimize_main_window`, `set_noir_prefs`. Inherited commands go through `api.ts` → `apiAdapter.apiCall`.
- Nothing uses the existing `hooks/useApiCall.ts` (115) or `hooks/useLoadingState.ts` (47); grep finds no importers outside `hooks/`.
- The zustand stores (`stores/agentStore.ts` 239, `stores/sessionStore.ts` 190) have no importers. `stores/README.md` calls them "example implementations".
- `apiAdapter.apiCall` (apiAdapter.ts:137-160): in Tauri, a failed invoke falls through to a REST `fetch` against `window.location.origin`, so callers get the fallback's error rather than the backend's message (e.g. the alerts at WorkspacesManager:129/142). It also `console.log`s every call (139); with the 5s poll that means continuous log noise (plus backend `log::info` at claude.rs:632).

### 7.2 Duplicated logic and UI

| What | Copies |
|---|---|
| `baseName` | AgentGrid:55-59, WorkspaceSidebar:34-37, WorkspacesManager:41-44. DashboardView:28-32 uses a different, lossy `decodeProject` |
| `synthProject` / fake Project | WorkspaceSidebar:39-41, WorkspacesManager:46-48, NoirShell:105, NoirShell:220-225 |
| Folder picker | NoirShell:127-134, WorkspaceSidebar:114-121, WorkspacesManager:113-120 |
| Expand + lazy session fetch state | WorkspaceSidebar:77-79 + 123-138, WorkspacesManager:84-86 + 97-111 |
| Session sub-list (Loading / list / "No sessions.") | WorkspaceSidebar:334-361, WorkspacesManager:299-327 |
| Extras-vs-projects dedupe | WorkspaceSidebar:162-163, WorkspacesManager:169-170 |
| Immutable Set toggle | NoirShell:115-120, WorkspaceSidebar:140-145 and 151-156, WorkspacesManager:90-95 |
| localStorage JSON try/catch | NoirShell:38-46, 47-55, 56-64, 68-74, 75-81, 82-88; AgentGrid:105-113, 115-123, 348-354, 360-364; WorkspaceSidebar:43-51, 86-92; noirPrefs.ts:19-27, 42-46; App:16-23 |
| `SessionStatus` type (mirrors status.rs:29-37) | DashboardView:7-15, FloatingWidget:8-16 |
| Status feed subscribe | DashboardView:69-89, FloatingWidget:25-31 |
| active/attention counts | DashboardView:109-110, FloatingWidget:33-34 |
| Count legend dots | DashboardView:120-125, FloatingWidget:45-52 |
| Status-dot colour logic, with inconsistent rules | DashboardView:35-40 pulses when active even if attention, idle = zinc-500; FloatingWidget:67-73 pulses only active and not attention, idle = zinc-600; AgentGrid:176-178 pulses amber on needs-you |
| Back button | ThreadView:106-108, DashboardView:115-117 (identical) |
| Destination header bar `flex items-center gap-3 px-4 py-2 border-b border-border/50` | ThreadView:105, DashboardView:114, FileEditorMain:73. Different: WorkspacesManager:176 (`px-5 py-3 …/60`), AgentGrid:507 (`px-3 py-1.5`) |
| Centered placeholder | ThreadView:93, FileEditorMain:65, NoirShell:198 |
| Left-panel shell and heading | WorkspaceSidebar:176-180, FileTreePanel:109-112 (identical classes) |
| Pill button `px-2 py-1 rounded-md text-xs bg-white/5 hover:bg-white/10` | AgentGrid:516, 532, 542; ThreadView:116; DashboardView:132; WorkspacesManager:185 (`/10`, `/15`) |
| `listen(...)` + `un.then(f=>f())` | NoirShell:94-100, AgentGrid:412-440, DashboardView:82-88, FloatingWidget:27-30. TerminalPane:104-117 uses an await variant (see bug 5) |
| `getHomeDirectory` fetched separately | AgentGrid:340, FileTreePanel:101-106 |
| "Loading…" literal | WorkspaceSidebar:337, WorkspacesManager:302, ThreadView:124, DashboardView:180, NoirShell:199; FileTreePanel:40 uses "…" |

### 7.3 Props and events
- **Callbacks that only forward window events**, all built in NoirShell:
  - `onOpenTerminal` (137-141) → `noir:open-agent`
  - `onResumeInTerminal` (144-156) → `noir:open-agent`
  - ThreadView `onResume` (217-227) → `noir:open-agent`
  - Dashboard `onJump` (238-243) → `noir:focus-agent`
  - The tray listener (96) → `noir:focus-agent`
- NoirShell renders AgentGrid directly, yet drives it only through global events (AgentGrid:437, 458).
- **Dead payload field:** `noir:open-agent.name` is sent (NoirShell:152) but deliberately ignored (AgentGrid:451-452), although CLAUDE.md documents it.
- **Event inventory:** `noir:open-agent`, `noir:focus-agent`, `noir:projects-changed` (WorkspacesManager:50 → useLiveProjects:24), `noir:prefs` (noirPrefs.ts:48 → AgentGrid:428).
- **Wide props, one level deep:**
  - WorkspaceSidebar takes 10 props (NoirShell:174-187).
  - WorkspacesManager takes 6 (204-211).
  - `extraWorkspaces`, `hiddenProjects` and add/remove are passed to both.
- **Optional props that are always passed:**
  - AgentGrid `onPickWorkspace` (309, 531)
  - DashboardView `onJump` (57)
  - ThreadView `onResume` (73)
  - WorkspaceSidebar `extraWorkspaces` / `hiddenProjects` (20-22), which forces the defensive `?? []` / `?.` at 163 and 170 and the `| undefined` parameter on `useLiveProjects`
- **TerminalPane unused or redundant props:**
  - `command` (17), `args` (18), `onExit` (25) are never passed.
  - `visible` is always `true` (AgentGrid:286), so the `display:none` branch (182) and the refit/focus effect (165-176) never toggle.
  - The `id` fallback (58) is unused.
  - `noirAgentId` always equals `id` (AgentGrid:282-283).
- **`onBack`:** used by ThreadView and DashboardView. It is hardwired to "code" (NoirShell:216, 237, plus the inherited views at 230-246). Per BACKLOG §3A, the top nav already serves as the exit.

### 7.4 Styling (CLAUDE.md requires semantic tokens)

The theme defines `--color-destructive` but no success or warning tokens (styles.css:84-104), so every status colour is hardcoded. Light themes exist (`.theme-light` 168, `.theme-white` 222), and in them `bg-white/5` and `bg-white/10` are effectively invisible.

- **`bg-white/x` hover/selected states:**
  - NoirTitlebar:76, 77, 99, 117, 127, 134
  - AgentGrid:516, 532, 542
  - WorkspaceSidebar:190-191, 208, 233, 239, 271, 315, 326, 349-350
  - WorkspacesManager:185, 202, 210, 218, 225, 243, 268, 277, 284, 292, 307, 317
  - ThreadView:116, 134
  - DashboardView:132, 191
  - The semantic `hover:bg-accent/50` is used only at ThreadView:106, FileTreePanel:58, FileEditorMain:78, DashboardView:115 and 138. So there are two hover conventions, and two selection conventions: `bg-accent` (FileTreePanel:59) vs `bg-white/10`.
- **amber/green/zinc status colours:** AgentGrid:177, 206; WorkspaceSidebar:200, 204, 306, 315, 317; WorkspacesManager:55; DashboardView:35, 121, 124, 132; FloatingWidget:38-79 (the whole widget).
- **`red-400` instead of `text-destructive`:** AgentGrid:238, WorkspaceSidebar:326, WorkspacesManager:225, 292, 317. NoirTitlebar:141 uses `red-600`, which follows the Windows close-button convention.
- **ThreadView:** `bg-black/30` (151), `bg-black/20` (165), `text-amber-300/90` (152), `text-zinc-300` (156), `text-zinc-400` (169).
- **Hex values:**
  - terminalTheme.ts:10 `#0b0b0e`, plus a commented-out palette at 11-33.
  - terminal.css:3, 17, 25, 27, 30 (`#0b0b0e`, `#3f3f46`, `#52525b`).
  - So the terminal stays dark in light themes. FileEditorMain:87 `theme="dark"` behaves the same way.
- **StartupIntro:**
  - 31: `"radial-gradient(… var(--color-primary)/8 …)"` is invalid CSS (Tailwind modifier syntax), so the declaration is dropped and the glow never renders.
  - 41: `rgba(0,0,0,0.25)`.
- **Inline styles:** AgentGrid:332-333, TerminalPane:182, FileTreePanel:61 and 70, FileEditorMain:89, StartupIntro:29-33, 38-42, 81.
- **Inconsistent patterns:**
  - Border opacities `/20` to `/60` used interchangeably.
  - Arbitrary text sizes `text-[10px]`, `[11px]`, `[12px]` (e.g. WorkspacesManager:310 `text-[12px]`).
  - Row density: sidebar `py-1.5 text-xs`, manager `py-2 text-sm`, file tree `py-0.5 text-xs`.
  - Icon sizes range from 11 to 16.
  - Titles: `h1` (WorkspacesManager:178), `h2` (Dashboard:118), `div font-medium` (ThreadView:110).
  - `cn()` (lib/utils.ts:15) is never used; class names are template literals.
  - `ui/badge`, `ui/input`, `ui/switch`, `ui/tooltip` and `ui/scroll-area` exist but noir components hand-roll the equivalents.

### 7.5 Dead, unfinished or unwired
- `lib/tauriEvents.ts` (25) and `lib/tauriEventsCore.ts` (58): no importers anywhere. noir calls `@tauri-apps/api/event` directly.
- `lib/linkDetector.tsx` (143) and `lib/domVisibility.ts` (12) are reachable only through the inherited Agents path (ToolWidgets / FloatingPromptInput). `lib/projectPaths.ts` (51) is used only by TabContext. None of the noir destinations use them.
- `useApiCall`, `useLoadingState` and the zustand stores are unused (see 7.1).
- StartupIntro:
  - 72: `motion.img` `transition` with no `animate` is a no-op.
  - 16-17: `initial` and `animate` are both opacity 1.
  - 95: default export unused.
  - The comment at 8 references rotating-symbol styles that aren't used.
- AgentGrid:494: the MosaicWindow `title` is computed but `renderToolbar` replaces the default toolbar, so it is probably never shown.
- main.tsx:26 (resourceMonitor) and 28-37 (macOS) are vestigial.
- Backend `get_noir_prefs` has no frontend caller.
- No TODO or FIXME markers in scope. tsconfig has `noUnusedLocals` and `noUnusedParameters` on, but unused optional props aren't flagged.

### 7.6 Bugs and risky patterns

1. **Possible, high impact.** The only error boundary is at the root (main.tsx:69-73), and NoirShell's `<Suspense>` (196-247) has none. A render error or chunk-load failure in any lazy destination replaces the whole App, which unmounts AgentGrid. Each TerminalPane cleanup then calls `terminal_close` (TerminalPane:156), which `child.kill()`s the PTY (terminal.rs:213-217). Result: every running agent is killed. The chain is verified by reading; the trigger is hypothetical.
2. **Possible, data loss in Files.** A read failure puts `// failed to read file: …` into `content` (FileEditorMain:34), and `save` has no guard (39-50). Pressing Ctrl+S (52-61) or Save then overwrites the real file with that text. The backend read uses `read_to_string` (claude.rs:1252), so any non-UTF-8 file under ~/.claude fails this way.
3. **Possible, FileEditorMain path switch.** The old content stays in state until the new read resolves, and `save` captures the new `path` with the old `content`. Ctrl+S in that window writes file A's content into file B. There is also no stale-response guard (22-37), and unsaved edits are dropped on switch without a prompt.
4. **Possible, ThreadView race (78-89).** With no cancellation, an out-of-order response can show the wrong session.
5. **Possible, TerminalPane listener leak (104-118, 149-156).** If cleanup runs before the awaited `listen()` calls resolve, the unlisten handles are still `undefined`. The listeners registered afterwards are never removed and write into a disposed Terminal. This happens under StrictMode double-invoke in a vite dev server (main.tsx:65) or when a card is closed immediately after opening. Separately, `terminal_close` can race an in-flight `terminal_create` (119) and could leave an orphaned PTY.
6. **Possible, untested at runtime.** TerminalPane's ResizeObserver (140-147) calls `fit()` with no visibility check. When NoirShell hides Code with `display:none` (192), FitAddon reads the container's computed `height:100%` and could resize every PTY to a few columns, sending `terminal_resize`, then restore the size on return.
7. **Possible, AgentGrid home-dir race.** `cwd={agent.cwd ?? home}` (285) but `home` arrives asynchronously (340) and TerminalPane reads `cwd` only on mount (deps `[]`). An agent with no cwd that mounts before `home` resolves spawns in the backend's default directory, while its footer later shows `baseName(home)`.
8. **Memory.** AgentGrid never deletes entries on remove (376-379) from:
   - `containersRef` (326-337)
   - `tileNodes` (390-392)
   - `attention` (413)
9. **AgentGrid minor issues:**
   - The snip note timeout (405) is never cleared, so overlapping snips clear each other's note.
   - Naming counter is off by one: `add` picks then increments (463-464); open-agent increments then picks (450-452).
   - Possible: rename Escape (193) may still commit through `onBlur` (187-190) when the input unmounts.
10. **Session caches never invalidated:** WorkspaceSidebar:78/127 and WorkspacesManager:85/100. The expanded list goes stale while the row count (WorkspaceSidebar:268, from live `p.sessions`) keeps updating. Fetch errors are cached as `[]` permanently.
11. **Possible, single-slot `loadingId`** (WorkspaceSidebar:79, 128-136; WorkspacesManager:86, 101-109). If two projects expand concurrently, the first fetch clears the indicator for the second, which briefly shows "No sessions."
12. **Click timers not cleared on unmount** (WorkspaceSidebar:84, 96-112). A delayed `single()` can fire after unmount.
13. **useLiveProjects:**
    - A transient error empties the list (19).
    - Every 5s poll produces a new array, which re-runs the `existingDirs` effect (34-48) and re-renders even when nothing changed.
14. **Possible, Windows path matching.** Dedupe and active-row matching use exact string equality (WorkspaceSidebar:162-163, 264; WorkspacesManager:169-170). A case or separator difference between the dialog result and the backend path would duplicate rows.
15. **Dashboard `decodeProject` (28-32) is lossy.** It works from the raw project dir name (status.rs:146-149, 176), so `C--Users-NoirDev-dev-demo-app` shows as `demo/app`.
16. **Dashboard silent failures:**
    - `onJump` on a session not bound to any card switches to Code and does nothing (AgentGrid:432-435).
    - Hook-toggle errors are invisible (104-106).
    - Latent: the local `prefs` copy (62) never re-syncs from `noir:prefs`.
17. **CodeMirror `extensions={langExt(path)}`** (FileEditorMain:90) creates new extensions on every render, so the editor reconfigures on every keystroke. Possible performance cost.
18. **FloatingWidget has no ErrorBoundary** (main.tsx:66-67), so a render error blanks the window.
19. **Unhandled promise rejections:** NoirTitlebar:125, 132, 139; FloatingWidget:54.
