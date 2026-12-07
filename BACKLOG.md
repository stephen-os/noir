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
- Polish: the back-less tool views (Usage / CLAUDE.md / slash-commands) rely on the persistent shell nav to exit; add in-view back/title headers for consistency.
- Polish: the newly-wired inherited views (CCAgents, Usage, MCP, slash-commands, CLAUDE.md) use opcode's original styling, not noir's dark-card aesthetic — do a theming-consistency pass so they match the rest of the app.
- Cleanup: now-unused components to prune — `AgentsMode.tsx` (replaced by CCAgents), `FilesEditorView.tsx` + `MarkdownEditor.tsx` (replaced by FileTreePanel + FileEditorMain / folded into Files), old `AppContent`/`CustomTitlebar`/`TerminalsView` (pre-shell-redesign).

### B. Make persistence real — resume conversations
On restart, cards respawn `claude` fresh (prior conversation lost). We now have the `NOIR_AGENT_ID`↔`session_id` link from hook events — record each card's latest session_id and relaunch with `claude --resume <id>` so cards truly reopen where they left off.

### C. Jump-to-agent
Clicking a "needs you" row in the Dashboard (and tray) should focus + bring that agent card to front / maximize it. Closes the loop between detection and action.

### D. Threads → active work
In Thread view, a "Resume in a card" button that opens a new agent running `claude --resume <session>` in that project.

### E. Finish notifications + real tray
Requirement #6 ("notify when an agent stops") is only half done — `Stop` clears amber but fires no "finished" toast. Add optional finish notification. Upgrade the tray from tooltip-count to a real icon badge, add minimize-to-tray (currently only close-to-tray), and left-click-to-show.

### F. Remove dead code
`AppContent`, old `CustomTitlebar`, `TerminalsView`, GitHub-browser remnants, and many now-unused opcode components inflate the bundle (`editor-vendor` ~1.7 MB, `syntax-vendor` ~0.6 MB) and add confusion. Prune + lazy-load the heavy vendors.

### G. Type safety / build
The build relies on esbuild skipping types; `npm run build` (tsc) fails on real type errors (e.g. `analytics/index.ts`). Fix them so `tauri build`/`npm run build` type-check cleanly.

### H. Smaller
- Surface swallowed `invoke` errors (many `.catch(()=>{})`).
- Code-signing to kill the SmartScreen "unknown publisher" warning.
- Non-Windows support is deferred (PowerShell shell + hook helper are Windows-only).
- Replace-with-local agent import (we removed the GitHub browser).

---

## Known rough edges (reference)
- Card-level amber needs hooks installed **globally** via the Dashboard toggle; `claude -p` doesn't fire `Notification` so needs an interactive permission prompt to light up.
- Tray "badge" is currently a hover tooltip, not a painted icon number.
- Agent card = shell auto-running `claude`; exiting claude leaves a PowerShell prompt (by design).
- noir derives opcode (AGPL-3.0) — fine for personal use; matters only if distributed.
