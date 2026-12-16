# Survey: dead and unwired code (snapshot at commit 23dfd25)

## Dead / unwired code map for noir (read-only; the working tree is still clean)

**How I did it.** The regex `reach.cjs` was replaced by a TypeScript-checker script, `deadmap2.cjs`:
- It works at symbol level and follows aliases through barrels, so a barrel re-export counts only when that specific name is used.
- Each top-level declaration is its own node. So is each property of a big object literal (such as `api`) and each class member.
- `X.displayName =` lines are attached to `X`. React lifecycle methods are kept. A dynamic `import()` counts the module's default export.
- The root is the top level of `src/main.tsx`.
- "Live" means referenced from live code, not proven to run.

I also ran `cargo check --all-targets` (11m42s; it only wrote to `src-tauri/target`).

All scripts and outputs are in `C:\Users\NoirDev\AppData\Local\Temp\claude\9e1a54d1db1c74d2\d79d7ca1-a37c-4dde-9c61-f3980bf03085\scratchpad\`:
- `deadmap2.cjs` → `deadmap2.txt` / `deadmap2.json`
- `cmds.cjs` → `cmds.txt`
- `rustgraph.cjs` → `rust.txt`
- `deps.cjs`, `ui.cjs`
- `cargo_check.txt`

**Headline numbers.**
- `src/` has 121 TS files and 34.2k lines.
- **Live: 76 files, 23,986 lines.**
- **Dead: 45 files, 10,233 lines.**
- **Dead declarations inside live files: 112, about 1.1k lines.**
- **Live but doing nothing ("inert"): about 3.2k lines** (section 3b).

**Where the old script was wrong.** It reported 40 unreachable files:
- It missed 6 files that are only reachable through a barrel: `hooks/useApiCall`, `useDebounce`, `useLoadingState`, `usePagination`, `usePerformanceMonitor`, and `lib/analytics/consent.ts`.
- It wrongly counted `vite-env.d.ts`, which is an ambient type file, not dead code.
- `components/index.ts` was not actually inflating anything, because nothing imports it.

---

### 1. Reachability through barrels

| Barrel | Who imports it | Names used by live code | Re-exports nobody live uses → resulting dead files |
|---|---|---|---|
| `src/components/index.ts` | nobody | — | All 32 re-exports. Files whose only importer is this barrel: `AgentExecutionDemo`, `AgentRunOutputViewer`, `WebviewPreview`, `RunningClaudeSessions`, `ui/split-pane` |
| `src/hooks/index.ts` | 7 live files: Settings, ToolWidgets, StreamMessage, AgentExecution, MCPServerList, MCPAddServer, SlashCommandsManager | `useTheme`, `useTrackEvent`, `useComponentMetrics`, `useFeatureAdoptionTracking` | Barrel-only, so dead: `useLoadingState.ts`, `useDebounce.ts`, `useApiCall.ts`, `usePagination.ts`, `usePerformanceMonitor.ts`. In `useAnalytics.ts`, 10 hooks plus `TAB_SCREEN_NAMES` are unused (section 3) |
| `src/components/widgets/index.ts` | only `ToolWidgets.new.tsx`, which nothing imports | — | `TodoWidget.tsx`, `LSWidget.tsx`, `BashWidget.tsx` |
| `src/lib/analytics/index.ts` | live (main.tsx and others) | `analytics`, `resourceMonitor`, `eventBuilders`, `ANALYTICS_EVENTS` | `ConsentManager` (index.ts:15) → `consent.ts` is dead |

### 2. The 45 dead files

All of them came in with the initial import (commit 5bba71d, inherited from opcode). None were written for noir.

Command status is shown as: **live** (has a live frontend caller), **dc** (registered, but only dead code calls it), **none** (no such command exists).

| File (lines) | What it is | Duplicate of / live counterpart | Could it be wired in? What it needs |
|---|---|---|---|
| `FloatingPromptInput.tsx` (1333) | opcode prompt bar: sonnet/opus picker, thinking modes, `@` file picker, `/` slash picker, image paste/drag | Its host `ClaudeCodeSession` was removed (BACKLOG.md:34) | Complete component. Needs an `onSend(prompt, model)` consumer, and noir has no headless session to send to; you would have to write into a PTY via `terminal_write` (live). Children: FilePicker, SlashCommandPicker, ImagePreview, tooltip-modern, domVisibility |
| `AgentRunOutputViewer.tsx` (828) | Modal showing one agent run's output, streamed live (`agent-output:{id}` events), with copy/kill | — | Natural hook: `AgentRunsList` `onRunClick`. `CCAgents.tsx:497` renders `<AgentRunsList runs={runs}/>` with no handler, and the comment at `CCAgents.tsx:285` says "now using modal preview in AgentRunsList", but that modal does not exist. Commands: `get_agent_run`, `stream_session_output`, `load_agent_session_history` (dc); `get_session_output`, `kill_agent_session` (live). Also uses `useOutputCache` and `useTabState` |
| `SessionOutputViewer.tsx` (680) | Older near-twin of the viewer above | Variant of AgentRunOutputViewer (both dead); keeps its own `ClaudeStreamMessage` copy at :23 | Same commands as above |
| `SlashCommandPicker.tsx` (565) | `/` autocomplete popover | Only FloatingPromptInput uses it. Not the same as the live SlashCommandsManager page | `slash_commands_list` (live) |
| `UsageDashboard.original.tsx` (493) | Older usage dashboard | **Live: `UsageDashboard.tsx`** (NoirShell.tsx:23) | — |
| `FilePicker.tsx` (491) | File browser with fuzzy search | Pair with `.optimized`; **neither is live**. This is the one FloatingPromptInput imports | `list_directory_contents` (live), `search_files` (dc) |
| `FilePicker.optimized.tsx` (415) | Same, plus React.memo and @tanstack/react-virtual | Variant of FilePicker.tsx; nothing imports it | same |
| `AgentsModal.tsx` (439) | Agents and running-sessions modal with import/export | **Live: `CCAgents.tsx`** | `invoke('write_file')` at :188 has **no matching Rust command anywhere**. `export_agent` (dc). Also calls the tab-system functions `createAgentTab`/`createCreateAgentTab` |
| `AgentRunView.tsx` (384) | Full-page view of a past run, with metrics | Alternative to AgentRunOutputViewer. CCAgents.tsx:285 says "Removed viewRun case" | `get_agent_run_with_real_time_metrics`, `load_agent_session_history` (dc); `kill_agent_session` (live) |
| `WebviewPreview.tsx` (370) | iframe "browser" with URL bar; TODOs for a real Tauri webview at :69 and :73 | — | Companion files: PreviewPromptDialog, `linkDetector.hasLinks/getFirstLink`. StreamMessage's `onLinkDetected` prop (StreamMessage.tsx:48, :358) is never passed by AgentExecution (:783, :924). The CSP at tauri.conf.json:28 has no `frame-src`, so a localhost iframe would likely be blocked (uncertain, untested) |
| `ProjectList.tsx` (272) | Cursor-style recent-projects list | Superseded by WorkspaceSidebar and WorkspacesManager | Presentational only |
| `stores/agentStore.ts` (239) | zustand store for agent runs | `stores/README.md:3` calls these "examples". zustand has no other users | `execute_agent`, `list_agent_runs`, `kill_agent_session` (live); `get_agent_run`, `get_agent_run_with_real_time_metrics` (dc) |
| `ProjectSettings.tsx` (218) | Per-project tabs: commands / hooks / CLAUDE.md | Reuses the live HooksEditor and SlashCommandsManager | Wire-able, but has no host. `read_claude_md_file`, `save_claude_md_file` (live) |
| `ui/split-pane.tsx` (212) | Resizable split pane | AgentGrid uses react-mosaic instead | — |
| `SessionList.optimized.tsx` (208) and `SessionList.tsx` (182) | Paginated session list for a project, with ClaudeMemoriesDropdown | Variants of each other, **both dead**. Live session listing is in WorkspaceSidebar.tsx:130, WorkspacesManager.tsx:103 and ThreadView | `get_project_sessions` (live) |
| `stores/sessionStore.ts` (190) | zustand store for projects and sessions | — | `get_claude_session_output` (dc) |
| `AgentExecutionDemo.tsx` (180) | Static demo of message and tool widgets | Dev fixture | — |
| `ClaudeFileEditor.tsx` (178) | CLAUDE.md editor using @uiw/react-md-editor | **Live: `FileEditorMain`** (CodeMirror) | Commands are live |
| `ImagePreview.tsx` (177) | Thumbnails and lightbox for prompt images | Only FloatingPromptInput uses it | `convertFileSrc`; the asset protocol is enabled (tauri.conf.json:29) |
| `Topbar.tsx` (177) | opcode top bar with claude version status | **Live: `NoirTitlebar`** | `check_claude_version` (dc) |
| `RunningClaudeSessions.tsx` (174) | List of running "managed" Claude sessions | — | `list_running_claude_sessions` (dc). It would always be empty: sessions only get registered at claude.rs:1653 (`register_claude_session`), which only the dead execute/continue/resume commands reach. noir's PTY cards never register |
| `ClaudeMemoriesDropdown.tsx` (157) | Lists the CLAUDE.md files in a project | Only the dead SessionList variants use it | `find_claude_md_files` (dc) |
| `ClaudeBinaryDialog.tsx` (139) | "claude binary not found" picker | Settings already shows ClaudeVersionSelector (live) | `list_claude_installations`, `set_claude_binary_path` (live). No host |
| `lib/analytics/consent.ts` (137) | Analytics ConsentManager | Barrel-only | — |
| `hooks/usePerformanceMonitor` (123), `usePagination` (122), `useApiCall` (115), `useLoadingState` (47), `useDebounce` (47) | Generic hooks | Barrel-only. usePagination is also used by the dead SessionList.optimized | — |
| `lib/api-tracker.ts` (115) | Wraps every `api` method with analytics tracking (analytics is a no-op) | Nothing imports it | — |
| `PreviewPromptDialog.tsx` (112) | "Open detected URL in preview?" dialog | Companion of WebviewPreview | — |
| `widgets/LSWidget` (228), `BashWidget` (70), `TodoWidget` (62), `widgets/index.ts` (26), `ToolWidgets.new.tsx` (3) | Unfinished split of ToolWidgets (widgets/index.ts lists 21 more widgets as TODO) | **Live copies are in `ToolWidgets.tsx`:70 (Todo), :127 (LS), :179 (LSResult), :630 (Bash)** | — |
| `ui/tooltip-modern.tsx` (69) | Tooltip variant plus `TooltipSimple` | **Live: `ui/tooltip.tsx`** | — |
| `lib/tauriEventsCore.ts` (58) and `tauriEvents.ts` (25) | `listen()` wrapper that also works in web mode | Its header says "use instead of `@tauri-apps/api/event`", but all 8 live listener files import `listen` directly | Goes with the apiAdapter web mode |
| `TokenCounter.tsx` (53) | Floating token-count pill | — | — |
| `ui/radio-group.tsx` (40), `ui/scroll-area.tsx` (36) | shadcn primitives | scroll-area is used only by AgentsModal | — |
| `components/index.ts` (32), `lib/domVisibility.ts` (12) | Barrel; visibility helper used only by FloatingPromptInput | — | — |

### 3a. Dead declarations inside live files (112 total; biggest first)

| Location | Unused item |
|---|---|
| `lib/api.ts` | **33 of 82 `api` methods (about 250 lines)**: createProject:387, openNewSession:467, getSystemPrompt:480, checkClaudeVersion:493, saveSystemPrompt:507, findClaudeMdFiles:535, getAgent:676, exportAgent:690, importAgent:704, listAgentRunsWithMetrics:765, getAgentRun:780, getAgentRunWithRealTimeMetrics:794, getSessionStatus:835, cleanupFinishedProcesses:848, getLiveSessionOutput:876, streamSessionOutput:890, loadAgentSessionHistory:912, executeClaudeCode:924, continueClaudeCode:931, resumeClaudeCode:938, cancelClaudeExecution:946, listRunningClaudeSessions:954, getClaudeSessionOutput:963, searchFiles:977, getUsageDetails:1038, mcpGet:1093, mcpResetProjectChoices:1165, mcpGetServerStatus:1177, mcpReadProjectConfig:1189, mcpSaveProjectConfig:1201, validateHookCommand:1484, getMergedHooksConfig:1498, slashCommandGet:1536. **Types:** ProcessType:5, ProcessInfo:10, ClaudeVersionStatus:66, ClaudeMdFile:78, AgentExport:127, UsageEntry:184, MCPProjectConfig:274, MCPServerConfig:281 |
| `hooks/useAnalytics.ts` (267 lines) | useAnalytics:27, usePageView:356, useAppLifecycle:370, useInteractionTracking:409, useScreenTracking:419, useFeatureExperiment:436, usePathTracking:459, useWorkflowTracking:510, useAIInteractionTracking:580, useNetworkPerformanceTracking:629, TAB_SCREEN_NAMES:6, UseAnalyticsReturn:20 |
| `lib/hooksManager.ts` | HooksManager.mergeConfigs:19 (60 lines; only the dead `api.getMergedHooksConfig` uses it), .mergeMatchers:83, .escapeCommand:234 |
| `lib/analytics/index.ts` | PerformanceTracker:85; AnalyticsService.enable/disable/deleteAllData/setScreen/identify/shutdown/isEnabled/hasConsented/getSettings (:34–70) |
| `services/sessionPersistence.ts` | removeSession:74, clearAllSessions:104, cleanupOldSessions:123, isSessionRestorable:147 |
| `lib/date-utils.ts` | formatTimeAgo:117; truncateText:63 and getFirstLine:73 (used only by dead SessionList) |
| `lib/apiAdapter.ts` | initializeWebMode:423, getEnvironmentInfo:280, isTauriRuntime:273 (used only by dead files) |
| `lib/analytics/resourceMonitor.ts` | stopMonitoring:55, setThresholds:174, getThresholds:184, collectOnce:191 |
| `lib/analytics/types.ts`, `events.ts` | AnalyticsEvent:1, AnalyticsSettings:15, AnalyticsConfig:23; ANALYTICS_EVENTS.APP_STARTED/APP_CLOSED/USER_RETENTION (:90–102); sanitizers.sanitizeFilePath:650, .sanitizeProjectPath:656 |
| `lib/linkDetector.tsx` | hasLinks:79, getFirstLink:89. `detectLinks` is referenced but only runs when `onLinkDetected` is passed, which never happens |
| `lib/outputCache.tsx` | useOutputCache:41 (used only by the 2 dead viewers) |
| Other | `AnalyticsErrorBoundary.tsx:78` withAnalyticsErrorBoundary; `IconPicker.tsx:456` AVAILABLE_ICONS; `claudeSyntaxTheme.ts:258` claudeSyntaxTheme (only `getClaudeSyntaxTheme` is used); `types/hooks.ts:26` ClaudeSettingsWithHooks, `:51` HookScope |

**Unused internal components:** none found in live files, at top level or nested. tsc's `noUnusedLocals` rules out never-referenced locals, and the script found no component referenced only from dead code. Every one of the 24 widgets exported by `ToolWidgets.tsx` is used by `StreamMessage.tsx`. But ToolWidgets (3000 lines), StreamMessage and claudeSyntaxTheme are live **only** through the chain NoirShell → CCAgents → AgentExecution, i.e. the Agents destination.

### 3b. Live but inert (referenced, but nothing visible depends on them)

- **Analytics, about 2.2k lines.** Covers `lib/analytics/*` (no-op service), `useAnalytics.ts`, `AnalyticsErrorBoundary`. `main.tsx:23` calls `analytics.initialize()`, and `main.tsx:26` starts `resourceMonitor.startMonitoring(120000)`, a 2-minute timer that feeds a no-op `track()`.
- **opcode tab system, about 1.0k lines.** Covers `TabContext` (287), `useTabState` (361), `tabPersistence` (200), `sessionPersistence` (174). `TabProvider` is mounted at App.tsx:53 and persists tabs, but **no component renders tabs**.
  - The only live consumers are `updateTabStatus` (AgentExecution.tsx:97) and `createAgentTab` (AgentRunsList.tsx:86).
  - So clicking a run in the Agents view adds an invisible tab, i.e. it does nothing.
- **`OutputCacheProvider`** (App.tsx:52). Polls every 3s (outputCache.tsx:162) via `api.listRunningAgentSessions` (:133) and `api.getSessionOutput` (:117). Its cache is read only by the 2 dead viewers.
- **Web/phone mode.** `apiAdapter.ts`'s REST path (`restApiCall`:65, `mapCommandToEndpoint`:165, `handleStreamingCommand`:291) only runs outside Tauri. It is the frontend half of the Rust `noir-web` binary.

### 4. `src/components/ui/*` usage

| Primitive | Status |
|---|---|
| badge, button, card, input, label, pagination (AgentRunsList only), popover (AgentExecution only), switch, tabs, textarea, toast, tooltip | Live; every export used |
| dialog | Live; `DialogTrigger`:8 and `DialogClose`:12 unused |
| dropdown-menu | Live, but only CCAgents imports it (4 names). 11 exports unused: Group, Portal, Sub, RadioGroup, SubTrigger, SubContent, CheckboxItem, RadioItem, Label, Separator, Shortcut |
| select | Live; `SelectGroup`:8, `SelectLabel`:98, `SelectSeparator`:132 unused (`SelectComponent` is used by MCPAddServer and MCPImportExport) |
| radio-group, split-pane | Dead; no importer at all |
| scroll-area, tooltip-modern | Dead; only dead files import them |

Several ui files (popover, switch, tabs, toast, label) are hand-rolled and do **not** use their `@radix-ui` package.

### 5. npm dependencies

| Package | Status |
|---|---|
| html2canvas, react-resizable-panels, react-hook-form, zod, @hookform/resolvers, ansi-to-html, recharts, @radix-ui/react-label, @radix-ui/react-toast, @tauri-apps/plugin-opener, @tauri-apps/plugin-global-shortcut, @tailwindcss/cli, sharp, @types/sharp | **No import anywhere** in src, vite.config, index.html or scripts. (`@types/diff` is unneeded: diff@8 ships its own types.) |
| date-fns, @radix-ui/react-popover, react-switch, react-tabs | No src import. Only listed in `vite.config.ts` `manualChunks` (:52, :57), which forces them into chunks |
| @radix-ui/react-radio-group, zustand | Imported only by dead files |
| @uiw/react-md-editor | Live (CreateAgent.tsx); the dead ClaudeFileEditor also imports it |
| @esbuild/linux-x64, @rollup/rollup-linux-x64-gnu | Linux-only optionalDependencies |
| framer-motion, lucide-react | Live, but 20 and 26 of their importers respectively are dead files |

**Bundle side note.** BACKLOG F says editor-vendor was moved out of the initial bundle. That is not what the current build does: `dist/index.html` (built 2026-12-09 21:30) modulepreloads `editor-vendor` (1.7 MB) and `syntax-vendor` (636 KB), and `dist/assets/index-BCAtFxxp.js` statically imports both (`import"./editor-vendor-…js"`). The likely cause is the `manualChunks` object in vite.config.ts:49–58 (uncertain).

### 6. Assets
- No `public/` folder exists.
- **Unreferenced:** `src/assets/nfo/asterisk-logo.png` (opcode logo).
- Referenced: `noir-logo.png` (main.tsx, NoirTitlebar), `Inter.ttf` (styles.css:46), `shimmer.css` (main.tsx), `terminal.css` (TerminalPane), `mosaic-noir.css` (AgentGrid).
- In `shimmer.css`, the classes `.shimmer-once` and `.shimmer-fallback-visible` are used nowhere.
- Outside src: `cc_agents/*.opcode.json` are not referenced by any code.

### 7. Rust (`src-tauri/src`)

**What `cargo check` says.**
- The `noir` binary has 1 warning: `register_sidecar_process` (process/registry.rs:85) is never used.
- The lib target has 2 snake-case warnings (web_server.rs:236, :244).
- `noir-web` has 199 warnings. These are noise: that binary declares `mod commands` but registers none.
- The manifest lint flags 6 unused deps: async-trait, futures, sha2, zstd, tauri-plugin-clipboard-manager, tauri-plugin-http.
- By grep I also found no use of `libc`, `glob`, `tower`, or `tauri-plugin-fs` (never `.plugin()`-initialized). The lint did not flag these; uncertain why.
- `capabilities/default.json` grants `fs:*`, `http:*` and `clipboard-manager:*` for plugins that are never initialized.
- `tauri-plugin-global-shortcut` is initialized (main.rs:114) but no shortcut is registered anywhere.

**Command liveness.** 97 commands are registered in `generate_handler!` (main.rs:307–418). Compared against live frontend callers:

| Status | Commands |
|---|---|
| **Never invoked (2)** | `terminal_list` (terminal.rs:223), `get_noir_prefs` (status.rs:231) |
| **Only dead code calls them (32)** | **claude.rs:** create_project:748, open_new_session:977, get_system_prompt:1019, check_claude_version:1035, save_system_prompt:1127, find_claude_md_files:1158, execute_claude_code:1314, continue_claude_code:1345, resume_claude_code:1377, cancel_claude_execution:1412, list_running_claude_sessions:1546, get_claude_session_output:1554, search_files:1833, validate_hook_command:2055. **agents.rs:** get_agent:534, get_agent_run:619, get_agent_run_with_real_time_metrics:652, list_agent_runs_with_metrics:662, get_session_status:1255, cleanup_finished_processes:1274, get_live_session_output:1340, stream_session_output:1442, export_agent:1528, import_agent:1701, load_agent_session_history:1800. **usage.rs:** get_usage_details:622. **mcp.rs:** mcp_get:335, mcp_reset_project_choices:656, mcp_get_server_status:673, mcp_read_project_config:683, mcp_save_project_config:711. **slash_commands.rs:** slash_command_get:314 |
| Live (63) | Everything else, including all terminal_*, status, hooks, storage_*, proxy and usage stats commands |
| Called but not registered | `write_file` (AgentsModal.tsx:188, dead) |

**Helpers reachable only from those dead commands** (rough, name-based):
- claude.rs: `spawn_claude_process`:1584 (169 lines), `create_system_command`:599, `find_claude_md_recursive`:1177, `search_files_recursive`:1879, `validate_project_dir`:1570 (also used by tests).
- agents.rs: `from_jsonl`:100, `get_agent_run_with_metrics`:193.
- registry.rs: `generate_id`:49, `register_claude_session`:122, `get_running_claude_sessions`:175, `get_claude_session_by_id`:187, `is_process_running`:438, `cleanup_finished_processes`:495.
- No callers at all: `get_running_processes`:211 and `get_process`:233. Both carry `#[allow(dead_code)]`; other `allow(dead_code)` sites are registry.rs:27, 202, 210, 232, 437, 494 and claude.rs:64.
- In total about 1.7k lines across agents.rs, claude.rs, mcp.rs and registry.rs. Same-named functions in different files (e.g. 4× `find_claude_binary`, 4× `create_command_with_env`) are merged, so per-file attribution there is uncertain.

**Events emitted with no listener:**
- `claude-output/-error/-complete/-cancelled`, plain and `:{id}` (claude.rs:1525–1533, 1681–1737; dead path).
- `session-output-update` (agents.rs:1480).
- Un-suffixed `agent-output/-error/-complete/-cancelled` (agents.rs:949, 980, 1068, 1124). Only the `:{id}` forms are listened to.

**Separate compile units:**
- `web_main.rs` (37) and `web_server.rs` (847) make up the `noir-web` axum server ("access noir from your phone"). It only calls `list_projects`, `get_project_sessions`, `load_session_history` and `discover_claude_installations`. axum, tower-http, clap, futures-util and uuid are used only here. Whether `tauri build` compiles this binary is uncertain.
- `lib.rs::run()` is a bare Tauri builder with no commands. Neither binary uses the `noir_lib` crate, since both declare their own `mod`s.
- Leftovers for non-Windows platforms (an agreed won't-do): macOS target deps (window-vibrancy, cocoa, objc), `Info.plist`, `entitlements.plist`, `icons/android`, `icons/ios`.
