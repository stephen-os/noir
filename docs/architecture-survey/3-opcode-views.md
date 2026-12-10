# Survey: opcode-inherited views (snapshot at commit 1042c9f)

# Frontend audit: Agents, Usage, MCP, Commands, Settings

Everything here comes from reading the code and grepping it. I did not run the app and made no edits. Line refs are `file:line`; component files are under `src/components/` unless another path is given. Anything I couldn't confirm at runtime is marked **possible**.

## Top findings

1. **Agents › Execute can never run.** `CCAgents` renders `<AgentExecution agent onBack>` (CCAgents.tsx:275-281) without a `projectPath`. Inside, `const [projectPath] = useState(initialProjectPath || "")` has no setter (AgentExecution.tsx:91), and there is no picker anywhere (the comment at :283 says selection is "handled upstream", which noir doesn't do). So the Execute button is always disabled (:699), Enter does nothing (:683) and "Configure Hooks" never shows (:662). This contradicts BACKLOG.md:30, which says the saved-agent runner works.
2. **Clicking a run in "Recent Executions" does nothing visible.** `AgentRunsList` calls `useTabState().createAgentTab` (AgentRunsList.tsx:45, 80-88). That adds a tab to the opcode `TabContext`, which is still mounted (App.tsx:53) but has no renderer. `AgentRunOutputViewer` is only exported from the `components/index.ts` barrel, and nothing imports that barrel. **Possible:** after about 19 distinct clicks, `addTab` throws "Maximum number of tabs" (contexts/TabContext.tsx:176-179).
3. **Every backend error message is replaced.** `apiCall` catches any `invoke` failure and falls through to a REST `fetch` against the app's own origin (lib/apiAdapter.ts:134-160). The endpoint map is empty (:165-195), so every command hits `/api/unknown/<cmd>`. The real Rust error is swapped for an "HTTP error" or JSON-parse error. It also `console.log`s every call with its params (:139), which includes settings.json env values and SQL text. All `api.*` calls go through this.
4. **Settings › Save loses data in `~/.claude/settings.json`.**
   - It rewrites `permissions` as only `{allow, deny}` (Settings.tsx:190-193), which drops `ask`, `defaultMode` and `additionalDirectories`.
   - It drops env vars whose value is empty (:195).
   - It writes the whole file from the snapshot taken when Settings opened (`...settings`, :189). `save_claude_settings` overwrites the file outright (src-tauri/src/commands/claude.rs:1140-1151). With many `claude` PTYs running, any write they make in the meantime is lost (**possible** race).
5. **Saving in Settings › Hooks deletes noir's own `UserPromptSubmit` status hook.**
   - HooksEditor only knows 5 events (types/hooks.ts:16-22; HooksEditor.tsx:84-110) and serializes only those (:262-289, :294-318).
   - `update_hooks_config` replaces the whole `hooks` key (claude.rs:2041).
   - noir installs `UserPromptSubmit` (src-tauri/src/commands/hooks.rs:30), which this removes along with any other event (SessionStart, PreCompact, …).
   - noir writes Notification/Stop/SubagentStop as matcher groups `{"hooks":[...]}` (hooks.rs:97). The editor treats them as flat commands, so validation reports empty commands (lib/hooksManager.ts:168-173), and any command added in the editor is written in the flat shape.
6. **MCP doesn't work properly on Windows.**
   - "Import from Claude Desktop" always errors on Windows (mcp.rs:472-489, macOS/Linux only), and the message is then masked by #3.
   - Every `claude mcp …` call runs in noir's own working directory (mcp.rs:99-108). The "Local"/"Project" scopes therefore apply to that directory, and `project` scope would write `.mcp.json` there.
   - `mcp_list` hardcodes `transport:"stdio"`, `scope:"local"`, `running:false` and empty `args`/`env` (mcp.rs:286-303). So the scope grouping, "Running" badge, args and env sections of `MCPServerList` never show real data.
   - "Test" only runs `mcp get` and puts the result in the console (MCPServerList.tsx:136-137; mcp.rs:644-652).
   - Export is a disabled placeholder (MCPImportExport.tsx:146, 290).
   - "Use Claude Code as MCP Server" spawns an orphan `claude mcp serve` that nothing connects to (mcp.rs:615-639).
7. **A background poller runs for an unreachable feature.** `OutputCacheProvider` is mounted app-wide (App.tsx:52) and calls `list_running_sessions` every 3s forever (lib/outputCache.tsx:158-177). Its only consumers are unreachable viewers.
8. **noir's settings live in two places.** noir's own prefs (`NoirPrefs`: cardHighlight, notify, tray, notifyFinish) and the status-hook install toggle are in DashboardView.tsx:62, 91-104. The Settings destination holds opcode prefs plus the settings.json editor. Its "Claude Installation" picker only affects the opcode-era spawns (agents/claude/mcp `find_claude_binary`), not noir's PTY cards, which launch `powershell.exe` (src-tauri/src/commands/terminal.rs:45, 101-128).

---

## 1. Agents (`agents` → `CCAgents`)

### Component tree
| File | Lines | Children / notes |
|---|---|---|
| CCAgents.tsx | 564 | CreateAgent, AgentExecution, AgentRunsList, IconPicker (`ICON_MAP`), ui/{button, card, dropdown-menu, dialog, toast} |
| ├ CreateAgent.tsx | 357 | IconPicker, `@uiw/react-md-editor`, ui/{input, label, card, toast}; imports type `AgentIconName` from CCAgents |
| │ └ IconPicker.tsx | 462 | ~140 lucide icons imported statically (lines 2-144); `ICON_MAP` :461; `AVAILABLE_ICONS` :456 is unused |
| ├ AgentExecution.tsx | 999 | StreamMessage, ExecutionControlBar (101), ErrorBoundary (84), HooksEditor (930, project/local), `@tanstack/react-virtual`, ui/popover, `useTabState` (361) → TabContext (287), analytics hooks |
| │ └ StreamMessage.tsx | 739 | ToolWidgets.tsx (3000), react-markdown, Prism SyntaxHighlighter, lib/claudeSyntaxTheme (257) |
| └ AgentRunsList.tsx | 200 | ui/pagination (71), lib/date-utils, `AGENT_ICONS` from CCAgents (**circular value import**: CCAgents ↔ AgentRunsList), `useTabState` |

- **Shared with other destinations:** HooksEditor (also Settings). StreamMessage and ToolWidgets are only reachable here. noir's Threads renders transcripts with its own minimal renderer (ThreadView.tsx:16-64), so there are two separate implementations.
- **Unreachable related files (no importers):** AgentRunOutputViewer (828), AgentRunView (384), AgentsModal (439), AgentExecutionDemo (180), SessionOutputViewer (680), RunningClaudeSessions (174), widgets/{Todo 62, LS 228, Bash 70, index 26}, ToolWidgets.new.tsx (3), components/index.ts barrel.

### What it does at runtime
| Feature | Status |
|---|---|
| List / create / edit / delete saved agents (SQLite `agents.db`) | Works: `list_agents`, `create_agent`, `update_agent`, `delete_agent` are registered |
| Import / export `.noir.json` | Works: `import_agent_from_file`; export uses raw `invoke('export_agent_to_file')` (CCAgents.tsx:204), bypassing api.ts |
| Execute | **Dead** (finding #1). It would use opcode's headless model: `claude -p --system-prompt … --output-format stream-json --dangerously-skip-permissions` (src-tauri/src/commands/agents.rs:756-765), streamed back over `agent-output:<id>` events and rendered by StreamMessage. That is the opposite of noir's PTY model. |
| Recent Executions | Shows whatever is in the DB from old runs. Clicking does nothing (finding #2). Its `onRunClick` prop is never passed. |
| AgentExecution text | Model labels say "Claude 4 Sonnet/Opus" (:556, 620, 650; also CreateAgent:260, 284). The back-confirm text points to a "Running Sessions tab within CC Agents" that doesn't exist (:448). |

### Mixed responsibilities
**CCAgents.tsx**
| Lines | Content |
|---|---|
| 54-56 | Re-exports `AGENT_ICONS`/`AgentIconName` (icon registry lives in a page component) |
| 64-79 | State |
| 81-111 | Fetching |
| 113-185 | Handlers |
| 187-242 | File-dialog + invoke import/export |
| 244-252 | Pagination |
| 254-283 | Subview switch (create/edit/execute replace the whole page) |
| 287-506 | Layout |
| 508-561 | Toast + delete dialog |

**AgentExecution.tsx**
| Lines | Content |
|---|---|
| 38-76 | Props, plus `ClaudeStreamMessage` type exported from this view and consumed by StreamMessage |
| 84-129 | ~17 useState + 8 refs |
| 103-106 | Analytics hooks |
| 131-196 | Message-visibility business logic, including its own tool list |
| 198-211 | Two virtualizers |
| 213-280 | Effects: cleanup, autoscroll, 100ms timer, token sum |
| 285-408 | `handleExecute` (API + 4 event subscriptions + analytics + tab status) |
| 410-461 | Stop / IME / back-confirm |
| 463-533 | JSONL/Markdown serializer |
| 536-724 | Header + config (model selector, task input) |
| 726-796 | Output list |
| 806-936 | Fullscreen modal: a full copy of the output list |
| 938-996 | Hooks dialog |

**StreamMessage.tsx**
| Lines | Content |
|---|---|
| 55-84 | toolResults Map rebuilt in an effect |
| 86-107 | Summary / system-init |
| 109-316 | Assistant messages: markdown 123-158, thinking 160-171, 13-branch tool dispatch 183-270, fallback 279-297 |
| 318-636 | User messages: command regexes 335-368. tool_result classifier 373-610: de-dupe 374-395, content extraction 396-413, then branches for system-reminder, edit, multiedit, LS, Read, empty and default |
| 638-714 | Result card (copy of the markdown renderer) |
| 718-736 | Catch fallback |

**ToolWidgets.tsx (3000)**
| Lines | Widget |
|---|---|
| 1-65 | Imports (~48 icons, Prism, diff, react-markdown, plugin-shell `open`, Tabs, Input, framer-motion) |
| 70-122 | TodoWidget |
| 127-175 | LSWidget |
| 179-345 | LSResultWidget (tree parser + renderer) |
| 350-398 | ReadWidget |
| 402-570 | ReadResultWidget (`getLanguage` #1 at :408) |
| 574-626 | GlobWidget |
| 630-695 | BashWidget |
| 699-866 | WriteWidget (`getLanguage` #2 at :705; nested components `MaximizedView` portal :751 and `CodePreview` :804) |
| 870-1075 | GrepWidget |
| 1079-1120 | Module-level `getLanguage` #3 |
| 1123-1201 | EditWidget |
| 1205-1285 | EditResultWidget |
| 1289-1457 | MCPWidget |
| 1461-1487 | CommandWidget |
| 1491-1560 | CommandOutputWidget (ANSI parser, link detection) |
| 1564-1589 | SummaryWidget |
| 1593-1695 | MultiEditWidget |
| 1699-1772 | MultiEditResultWidget |
| 1776-1797 | SystemReminderWidget |
| 1801-2002 | SystemInitializedWidget |
| 2006-2057 | TaskWidget |
| 2061-2270 | WebSearchWidget |
| 2274-2314 | ThinkingWidget |
| 2318-2498 | WebFetchWidget |
| 2502-3000 | TodoReadWidget: search, filter, 4 view modes, JSON/MD export via `<a download>` data URI (2601-2640, **possibly** non-functional in WebView2), nested components `TodoCard` :2640, `StatsView` :2718, `BoardView` :2789, `TimelineView` :2824 (remounted on every render) |

TodoRead and MultiEdit are legacy tool names.

### Data loading
- `useEffect([])` → `loadAgents`/`loadRuns` with direct api calls (CCAgents.tsx:81-111). Loading/error/toast are local useState.
- Failures show **both** a banner and a toast (CCAgents:94-95; CreateAgent:96-100).
- Loading spinners are hand-made CSS `border-b-2` divs (CCAgents:371, 494, 549), not `Loader2` like the other destinations.
- Execution subscribes with imperative `listen()` inside the click handler and keeps the unlisten functions in refs.

### Duplication (agents-internal)
- Model selector exists twice: CreateAgent:239-290 vs AgentExecution:592-656, with different visuals.
- Output list exists twice: AgentExecution:764-789 vs 905-930, plus the empty/loading states at 745-762 vs 886-903.
- "Tools that have widgets" list exists twice and they differ: AgentExecution:168-171 (10 tools) vs StreamMessage:383 (13).
- The backwards scan for a matching tool_use appears 4 times: AgentExecution:160-178; StreamMessage:376-391, 495-511, 546-561.
- Markdown + SyntaxHighlighter config is duplicated: StreamMessage:132-155 = 661-684.
- Tool-result content extraction appears 10 times: ToolWidgets:134, 357, 584, 644, 888, 2133, 2335; StreamMessage:402; widgets/BashWidget:21; widgets/LSWidget:17.
- TodoWidget, LSWidget and BashWidget each exist twice (ToolWidgets vs the orphaned widgets/ folder).
- Formatters are repeated: AgentRunsList:63-78, ExecutionControlBar:27-45, AgentRunOutputViewer:516-530.
- Pagination is done differently in each place: CCAgents:458-480 inline, AgentRunsList uses `ui/pagination`.

### Styling
- framer-motion: CCAgents 13, CreateAgent 14, AgentExecution 17, AgentRunsList 5, ExecutionControlBar 5, IconPicker 7, ToolWidgets 11.
- Non-semantic colours: **ToolWidgets 203** (most frequent: `text-blue-500`×14, `text-green-500`×8, `text-red-400`×7, `text-green-400`×7; e.g. BashWidget green/red at 660-690), StreamMessage 10 (`green-500` at 426, 461, 479, 529, 568, 583, 599, 644, 652), AgentRunsList 3 (`green-500` running state at 118, 135-136), AgentExecution 2 (816-817), CCAgents 1 (`border-white` :549).
- `CreateAgent` forces `data-color-mode="dark"` on the MD editor (:320), which breaks the light theme.
- lib/claudeSyntaxTheme.ts has 54 hex/rgb values; gray and custom themes fall back to dark (:65, 80).
- Fixed overlays (`fixed inset-0 z-50` at AgentExecution:808; ExecutionControlBar `fixed bottom-6 z-50`) cover noir's titlebar and window controls.

### Opcode leftovers
- Analytics: `useTrackEvent`, `useComponentMetrics`, `useFeatureAdoptionTracking` at AgentExecution.tsx:35, 104-106, 312-372. All no-ops.
- Tab-system coupling: `updateTabStatus` (AgentExecution:97, 294-395) and `createAgentTab`.
- "CC Agents" branding: CCAgents:308, 340, 378, 382.

### Dead / unfinished
- Commented-out code: CCAgents:74 and 175-180 (`selectedRunId`, `viewRun`), :285.
- Props never passed: `AgentExecution.projectPath` and `tabId`; `AgentRunsList.onRunClick`; `StreamMessage.onLinkDetected`.
- widgets/index.ts:6-28 is a TODO list of 20 un-migrated widgets.

### Bugs and risky patterns
- AgentExecution:350: stale closure. `executionStartTime` is always null inside the listener, so duration is undefined (only used for analytics).
- AgentExecution:322-385: listeners attach only after `executeAgent` resolves, so the first output events can be lost (**possible** race).
- :250-266: a 100ms `setInterval` re-renders the whole view 10×/s while running.
- :325, 329: `[...prev, x]` appends make message growth O(n²) and unbounded.
- StreamMessage:63-77: every message rebuilds the tool-result map over all messages after render (O(n²) plus an extra render). `React.memo` (:739) does nothing because `streamMessages` gets a new identity on each message.
- AgentRunsList:151, 155: `{x && …}` renders a literal "0" when the value is 0.
- AgentExecution:719 and UsageDashboard:580: `split('/')` on Windows paths.
- CCAgents:245-247: deleting the last agent on a page leaves you on an empty page (**possible**).

---

## 2. Usage (`usage` → `UsageDashboard`)

### Component tree
| File | Lines | Notes |
|---|---|---|
| UsageDashboard.tsx | 723 | ui/{button, card, tabs (custom, 156), badge}. Nothing shared except ui. |

`UsageDashboard.original.tsx` (493) is dead.

### What it does at runtime
- Calls `get_usage_stats`, `get_usage_by_date_range` and `get_session_stats` (all registered). The backend parses `~/.claude/projects/*.jsonl`, so the feature works end to end and does not depend on the stream-json model.
- Costs (backend, outside frontend scope) come from hardcoded Opus-4 / Sonnet-4 price tables (src-tauri/src/commands/usage.rs:67-75). Every other model counts as $0 (:126-129), and any id containing `opus-4` gets Opus-4 pricing. **Possible** inaccuracy for current models; needs checking.
- The frontend model-name map uses ids like `claude-4-opus` (:67-75) that don't match real model ids, so raw ids are shown.
- The "By Session" tab actually lists projects (`project_name`/`project_path`, :574-594).

### Section map
| Lines | Content |
|---|---|
| 23-25 | Module-level `Map` cache (10-min TTL, never invalidated, no refresh button) |
| 30-42 | State |
| 44-89 | Formatters + cache helpers |
| 91-166 | Fetch + date math + cache writes |
| 168-201 | Effects (load; idle "preload" of tabs) |
| 203-312 | Memoized JSX fragments |
| 314-344 | Header + range buttons |
| 346-358 | Loading / error |
| 360-417 | Overview tab |
| 419-468 | Models tab |
| 470-550 | Projects tab (inline pagination) |
| 552-636 | Sessions tab (copy of that pagination) |
| 638-716 | Hand-rolled bar chart |

### Data loading
- `useCallback` + `useEffect`. The spinner only shows if there's no data yet (:107). After that, the range buttons stay enabled while a request is in flight (:336).
- Error banner with "Try Again" (:352-358). No toasts.
- If `stats` is null and there's no error, the page renders blank (`: null`, :719).

### Duplication and styling
- Pagination block exists twice (:515-542, :597-624).
- Its formatters (:45-65) copy those in other files.
- 0 colour violations and 0 motion.
- Nested scroll containers (:315 `overflow-y-auto` plus :347 `overflow-y-auto`).
- The `hasLoadedTabs` + `display:none` wrappers (:421-422, 472-473, 554-555, 640-641) are redundant because the custom `TabsContent` already returns null when not selected (ui/tabs.tsx:140).

### Dead pieces
- The `onBack` prop is accepted and ignored (`({ })` at :30).

### Bugs
- :166: `loadUsageStats` depends on `stats` and `sessionStats`, so the effect re-runs after every load and resets pagination (:171-172). The second run hits the cache.
- No request cancellation: switching ranges quickly can show data for the wrong range (**possible**).
- :138-145: the stats call uses UTC ISO dates while the session call uses local YYYYMMDD (:129-134). **Possible** off-by-one day.
- :508: dividing by `session_count` can produce NaN or Infinity.

---

## 3. MCP (`mcp` → `MCPManager`)

### Component tree
| File | Lines | Notes |
|---|---|---|
| MCPManager.tsx | 194 | ui/{tabs, card, toast} |
| ├ MCPServerList.tsx | 433 | ui/{button, badge}, `useTrackEvent` |
| ├ MCPAddServer.tsx | 464 | ui/{tabs, input, label, card, select via `SelectComponent`}, `useTrackEvent` |
| └ MCPImportExport.tsx | 368 | ui/* |

Not shared with other destinations.

### What it does at runtime
- Works: listing (with the caveats in finding #6), adding stdio/SSE servers (`claude mcp add`), removing, importing from a JSON file (`mcp add-json`).
- Broken or misleading: Claude Desktop import, scope semantics, Running/args/env display, Test, Export, Serve (all covered in finding #6).
- No stream-json dependency.
- api.ts wrappers with no UI: `mcpGet`, `mcpResetProjectChoices`, `mcpGetServerStatus` (backend is a TODO stub, mcp.rs:673-679), `mcpRead/SaveProjectConfig`.

### Mixed responsibilities
- `MCPServerList` mixes API calls, analytics, UI state and presentation: remove :101-122, test :127-149, icon/scope maps :154-195, item render :200-372.
- `MCPAddServer` keeps two parallel state sets and handlers for stdio and SSE (:44-54, 102-162 vs 165-221).

### Data loading
- Parent `useEffect([])` → `mcpList`. Children call api themselves and report back through callbacks.
- `loadServers` sets `loading`, which unmounts the whole Tabs tree (:128-180). Every refresh or add resets child state such as expanded rows.
- `MCPServerList` receives `loading={false}` hardcoded (:152), so its own spinner (:374-380) is dead.
- `onError` is also used for success messages, so they show as error toasts (MCPImportExport:50, 156).
- Remove and test failures only go to the console (MCPServerList:117-119, 138-145).
- Debug `console.log`s remain (MCPManager:49-52; api.ts:1080-1082).

### Styling
- Non-semantic colours: MCPServerList 11 (transport/scope icons amber/emerald/blue/slate/orange/purple :157-175; green "Running" badge :221; green hover :266), MCPImportExport 11 (blue/green :199-200, 304-317), MCPAddServer 2.
- Motion: MCPManager 5, MCPServerList 7.
- Row actions only appear on hover (`opacity-0 group-hover`, :260).

### Opcode leftovers
- Analytics calls: MCPServerList:22, 111-114, 134, 141-145; MCPAddServer:139-142, 199-202.
- Placeholders: `/usr/local/bin/weather-cli` (MCPAddServer:457) and the macOS/Linux-only Desktop import.

### Dead / unfinished
- `onBack`/`className` ignored (MCPManager:27-29).
- `connectedServers` is always `[]` (MCPServerList:57).
- TODOs at MCPServerList:136 and MCPImportExport:146.

### Bugs
- Args are split on whitespace (MCPAddServer:117), which breaks quoted args and Windows paths with spaces.
- Delete has no confirmation (MCPServerList:274-286).
- Env values are shown in plaintext (:357-362).
- **Possible:** `mcp_list` treats a continuation line containing `C:\…` as a new server named "C" (mcp.rs:259-271).

---

## 4. Commands (`commands` → `SlashCommandsManager`)

### Component tree
| File | Lines | Notes |
|---|---|---|
| SlashCommandsManager.tsx | 729 | ui/{button, input, label, textarea, card, badge, select, dialog}, `COMMON_TOOL_MATCHERS` from types/hooks.ts, `useTrackEvent` |

- **Shared:** the same component is also rendered in Settings › Commands (Settings.tsx:979-983) and in the unreachable ProjectSettings.tsx (218).

### What it does at runtime
- List, create, edit and delete user-scope commands (`slash_commands_list`/`save`/`delete`) works.
- NoirShell renders `<SlashCommandsManager />` with no `projectPath` (NoirShell.tsx:234). Project commands are never listed, the "Project" filter is always empty, and the Project scope option is disabled (:537).
- Editing a name or namespace writes a new file without deleting the old one (handler :168-197; backend builds the path from name/namespace, src-tauri/src/commands/slash_commands.rs:370-373). **Likely** leaves duplicates.

### Section map
| Lines | Content |
|---|---|
| 49-74 | `EXAMPLE_COMMANDS` |
| 77-84 | Icon logic |
| 95-121 | 13 useState |
| 124-140 | Load |
| 142-257 | Handlers |
| 260-300 | Filter + grouping (business logic) |
| 302-355 | Header / filters / error |
| 357-504 | Grouped list |
| 506-679 | Edit dialog |
| 681-726 | Delete dialog |

### Data loading
- `useEffect([projectPath])`. Errors go to an inline banner (:350-355), not a toast.
- A save error (:193) lands behind the open dialog and is invisible until the dialog closes.

### Layout
- Built as an embedded panel: the root is `space-y-4` with no padding, height or scroll (:303) and the heading is `h3 text-lg` (:307).
- As a top-level destination it sits edge-to-edge inside `overflow-hidden` parents (NoirShell.tsx:161, 190). Long lists are **likely** clipped and unscrollable.

### Other
- 0 colour violations; 5 motion uses (:479-495).
- Analytics: `trackEvent.slashCommandCreated` sends `command_type: 'custom'` on both branches (:185).
- `scopeFilter` prop is never passed in noir.

---

## 5. Settings (`settings` → `Settings`)

### Component tree
| File | Lines | Notes |
|---|---|---|
| Settings.tsx | 1022 | ui/*, `useTheme` → contexts/ThemeContext (188), services/tabPersistence (200) |
| ├ ClaudeVersionSelector.tsx | 379 | `simplified` branch (:196-~280) is what Settings uses; the full branch (onSave/isSaving) is only used by unreachable ClaudeBinaryDialog (139) |
| ├ HooksEditor.tsx | 930 | lib/hooksManager (249), types/hooks (125), ui/{tooltip, select, dialog, tabs, textarea, badge}. Shared with AgentExecution (dead path) and ProjectSettings (unreachable) |
| ├ SlashCommandsManager.tsx | 729 | Shared with the Commands destination |
| ├ StorageTab.tsx | 955 | Own Toast/ToastContainer |
| └ ProxySettings.tsx | 167 | Raw `invoke` (:2, 42, 69), not api.ts; parent passes `setToast` in |

### What each tab does
| Tab | Status |
|---|---|
| General | Theme (dark/gray/light/custom, applied instantly). `includeCoAuthoredBy` (legacy key; the global rules mention `attribution.*`), `verbose`, `cleanupPeriodDays`. Claude binary picker (affects opcode spawns only). **"Remember Open Tabs"** (:659-681) controls an invisible tab system, so it's dead. Startup intro saves instantly to `app_settings` plus a localStorage mirror. |
| Permissions / Environment | Edit settings.json; data loss on save (finding #4) |
| Advanced | `apiKeyHelper`. The "raw JSON that will be saved" viewer (:941-946) shows `settings` state, which does **not** include pending rule or env edits (those live in separate state and are merged only at save, :188-200), so it's inaccurate |
| Hooks | User scope only; destructive save (finding #5). Project/local editing only exists in unreachable ProjectSettings |
| Commands | Duplicate of the destination |
| Storage | Raw CRUD + arbitrary SQL + "reset DB" on `agents.db` |
| Proxy | Sets process env vars (src-tauri/src/commands/proxy.rs:102-116), which **likely** reach PTYs spawned afterwards |

### Settings.tsx section map
| Lines | Content |
|---|---|
| 58-95 | ~15 useState + 2 refs that pull child state: `getUserHooks` :80, `saveProxySettings` :87 |
| 97-107 | Mount loads |
| 112-176 | Loaders and parsing |
| 181-233 | Save orchestration: settings.json, binary path, user hooks via child ref, proxy via child ref |
| 238-318 | Row CRUD |
| 320-371 | Header + error |
| 380-390 | 8-tab list |
| 393-714 | General: theme buttons ×4 copy-paste :408-455, custom colour inputs ×6 copy-paste :465-583 |
| 717-837 | Permissions: allow and deny blocks copy-paste :727-773 vs :776-821, with parallel handlers :245-282 |
| 840-912 | Environment |
| 914-950 | Advanced |
| 953-976 | Hooks |
| 979-983 | Commands |
| 986-988 | Storage |
| 991-1001 | Proxy |
| 1009-1017 | Toast |

### HooksEditor.tsx section map
| Lines | Content |
|---|---|
| 84-110 | `EVENT_INFO` (5 events) |
| 112-128 | State |
| 142-178 | Editable-model initializer, **duplicated** at 208-249 |
| 182-205 | Load |
| 251-259 | Ref-based dirty tracking (`isInitialMount`), fragile |
| 261-290 | `getHooks` serializer, **duplicated** in `handleSave` 294-318 |
| 332-510 | CRUD |
| 405-439 | Templates |
| 441-455 | Validation; runs on the **saved** `hooks`, not on edits |
| 512-731 | Render helpers |
| 733-890 | Layout |
| 892-930 | Template dialog |

- Its Save button is disabled when `!projectPath` (:777), so in user scope it only works through the parent's `hideActions`.

### StorageTab.tsx section map
| Lines | Content |
|---|---|
| 48-81 | Types |
| 83-102 | 17 useState |
| 104-176 | Load / search |
| 179-252 | Primary-key logic + CRUD |
| 254-277 | SQL |
| 279-300 | Reset |
| 306-330 | Formatters |
| 331-553 | Selector / table / pagination |
| 572-943 | Five dialogs: edit, new, delete, reset, SQL editor |

### Data loading
- Parent loads 3 things. Each tab child fetches its own data independently.
- Dirty state is lifted through `onChange(hasChanges, getter, saver)` callbacks plus refs.
- Two save models are mixed: theme, tab persistence and startup intro save instantly; everything else waits for the Save button.
- Two ToastContainers can stack (Settings plus StorageTab).

### Styling
- Settings has 32 non-semantic colours: green/red rule labels :730-735, 778-783; example chips :828-832; blue env chips :905-907; amber :648.
- HooksEditor 13 (red/yellow/amber :654-658, 720-724, 796, 804-816); StorageTab 3 (:843).
- Motion: Settings 13, HooksEditor 5, StorageTab 5.
- Error banner uses `mx-4` (:365) while every other block uses `p-6`.
- Nested scrollers (:321 and :379).

### Opcode leftovers
- macOS/bash: `Read(~/.zshrc)` (:831); `.sh` placeholder (:929).
- HOOK_TEMPLATES are bash/macOS: `osascript` around types/hooks.ts:116, plus `jq`, `[[ ]]` and `~/` (:83-125).
- Dangerous-pattern checks are Unix-only (hooksManager.ts:196-234).
- Analytics: `trackEvent.settingsChanged` (:672, 698).

### Dead pieces
- `onBack` ignored (:58-60).
- `HooksEditor.readOnly` is never true.
- `ClaudeVersionSelector` full mode is unreachable.

### Bugs
- `HooksEditor key={activeTab}` (:965) plus the custom TabsContent unmounting means: switch tabs after editing hooks, and `userHooksChanged` stays true while `getUserHooks.current` holds the unmounted editor's closure. Save then persists edits the UI no longer shows, and returning to the tab silently resets them.
- Inline `onChange` arrows make the child notify-effects re-run on every parent render (ProxySettings:60-65; HooksEditor:262-290).
- StorageTab search fires a backend call per keystroke with no debounce, so out-of-order responses are possible (:168-175, 394). `useDebounce` exists but is unused.
- After reset, `loadTables` sees the old `selectedTable` and doesn't auto-select (:283-285).
- Reset drops `app_settings`, but the `app_setting:*` localStorage mirror survives and `getSetting` reads it first (lib/api.ts:1395-1399).

---

## Cross-cutting

### Data-loading patterns
| | Agents | Usage | MCP | Commands | Settings |
|---|---|---|---|---|---|
| Fetch | useEffect + api, raw invoke | useCallback+effect, module cache | parent effect; children call api | effect on projectPath | parent effect; each tab self-loads; raw invoke in Proxy |
| Loading UI | CSS spinner | Loader2 (first load only) | Loader2, unmounts tree | Loader2 | Loader2 per child |
| Error UI | banner + toast | banner + retry | banner / toast / console | banner (hidden by dialog) | banner + toast |
| Empty state | icon + CTA | text / blank | icon | card + CTA | text |

- None of the five use `useApiCall` (115), `useLoadingState` (47), `useDebounce` (47), `usePerformanceMonitor` (123) or the zustand stores `agentStore`/`sessionStore` (429; stores/README.md calls them "example implementations"). All of those are unused anywhere.
- noir-native destinations work differently: raw `invoke` + `listen` + the `logError` helper (DashboardView.tsx:71-104; useLiveProjects polling every 5s).

### Duplication beyond the per-destination lists
- **Page header + back button.** The opcode style (`text-heading-1`, `p-6`, `max-w-6xl`) appears in CCAgents:291-344, CreateAgent:127-177, AgentExecution:541-573, Usage:318-344, MCP:101-110 and Settings:324-355. The noir style (compact `text-sm` heading, 16px ArrowLeft) appears in DashboardView:115-116, ThreadView:106-107 and WorkspacesManager:178. Usage, MCP and Settings take `onBack` but render no back button.
- **Error banner** (`bg-destructive/10 border-destructive/50`): CCAgents:351, CreateAgent:186, AgentExecution:585, Usage:353, MCP:119, Settings:365, SlashCmds:351, HooksEditor:745, StorageTab:~564.
- **Toast state + container block:** CCAgents:70/509, CreateAgent:54/335, MCP:34/184, Settings:69/1009, StorageTab:102/944.
- **Delete-confirm dialogs:** CCAgents:520-561, SlashCmds:682-726, StorageTab:724-768.
- **Env key/value editors** (each with its own `EnvironmentVariable` interface): Settings:48, 287-310, 867-897 and MCPAddServer:23, 59-100, 224-270.
- **`window.confirm` unsaved/leave guards:** CreateAgent:106-116, AgentExecution:444-461.
- **Grouped lists:** by scope in MCPServerList:63-68, by namespace/scope in SlashCmds:291-300.
- **Two hook-management systems write the same `hooks` key:** HooksEditor and DashboardView → hooks.rs.
- **CSS defined twice:** `.rotating-symbol` and `.shimmer-hover` in styles.css:761-815 and assets/shimmer.css:146-203.

### Styling totals
- **291** non-semantic Tailwind colour classes across the in-scope files; 203 of them in ToolWidgets.
- 0 hex/rgb values in components; 54 in lib/claudeSyntaxTheme.ts.
- **112** framer-motion uses across 13 files. UsageDashboard, MCPAddServer, MCPImportExport, ProxySettings, ClaudeVersionSelector and StreamMessage use none.
- Opcode typography utilities (`text-heading-1`, `text-body-small`, `text-caption`, `text-label`, `text-display-2`; styles.css:351-410) are used only by inherited screens. noir screens use raw `text-sm`.

### Opcode leftovers
- **Analytics:** `analytics.initialize()` and `resourceMonitor.startMonitoring(120000)`, a 2-minute timer feeding a no-op (main.tsx:23, 26). `AnalyticsErrorBoundary` (main.tsx:70). lib/analytics totals 1614 lines and useAnalytics.ts 661. Call sites: AgentExecution 9, MCPServerList 5, MCPAddServer 4, Settings 4, SlashCmds 3.
- **macOS:** `is-macos` class (main.tsx:27-36; styles.css:338); Claude Desktop import (mcp.rs); osascript templates.
- **Web mode:** apiAdapter.ts in full (449): REST fallback, WebSocket streaming :291-418, unused `initializeWebMode` :423. Backend `web_server.rs` also exists.
- **Tabs:** TabProvider, useTabState, tabPersistence and the "Remember Open Tabs" toggle.
- **Polling:** OutputCacheProvider (finding #7). **Possible:** under StrictMode its `startBackgroundPolling` (:158-164) can leak a second interval in dev.

### Unused API surface
These api.ts methods are called by nothing reachable: `listAgentRunsWithMetrics`, `getAgentRunWithRealTimeMetrics` (dead files only), `mcpGet`, `mcpResetProjectChoices`, `mcpGetServerStatus`, `mcpRead/SaveProjectConfig`, `validateHookCommand`, `getMergedHooksConfig`, `getUsageDetails`, `exportAgent`, `importAgent`, `slashCommandGet`, `getAgent`, `cleanupFinishedProcesses`, `getLiveSessionOutput`, `getSessionStatus`, `executeClaudeCode`.

### Other risky shared patterns
- `ui/toast.tsx:49-57`: the auto-dismiss timer depends on `onDismiss`, and every caller passes an inline arrow. **Possible** that the timer keeps resetting and the toast never dismisses while the parent keeps re-rendering.
- **Possible** bundle cost: the agents chunk pulls in the MD editor, ~140 icons, Prism, diff, react-markdown and react-virtual for a feature whose run path is dead.
