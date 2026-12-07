# noir — backlog

Running list of planned work. Not in priority order within sections.

---

## 1. New logo / brand art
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
- ⏳ **Checkpoints / timeline + diff** — DEFERRED. Coupled to opcode's *managed-session* streaming runtime (checkpoints are recorded during opcode's own `ClaudeCodeSession` streaming via `track_session_messages`). noir runs `claude` in a raw PTY, so no checkpoint data is produced → nothing to show. Needs a managed-session mode or a PTY-side checkpoint mechanism. Bigger effort.
- ✅/n/a: "back-less views need back/title headers" — obsoleted by the IA redesign. The top icon-nav is always visible and highlights the active destination, so it IS the exit mechanism; the inherited views keep their own headers/back buttons. No change needed.
- ⏳ **Theming-consistency pass** — the inherited views (CCAgents, Usage, MCP, slash-commands, CLAUDE.md editor) still use opcode's original styling, not noir's dark-card aesthetic. **Needs Stephen's eyes** — this is iterative visual work best done against the running app, not blind. Left for a review-together pass.
- ✅ Cleanup: pruned `AppContent` (folded away), `CustomTitlebar`, `TerminalsView`, `AgentsMode`, `FilesEditorView`, `MarkdownEditor`, plus dead variants `App.cleaned` / `ClaudeCodeSession.refactored` and the now-orphaned `TabContent`/`TabManager`. (commit `e407cea`)

### B. Make persistence real — resume conversations — ✅ done
The hook watcher now links each card to its latest Claude `session_id` (both ride the same hook event) and emits `agent:session`; `AgentGrid` records it and rewrites that card's relaunch command to `claude --resume <id>`, persisted in `noir:agents`. On restart the card reopens where it left off. (commit `db6b1c5`) — requires live-detection hooks installed.

### C. Jump-to-agent — ✅ done (Dashboard)
Dashboard rows are clickable → switch to Code + `noir:focus-agent {sessionId}`; `AgentGrid` resolves it (by session id or agent id) and focuses + maximizes the card. (commit `db6b1c5`) Tray-click jump to a specific needs-you agent is not wired (tray left-click just restores the window) — a smaller follow-up.

### D. Threads → active work — ✅ done
Thread view has a "Resume in a card" button that opens a new agent running `claude --resume <session>` in that project. (commit `db6b1c5`)

### E. Finish notifications + real tray — ✅ mostly
- ✅ Optional "notify when finished" desktop notification on Stop/SubagentStop (`notify_on_finish` pref + Dashboard toggle). (commit `db6b1c5`)
- ✅ Tray left-click restores the main window. (commit `db6b1c5`)
- ⏳ **Real painted tray-icon badge** (vs the current hover tooltip count) — needs icon compositing; not done.
- ⏳ **Minimize-to-tray** — skipped: Tauri 2 has no clean `Minimized` window event, only a fragile `Resized`+`is_minimized` hack. Left out deliberately. Close-to-tray still works.

### F. Remove dead code — ✅ done
Pruned the dead components (see A). Lazy-loaded the non-default destinations (`React.lazy` + `Suspense`), splitting `editor-vendor` (1.7 MB), `syntax-vendor` (636 KB) and CodeMirror out of the initial bundle: main chunk ~1,524 KB → ~544 KB. (commits `e407cea`, `76858d1`)

### G. Type safety / build — ✅ done
`npx tsc --noEmit` is clean. Fixed the real errors (unused `AppContent`, write-only `currentScreen`). (commit `e407cea`)

### H. Smaller
- ✅ Replace-with-local agent import — already wired in CCAgents (`importAgentFromFile`, the Import menu item).
- ⏳ Surface swallowed `invoke` errors (many `.catch(()=>{})`) — **not done**: broad, cross-cutting, and needs a chosen UX (toast vs inline). Left as a deliberate pass rather than a scattered sweep.
- ⏳ Code-signing to kill the SmartScreen "unknown publisher" warning — **needs Stephen**: requires a code-signing certificate to obtain/provide.
- ⏳ Non-Windows support — deferred (PowerShell shell + hook helper are Windows-only).

---

## Known rough edges (reference)
- Card-level amber needs hooks installed **globally** via the Dashboard toggle; `claude -p` doesn't fire `Notification` so needs an interactive permission prompt to light up.
- Tray "badge" is currently a hover tooltip, not a painted icon number.
- Agent card = shell auto-running `claude`; exiting claude leaves a PowerShell prompt (by design).
- noir derives opcode (AGPL-3.0) — fine for personal use; matters only if distributed.
