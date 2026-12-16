# Survey: backend and IPC boundary (snapshot at commit 23dfd25)
# noir backend and boundary inventory (read-only; no repo files changed)

Method: every claim below was grepped. The frontend "live vs dead" split uses an import-graph walk from `src/main.tsx`, which covers static and `React.lazy` imports. It reaches 82 of 122 TS files. A file the walk can't reach is marked "unreachable". The cross-check scripts are in the scratchpad: `C:\Users\NoirDev\AppData\Local\Temp\claude\9e1a54d1db1c74d2\d79d7ca1-a37c-4dde-9c61-f3980bf03085\scratchpad\xref.js`, `...\reach.js`, `...\args.js`.

---

## 1. Command table (97 registered in `main.rs:307-418`; all 97 are defined, and none is defined without being registered)

Legend:
- **L**: called through an `api.ts` wrapper from reachable code.
- **D**: called by a direct `invoke()` outside `api.ts`.
- **W**: an `api.ts` wrapper exists but nothing uses it.
- **X**: called only from unreachable modules.
- **U**: the name appears nowhere in `src/`.

The table shows sync vs async only where a command is sync. Everything not marked sync is `async`.

| Module | Command (def line) | Status / call sites |
|---|---|---|
| claude.rs | get_home_directory 616 | L (AgentGrid.tsx:340, FileTreePanel.tsx:104) |
| | list_projects 624 | L (TabContext.tsx:69, useLiveProjects.ts:19, projectPaths.ts:23) |
| | existing_dirs 734 | L (useLiveProjects.ts:38) |
| | create_project 748 | **W** |
| | get_project_sessions 795 | L (WorkspaceSidebar.tsx:130, WorkspacesManager.tsx:103) |
| | delete_project 895 / delete_session 919 | L (WorkspacesManager.tsx:125 / :138) |
| | get_claude_settings 953 / save_claude_settings 1140 | L (Settings.tsx:128 / :202) |
| | open_new_session 977, get_system_prompt 1019, save_system_prompt 1127 | **W** |
| | check_claude_version 1035 | **X** (Topbar.tsx:66) |
| | find_claude_md_files 1158 | **X** (ClaudeMemoriesDropdown.tsx:55) |
| | read_claude_md_file 1244 / save_claude_md_file 1257 | L (FileEditorMain.tsx:28 / :43) |
| | load_session_history 1275 | L (services/sessionPersistence.ts:154) |
| | execute_claude_code 1314, continue_claude_code 1345, resume_claude_code 1377, cancel_claude_execution 1412 | **W** |
| | list_running_claude_sessions 1546 | **X** (RunningClaudeSessions.tsx:42) |
| | get_claude_session_output 1554 | **X** (stores/sessionStore.ts:108) |
| | list_directory_contents 1756 | L (FileTreePanel.tsx:25) |
| | search_files 1833 | **X** (FilePicker.tsx, FilePicker.optimized.tsx) |
| | get_hooks_config 1950 / update_hooks_config 1999 | L (HooksEditor.tsx:188 / :321, Settings.tsx:215) |
| | validate_hook_command 2055 | **W** |
| agents.rs | list_agents 348, delete_agent 523, list_agent_runs 565, import_agent_from_file 1778 | L (CCAgents.tsx:90/131/104/233) |
| | create_agent 383 / update_agent 438 | L (CreateAgent.tsx:84 / :75) |
| | get_agent 534 | **W** (Rust calls it internally from execute_agent at agents.rs:690) |
| | get_agent_run 619, get_agent_run_with_real_time_metrics 652, stream_session_output 1442, export_agent 1528, load_agent_session_history 1800 | **X** |
| | list_agent_runs_with_metrics 662, get_session_status 1255, cleanup_finished_processes 1274, get_live_session_output 1340, import_agent 1701 | **W** |
| | execute_agent 679 / kill_agent_session 1197 | L (AgentExecution.tsx:307 / :418) |
| | list_running_sessions 1133 / get_session_output 1349 | L (lib/outputCache.tsx:133 / :117) |
| | export_agent_to_file 1563 | **D** (CCAgents.tsx:204) |
| | get_claude_binary_path 1579 / set_claude_binary_path 1595 | L (Settings.tsx:114 / :207) |
| | list_claude_installations 1629 | L (ClaudeVersionSelector.tsx:84) |
| usage.rs (uses imported `#[command]`, all **sync**) | get_usage_stats 292, get_usage_by_date_range 452, get_session_stats 646 | L (UsageDashboard.tsx:118/138/119,142) |
| | get_usage_details 622 | **W**. Arguments also mismatch: api.ts:1040 sends `{limit}`, Rust takes `project_path, date` |
| mcp.rs | mcp_add 121, mcp_list 213, mcp_remove 404, mcp_add_json 421, mcp_add_from_claude_desktop 462, mcp_serve 615, mcp_test_connection 644 | L (MCPAddServer, MCPManager, MCPServerList, MCPImportExport) |
| | mcp_get 335, mcp_reset_project_choices 656, mcp_get_server_status 673 (a TODO stub that returns `{}`, :676), mcp_read_project_config 683, mcp_save_project_config 711 | **W** |
| storage.rs | all 7 (51, 110, 233, 292, 336, 381, 452) | L (StorageTab.tsx:127-282). read/update/insert are also used by `api.getSetting`/`saveSetting` |
| slash_commands.rs | slash_commands_list 249, slash_command_save 335, slash_command_delete 417 | L (SlashCommandsManager.tsx:132/173/210) |
| | slash_command_get 314 | **W** |
| proxy.rs | get_proxy_settings 30 / save_proxy_settings 66 | **D** (ProxySettings.tsx:69 / :43) |
| terminal.rs (all **sync**) | terminal_create 53, terminal_write 172, terminal_resize 190, terminal_close 213 | **D** (TerminalPane.tsx:119, 95/134, 137, 156; AgentGrid.tsx:399) |
| | terminal_list 223 | **U** |
| status.rs (all **sync**) | get_agent_statuses 202 | **D** (DashboardView.tsx:71, FloatingWidget.tsx:26) |
| | register_agents 212 / set_noir_prefs 223 | **D** (AgentGrid.tsx:365 / noirPrefs.ts:31) |
| | get_noir_prefs 231 | **U** |
| hooks.rs (all **sync**) | install_status_hooks 48, uninstall_status_hooks 117, status_hooks_installed 144 | **D** (DashboardView.tsx:101/98/92) |
| floating.rs | toggle_floating 39 (sync) | **D** (NoirShell.tsx:166) |
| screenshot.rs | capture_snip 11 | **D** (AgentGrid.tsx:398) |
| main.rs | minimize_main_window 67 (sync) | **D** (NoirTitlebar.tsx:125) |

**Totals:** 63 live, 22 W, 10 X, 2 U. That makes 34 of 97 commands unreachable from the live UI.

**Called by the frontend but not registered:** `invoke('write_file', …)` at AgentsModal.tsx:188. AgentsModal itself is unreachable. (`do_thing` in logError.ts:6 is a doc-comment example, not a real call.)

**Direct `invoke()` outside api.ts:** 20 call sites in 10 files, all listed in the D rows above plus AgentsModal.tsx:188. The pattern is consistent: noir-native commands (terminal, status, hooks, floating, snip, window) bypass api.ts, while inherited opcode commands go through `api`/`apiCall`. Proxy and export_agent_to_file are the exceptions.

**Argument names:** I checked every call's argument keys against the Rust parameters (Tauri maps camelCase to snake_case). The only mismatch is get_usage_details.

---

## 2. src/lib/api.ts

**Structure**
- Lines 1-342: 27 hand-written exported interfaces/types.
- Line 347: one object literal, `export const api = {…}`, with 82 async methods. It ends at 1596.
- There are no free functions. Every method calls `apiCall()` from apiAdapter.ts, never `invoke` directly.
- Composite methods that aren't 1:1 with a command: `getSetting`/`saveSetting` (1392-1442) and `getMergedHooksConfig` (1498).
- There is no type codegen: no specta or ts-rs in Cargo.toml.

**Domains**
- Projects/sessions: 352-437
- Settings, CLAUDE.md, version: 443-571
- Agents/runs: 579-919
- Claude execution: 924-965
- Files: 970-979
- Usage: 985-1045
- MCP: 1050-1208
- Binary path: 1214-1248
- Storage: 1256-1383
- app_settings helpers: 1392-1442
- Hooks: 1450-1513
- Slash commands: 1522-1594

**Methods never used anywhere (22):** createProject, openNewSession, getSystemPrompt, saveSystemPrompt, getAgent, importAgent, listAgentRunsWithMetrics, getSessionStatus, cleanupFinishedProcesses, getLiveSessionOutput, executeClaudeCode, continueClaudeCode, resumeClaudeCode, cancelClaudeExecution, getUsageDetails, mcpGet, mcpResetProjectChoices, mcpGetServerStatus, mcpReadProjectConfig, mcpSaveProjectConfig, validateHookCommand, getMergedHooksConfig, slashCommandGet.

**Methods used only from unreachable files (10):** checkClaudeVersion, findClaudeMdFiles, getAgentRun, getAgentRunWithRealTimeMetrics, streamSessionOutput, loadAgentSessionHistory, listRunningClaudeSessions, getClaudeSessionOutput, searchFiles, exportAgent.

**Exported types never imported outside api.ts:** ProcessType, AgentExport, AgentRunMetrics, UsageEntry, ModelUsage, DailyUsage, ServerStatus, MCPProjectConfig, MCPServerConfig, AddServerResult, ImportResult, ImportServerResult.

**Error handling (mixed, four patterns)**
- (a) `try { return await apiCall } catch { console.error; throw error }`. This is the majority.
- (b) Swallow and return a fallback: getHomeDirectory returns `"/"` (356-357); listAgentRuns and listAgentRunsWithMetrics return `[]` (756, 771); getSetting returns `null` (1407).
- (c) Rewrap as `new Error("Failed to X: " + (error instanceof Error ? error.message : 'Unknown error'))` at 741, 785, 799, 812, 826, 840, 853, 867, 881, 895.
- (d) No handling, a bare `return apiCall(…)`: 366, 903, 925-978.

**Boundary facts that matter**
- **`apiCall` masks every backend error.** If `invoke` rejects, which is what happens whenever a Rust command returns `Err`, it only `console.warn`s (apiAdapter.ts:141-145). It then falls through to "web mode":
  - For most commands it does a REST `fetch` against `window.location.origin` (`mapCommandToEndpoint` 165-266, `restApiCall` 65-129).
  - For execute/continue/resume it opens a WebSocket (291-417).
  - So callers receive a fetch/HTTP/JSON or WebSocket error, not the Rust message. Exactly which error depends on how the Tauri asset handler answers `/api/...` (404 vs index.html), which I haven't verified.
  - The direct `invoke()` callers do get the raw Rust error.
- `restApiCall` always uses GET, even for mutating commands (107-112). It maps 71 commands; web_server.rs implements only 18 GET API routes.
- `apiCall` logs every command with its full params (apiAdapter.ts:139, 149). That includes file contents (saveClaudeMdFile) and settings objects.
- **`api.saveSetting` (1417-1442) tries update and falls back to insert on error.** But `storage_update_row` returns `Ok(())` even when 0 rows match (storage.rs:279-286), so a new key is never inserted into SQLite. In practice new keys persist only in the localStorage mirror `app_setting:<key>`, which getSetting reads first (1395-1399). Callers: ThemeContext.tsx:138/159, Settings.tsx:697.
- Type drift between TS and Rust:
  - TS `listAgentRuns`/`getAgentRun` declare `AgentRunWithMetrics`, but Rust returns `AgentRun` (agents.rs:568, 619).
  - TS `Agent` lacks `enable_file_read/write/network` (agents.rs:31-33).
  - `getClaudeSettings` unwraps `.data` (api.ts:450-452), but Rust `ClaudeSettings` is `#[serde(flatten)]` (claude.rs:79-82). It would wrongly return `settings.data` if a user's settings.json has a top-level `data` key.
- `SessionStatus` is declared twice in the frontend (DashboardView.tsx:7, FloatingWidget.tsx:8).
- Unused exports: `initializeWebMode` and `getEnvironmentInfo` (apiAdapter.ts:423, 280). Unreferenced files: `src/lib/tauriEvents.ts`, `src/lib/tauriEventsCore.ts`, `src/lib/api-tracker.ts`.

---

## 3. Per-module summary

| Module (lines) | Responsibility | State | Errors |
|---|---|---|---|
| main.rs (421) | Desktop entry: plugins, setup, tray, close-to-tray, DWM square corners (FFI 80-103), `minimize_main_window` | Manages AgentDb, ProcessRegistryState, TerminalRegistry, StatusState, ClaudeProcessState (175-189) | `expect` |
| lib.rs (14) | Lib crate root. Re-declares the same modules plus `web_server` (4-7). `run()` is a bare Builder with no commands. main.rs doesn't use it; it declares its own `mod`s (main.rs:4-6) | – | – |
| commands/agents.rs (1863) | Inherited "CC Agents": SQLite schema and migrations (`init_database` 215-344), agent CRUD, headless `claude -p` runs with stdout streaming, run status, binary-path setting, import/export, transcript lookup | `AgentDb(std::sync::Mutex<Connection>)` (95), ProcessRegistryState. Also opens ad-hoc `Connection::open` at 922, 1061, 1095, 1493, bypassing the managed mutex | `Result<_, String>`; imports `anyhow::Result` alias (1) |
| commands/claude.rs (2671; tests 2083-2671) | ~/.claude projects/sessions list and delete; project-path decoding with cache; settings.json, CLAUDE.md, arbitrary-path file read/write (1244-1271); headless execute/continue/resume/cancel; dir list and search; hooks get/update; `bash -n` validation | `ClaudeProcessState{Arc<tokio::Mutex<Option<Child>>>}` (14-24): a single slot, and a new spawn kills the existing child (1619-1624). `static PROJECT_PATH_CACHE: OnceLock<Mutex<HashMap>>` (447) | Commands return String; internal anyhow (`get_claude_dir` 138) |
| commands/mcp.rs (726) | Wraps the `claude mcp …` CLI and parses its text output; .mcp.json read/write; Claude Desktop import | none | Internal anyhow (99-117); commands String |
| commands/usage.rs (714) | Token/cost aggregation over every `~/.claude/projects/**/*.jsonl` (walkdir 252-289). Pricing is hardcoded for Opus 4 and Sonnet 4; other models cost 0 (66-75, 104-137) | none | String |
| commands/storage.rs (530) | Generic table browser/editor, raw SQL, DB reset on agents.db | AgentDb | String (anyhow imported) |
| commands/slash_commands.rs (471) | Markdown slash commands in ~/.claude/commands and <proj>/.claude/commands, plus defaults | none | Internal anyhow; commands String |
| commands/status.rs (453) | JSONL scanner, hook-event tailer, attention maps, tray badge, notifications, prefs | `StatusState`: 6× `Arc<std Mutex>` (62-73). `sessions` and `agent_sessions` are written but never read | String (never actually errs) |
| commands/terminal.rs (226) | PTY registry, one std::thread reader per PTY (136) | `TerminalRegistry{Arc<Mutex<HashMap<String,TerminalSession>>>}` (26) | String |
| commands/hooks.rs (152) | Writes ~/.noir/hooks/noir-hook.ps1; merges/removes hooks in ~/.claude/settings.json | none | String |
| commands/proxy.rs (162) | Proxy settings in `app_settings`, applied as process env vars | AgentDb | String |
| commands/screenshot.rs (68) | `explorer ms-screenclip:`, polls the clipboard (arboard), saves PNG to ~/.noir/snips | none | String |
| commands/floating.rs (42) | Creates/toggles the "floating" window | none | String |
| claude_binary.rs (720) | Claude install discovery (where/which, NVM, standard paths), version probe, best-version pick, stored path read from agents.db (39-66), `create_command_with_env` and `configure_no_window` | Opens its own SQLite connection (42) | `Result<String,String>` |
| process/registry.rs (537) | In-memory run_id → process map, live output buffer, kill logic | `ProcessRegistryState(Arc<ProcessRegistry>)` (531). Inside: `Arc<Mutex<HashMap>>` plus `next_id` starting at 1_000_000 (44) | String |
| web_server.rs (847) / web_main.rs (37) | Axum HTTP/WS "phone access" server and its clap CLI | `AppState{Arc<tokio::Mutex<HashMap<String,Sender>>>}` (63-67) | `Box<dyn Error>` plus a JSON `ApiResponse` |

No custom error type exists anywhere (no thiserror).

**Duplicated helpers**
- **Home / ~/.claude lookups:** claude.rs:138 (canonicalizes, which yields `\\?\` verbatim paths on Windows, and errors if ~/.claude is missing), claude.rs:617, status.rs:82, agents.rs:170/1367/1460/1805, hooks.rs:49/118/145, usage.rs:293/453/626/651, slash_commands.rs:284/363, mcp.rs:473.
- **~/.noir:** hooks.rs:52, screenshot.rs:52-55, status.rs:303-304. The `hook-events.jsonl` path is also hardcoded in the PS1 script (hooks.rs:12-28), and the `"noir-hook"` marker appears at hooks.rs:40 and :151.
- **agents.db path:** agents.rs:216-222, 857-861, 1493-1497; claude_binary.rs:39-40.
- **settings.json read-modify-write, with no locking and no atomic write:** hooks.rs:58-112 (backs up to `.noir-bak`, 104-110), hooks.rs:117-141 (no backup), claude.rs:953-971, 1140-1155 (full overwrite), 1999-2051 (replaces the whole `hooks` key, 2041), agents.rs:695-728.
- **`find_claude_binary` wrappers:** claude.rs:133, agents.rs:18, mcp.rs:19 (anyhow variant). web_server.rs:24-60 is a separate Unix-centric implementation.
- **`create_command_with_env`:** claude_binary.rs:647 (std, sets CREATE_NO_WINDOW); claude.rs:540-596 and agents.rs:1643-1697 (tokio copies that call the std version and discard it at 542/1645, so no CREATE_NO_WINDOW); mcp.rs:13 (thin wrapper).
- **Process kill / liveness:** claude.rs:1487-1495, registry.rs:363-435, agents.rs:1039-1052, agents.rs:1294-1315.
- **"Find `<sid>.jsonl` in any project dir":** agents.rs:1387-1405 and 1823-1841.
- **"JSONL to `Vec<Value>`":** claude.rs:1297-1309 and agents.rs:1845-1856.
- **First-message title:** status.rs:102-123 and claude.rs:500.
- **Proxy-settings loader:** main.rs:120-167 duplicates proxy.rs:30-62.
- **`app_settings` access:** proxy.rs, agents.rs:1579-1625, claude_binary.rs:43-65, and the frontend via generic storage_* commands. `claude_installation_preference` is read but only logged (claude_binary.rs:59-65).

---

## 4. Events (all `app.emit`, broadcast to every window; no `emit_to`/`emit_filter`; no Rust `listen`; no frontend `emit`)

| Event | Payload | Emitted at | Frontend listener |
|---|---|---|---|
| `terminal:data` | `{id, data: base64}` | terminal.rs:143 | TerminalPane.tsx:109 (filters by id on the client) |
| `terminal:exit` | `{id}` | terminal.rs:154 | TerminalPane.tsx:112 |
| `status:update` | `Vec<SessionStatus>` (every session in every project) | status.rs:290 (every 4s), :449 | DashboardView.tsx:82, FloatingWidget.tsx:27 |
| `agent:session` | `{agentId, sessionId}` | status.rs:403 | AgentGrid.tsx:416 |
| `agent:attention` | `{agentId, needs}` | status.rs:410 | AgentGrid.tsx:412 |
| `tray:focus-needs-you` | String agent id | main.rs:226 | NoirShell.tsx:94 |
| `agent-output:{run_id}`, `agent-error:{run_id}`, `agent-complete:{run_id}`, `agent-cancelled:{run_id}` | String / bool | agents.rs:947, 978, 1069/1125, 1248 | AgentExecution.tsx:322/335/348/375. Also in the unreachable AgentRunOutputViewer and SessionOutputViewer |
| `agent-output`, `agent-error`, `agent-complete` (unsuffixed) | String / bool | agents.rs:949, 980, 1068/1124 | **none** |
| `session-output-update` | `"{run_id}:{entire file}"`, re-sent whenever the file grows | agents.rs:1480 | **none** |
| `claude-output[:sid]`, `claude-error[:sid]`, `claude-complete[:sid]`, `claude-cancelled[:sid]` | String / bool | claude.rs:1681/1684, 1696/1699, 1527/1533/1723/1726/1734/1737, 1525/1531 | **none.** Only the unreferenced tauriEvents.ts mentions them; apiAdapter dispatches same-named DOM events in web mode only (343-415) |

Notifications go through the notification plugin (status.rs:415-431), not events.

---

## 5. Web server and proxy

**noir-web**
- It is a separate `[[bin]] noir-web` (Cargo.toml:20-22).
- It is **not in noir.exe**: main.rs has no `mod web_server`. It is compiled into the lib crate (lib.rs:7) and into noir-web (web_main.rs:6).
- **It ships in the installer.** The generated `src-tauri/target/release/nsis/x64/installer.nsi:400` installs `noir-web.exe` next to noir.exe; it was built with the Dec 9 release.
- **Network:**
  - Binds `0.0.0.0:<port>` (default 8080) at web_server.rs:831-835.
  - CORS allows any origin (776-779). There is no auth.
  - web_main's `--host` argument is parsed but ignored (web_main.rs:16-18 vs :33).
- **Real data it exposes:**
  - `/api/projects`, project sessions, and session history (calls commands::claude). The history path joins project_id without `safe_join` (claude.rs:1287-1290).
  - `/ws/claude` spawns `claude -p … --dangerously-skip-permissions` in a client-supplied `project_path` (445-500).
  - Other routes are stubs.
- **Build/runtime quirks:**
  - `include_str!("../../dist/index.html")` (111) means the lib and noir-web targets need a built `dist/` to compile.
  - `ServeDir("../dist/assets")` is relative to the working directory (826).
- **Reachability:** nothing in noir.exe or `src/` launches it. In the desktop app, apiAdapter's REST/WS fallback targets `tauri.localhost`, never this server.

**proxy.rs**
- It makes no network calls of its own. It persists `proxy_*` keys in `app_settings` and sets or clears the process env vars `HTTP(S)_PROXY`, `NO_PROXY`, `ALL_PROXY` (102-162).
- It runs at startup (main.rs:170) and on save (proxy.rs:96).
- Child processes inherit the vars: PTYs copy all env (terminal.rs:110-112), and claude_binary passes them explicitly (666-669).
- When enabled, fields that are now empty aren't removed (set only if non-empty, 130-152). `std::env::set_var` is called at runtime from an async command.

---

## 6. Non-Windows code paths

**Removed at compile time on Windows**
- main.rs:59-60 and 272-303 (macOS vibrancy).
- Cargo.toml macOS target deps: window-vibrancy, cocoa, objc. Tauri feature `macos-private-api`.
- tauri.conf.json: `macOSPrivateApi`, `bundle.macOS`, `bundle.linux`. Also `Info.plist`, `entitlements.plist`, `icon.icns`.
- claude_binary.rs: 169-211, 258-315, 354-433 (unix discovery) and 639-642.
- agents.rs:1605-1614 (unix exec-bit check).

**Compiled in, but the branch is dead on Windows**
- `else` branches of `cfg!`: claude.rs:1491-1495, agents.rs:1307-1315, registry.rs:372-416, terminal.rs:46-48 and 88-95.
- mcp.rs:472-484. On Windows, `mcp_add_from_claude_desktop` always returns Err (485-489), even though the live UI calls it (MCPImportExport.tsx:38).

**Unix assumptions that do run on Windows**
- agents.rs:1039-1052 runs an unconditional `kill -TERM/-KILL` on the 30s first-output timeout.
- agents.rs:1683-1694 splits and re-joins PATH on `:` and appends `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`. Windows uses `;`, so the last PATH entry gets mangled for execute_agent children.
- The NVM/Homebrew `/`-path checks never match Windows paths: claude.rs:568-592, agents.rs:1671-1680, claude_binary.rs:689-718.
- The env whitelists (HOME/USER/SHELL/NVM_*/HOMEBREW_*) are effectively no-ops, because nothing calls `env_clear` and children inherit the environment anyway.
- `validate_hook_command` uses `bash -n` (claude.rs:2059).
- The error text at claude_binary.rs:77 lists Unix paths.
- web_server.rs:24-60 uses a Linux bundled-binary path and `$HOME`.
- slash_commands.rs:97 splits on `/`, so namespaced commands likely don't split on Windows `\` paths. **Uncertain**: inferred from the code, not tested.

---

## 7. Tests
- There is only one test module: `commands/claude.rs:2083-2671`, with 31 `#[test]`s.
- All of them cover project-path resolution: `get_project_path_from_sessions` (bounded cwd scan, issue 465), `encode_project_path` and `decode_project_path`, `resolve_project_path` including its cache, the `PathProbe`-based resolver (Windows drive paths, backtracking, ambiguity), `session_jsonl_path`, and `validate_project_dir`.
- `tempfile` is used only by these tests but is declared as a normal dependency.
- No other Rust module has tests, there is no `tests/` directory, and there are no frontend tests.
- **Uncertain** (Cargo defaults, not executed): `commands` is compiled into three targets (lib, noir, noir-web), so `cargo test` should run the suite three times.

---

## 8. main.rs structure
- `main()` spans 105-421, and the `setup` closure alone is about 190 lines (115-306). In order, the closure does:
  - **DB init twice** (117 and 174): the first connection is wrapped in `AgentDb` only to read proxy settings, so migrations run twice.
  - Inline proxy SQL that duplicates proxy.rs (120-171).
  - Manages 5 states (175-189) and spawns 2 watchers (185-186).
  - Builds the tray with inline menu and click handlers that read `StatusState` directly (191-251).
  - Close-to-tray (256-264), the Windows corner fix (266-269), macOS vibrancy (272-303).
- Plugins (110-114): dialog, shell, notification, process, global-shortcut.
  - global-shortcut has no Rust registration and no JS import.
  - process has no JS package.
  - fs, http and clipboard-manager are Cargo deps (and have permissions in capabilities/default.json) but are never initialized.
- Unused crates: glob, libc, futures, async-trait, sha2, zstd, tower, cocoa, objc.
- `build.rs` is plain `tauri_build::build()` with no app command ACL, so both the "main" and "floating" windows can call all 97 commands.
- Panics at startup: a failing `init_database` (for example a corrupt agents.db) panics (117, 174); the default icon `expect` (204); and inside init_database, `expect` on app_data_dir (agents.rs:219-220).

---

## 9. Inconsistencies (facts)

**Naming**
- The opcode style is `get_/list_/save_` verbs. Prefix families are mixed: `mcp_*`, `storage_*`, `terminal_*`, and `slash_commands_list` vs `slash_command_get` (plural vs singular).
- Predicate form: `status_hooks_installed`.
- "Agent" means two unrelated things: saved CC agents in SQLite (agents.rs) vs noir agent cards (`register_agents`, `get_agent_statuses`).
- Look-alike pairs:
  - `list_running_sessions` vs `list_running_claude_sessions`
  - `get_session_output` vs `get_claude_session_output`
  - `get_session_status` vs `get_agent_statuses`
  - `load_session_history` vs `load_agent_session_history`
- There are two hooks subsystems: claude.rs:1950-2051 and hooks.rs.
- storage_* commands use camelCase Rust parameters under `#[allow(non_snake_case)]` (storage.rs:109, 232, 291, 335). Everything else uses snake_case.
- Success results are inconsistent: some commands return a `Result<String>` message ("…saved successfully"), others `()`.

**Sync vs async**
- 18 commands are sync: usage ×4, status ×4, hooks ×3, terminal ×5, floating, minimize. Per Tauri 2, sync commands run on the main thread.
- `get_usage_*` walk and read every JSONL file there.
- `get_agent_statuses` re-scans all JSONL, including a full line count of each file (status.rs:125-130, 202).
- `terminal_write` holds the single registry mutex across a PTY write (terminal.rs:177-183).

**Blocking IO inside async code**
- Only 5 commands use `spawn_blocking` (claude.rs:626, 736, 797, 896, 920).
- All other async commands do std::fs, rusqlite, or `std::process::Command::output()` inline:
  - Every mcp_* that shells out (mcp.rs:109).
  - `find_claude_binary`, which runs `where` plus `--version` probes, called from execute/check/mcp/agents.
  - `search_files` and `find_claude_md_files` (recursive walks).
  - `cleanup_finished_processes` holds the DB mutex while running `tasklist` per row (agents.rs:1275-1333).
- The background watchers use std::fs inside `tauri::async_runtime::spawn`. Every 4s, `scan_statuses` reads 50 lines of every transcript plus counts all lines of every transcript (status.rs:132-187, 282-295).

**Other**
- The `ProcessRegistry` never unregisters agent runs that complete normally (agents.rs:1012-1127, comment at 1122). The `live_output` String is unbounded.
- Unused registry methods: `register_sidecar_process` 85, `get_running_processes` 211, `get_process` 233, `is_process_running` 438, `cleanup_finished_processes` 495.
- `ClaudeProcessState`'s wait task takes whatever child is in the shared slot, not necessarily its own (claude.rs:1712-1716).
- Only claude_binary's commands get CREATE_NO_WINDOW. tokio spawns in claude.rs/agents.rs and the std `tasklist`/`taskkill`/`bash`/`explorer` spawns don't. A console window flash is expected but not verified.
- `terminal_create` with an existing id overwrites the registry entry without killing the old child (terminal.rs:162-166). PTY exit doesn't remove the entry (154).
- status.rs:360 handles `PreToolUse`, but hooks.rs:30 never installs it.
- `status_hooks_installed` uses a substring check (hooks.rs:151), while merge/remove use a structural check (32-45).
- Any webview can read or write arbitrary paths: `read_claude_md_file`, `save_claude_md_file`, `export_agent_to_file`, `import_agent_from_file`.
- `load_session_history` and `get_project_sessions` join ids without `safe_join` (claude.rs:1288, 806).
- storage_* interpolate frontend-supplied column names into SQL (storage.rs:250, 256, 308, 350). Only the table name is validated. `storage_execute_sql` runs arbitrary SQL.
- Release vs debug divergence: in release builds, `open_new_session` always errors and `check_claude_version` doesn't run `--version` (claude.rs:980-1015, 1053-1070).

**unwrap/expect**
- None operate on parsed user data in a way that can panic:
  - hooks.rs:83/88/95 are guarded by type checks.
  - agents.rs:115/118 and slash_commands.rs:108 are guarded.
  - usage.rs:429/435/599/605 use `partial_cmp().unwrap()` on f64 costs, which panics only on NaN. Costs are built from integer token counts, so that isn't reachable from normal data.
  - claude.rs:1647-1743 unwrap a std `Mutex` lock, which can only fail if the lock is poisoned.
- The startup DB `expect` (main.rs:117/174) is the one path where a bad user file (agents.db) aborts launch.
