# Smoke checklist

Manual checks for the running app, done in the dev VM (`docs/dev-vm.md`). Sections follow the nav
(Work, Monitor, Claude Code, Preferences). After a change, run the sections it touched plus **Shell**.
Checks that passed and whose code hasn't changed since are removed, so everything listed still needs
a run.

**Setup:** seed a throwaway `~/.claude` with `scripts/seed-claude-fixture.ps1` (or revert to a
snapshot), then `npm run build` and `npm run tauri dev`. Keep a copy of `~/.claude/settings.json`
before you start, so you can diff it afterwards.

## Shell

- [X] The app starts and every nav item opens its view.
- [ ] A crash in one view leaves the agents running:
  1. Add `throw new Error("crash test");` as the first line inside `UsageView()` in
     `src/views/usage/UsageView.tsx`, then run `npm run build` and restart noir.
  2. Open Usage: it shows "Something went wrong" with the error, while the Code cards keep running.
  3. Remove the line and rebuild.

## Code

- [X] "+ Agent" opens a card in the selected workspace, running `claude`, named Jak (or the first
      agent name no open card uses).
- [X] "+ Terminal" opens a plain PowerShell card (footer says "terminal"); after a restart it comes
      back as a plain shell.
- [X] Rename a card (double-click its title).
- [ ] A card's title bar shows the text cursor only over its name; everywhere else on it (except the
      buttons) shows the move cursor.
- [X] Drag a card onto another card's edge to split; resize with the dividers.
- [X] Fullscreen, then restore. A fullscreen card has the screenshot button and the needs-you marker
      (no close button).
- [X] The screenshot button inserts a PNG path into the card.
- [X] Close a card.
- [X] Restart noir: cards come back and resume their sessions (`claude --resume`).
- [ ] Needs you / your turn. Setup: in Hooks, install noir's status hooks, then open an agent card in
      demo-app (the seed script gives demo-app a permission rule for this test).
  - [ ] Permission: tell the card "Run `echo noir-needs-you`". When Claude asks permission, the card
        gets a pulsing amber outline ("needs you"), with a desktop notification and the tray badge (an
        amber dot with the number waiting, 1–9 or 9+). Approve it: the amber and the badge clear
        within seconds (green while it works, blue once it finishes).
  - [ ] While it's waiting, the tray menu's "Go to a waiting agent" brings noir up on that card.
  - [ ] Question: tell it "Use your question tool to ask me which colour I prefer." When the choices
        appear, the card turns amber. Pick one: the amber clears the same way.
  - [ ] Your turn: tell it "Say hi and stop." When it finishes, the card shows a blue dot and "your
        turn" (a notification only if "Notify when finished" is on). Sending a message turns it green.
  - [ ] The Dashboard and the floating widget show the same states and counts.
  - [ ] With "Highlight the card" off in Preferences, the cards show no amber or blue marker.

## Threads

- [ ] Open a thread from the left panel.
- [ ] Switch quickly between two threads: the right one ends up showing.
- [ ] "Resume" opens a card running `claude --resume <id>`.
- [ ] A long session (hundreds of messages) opens quickly and scrolls smoothly.
- [ ] Close a thread with its ✕: Threads says to pick a conversation.
- [ ] Click the thread's name to rename it (Enter saves, Escape cancels).
- [ ] The trash button deletes the thread after asking.

### The left panel (also beside Code)

The projects and their threads. Managing them happens here: right-click menus, the star, the eye toggle
and the New thread row (the separate Workspaces view is gone).

- [ ] Projects from `~/.claude/projects` are listed.
- [ ] Pin and unpin a project with its star; the pinned-only filter works.
- [ ] Rename a project's folder on disk: it drops out of the panel; with the eye toggle it shows as
      "missing" (no New thread). Rename it back and it recovers.
- [ ] Add a folder with +, then right-click it → Remove from the panel: it goes, pin included.
- [ ] Right-click a project → Hide from the panel: it goes, and its open thread closes. The eye toggle
      shows it as "hidden"; right-click → Show in the panel brings it back.
- [ ] Right-click a project → Delete history… asks first, then removes it. Afterwards the app still
      responds to clicks.
- [ ] An expanded project ends with "New thread": it opens an agent card in that folder, like
      right-click → New thread here or double-clicking the folder.
- [ ] Expand a project, start a new session there: the list picks it up within seconds.
- [ ] Right-click a session → Rename, type a name, Enter. The panel, the open thread and the Dashboard
      show it, and `claude --resume` in that folder lists it under the new name.
- [ ] Right-click a session → Delete… asks first; deleting the open one closes Threads. Afterwards the
      whole app still responds to clicks (it used to freeze).
- [ ] Right-click a session → Open and → Resume in a card do what a click and a double-click do.

## Dashboard and floating widget

- [ ] Statuses update live while a card runs.
- [ ] Clicking a row jumps to its card; a session no card is running says so instead.
- [ ] Rows show the project's real folder name (e.g. `demo-app`, hover for the full path).
- [ ] With the status hooks uninstalled, the Dashboard says so and its link opens Hooks.
- [ ] The floating widget follows the theme and shows the same counts as the Dashboard.

## Usage & cost

- [ ] Costs show for current models (Opus 5.5, Opus 4.8, …), not $0.00.
- [ ] Last 7 days, Last 30 days and All time each change the numbers; the old numbers stay (dimmed) while
      the next range loads.
- [ ] Sessions counts sessions (a handful), not API responses (thousands).
- [ ] Projects show their folder name (`noir`, `demo-app`), with the full path on hover.
- [ ] The day bars match your local days: work late in the evening lands on that day, not the next.
- [ ] A long page scrolls.

## Claude settings

- [ ] Change one setting (e.g. Verbose) and save. Diff `settings.json`: only that key changed,
      including `permissions.ask` / `defaultMode` and any keys noir doesn't edit.
- [ ] Each section's Save lights up only once that section has changes, and saves only its keys.
- [ ] Edit Permissions and Environment, save Permissions only: the Environment edits are still there.
- [ ] Add an Ask rule and save: it lands in `permissions.ask`; `defaultMode` is untouched.
- [ ] Opening the view and saving nothing adds nothing to `settings.json` (no `verbose: false`).
- [ ] A transcript retention of 0 or 1.5 can't be saved.
- [ ] Save twice in one visit after editing `settings.json` from outside in between: the outside
      edit survives.
- [ ] Errors show the backend's message, e.g. after making `settings.json` invalid JSON.

## Hooks

- [ ] Install, then uninstall noir's status hooks with the button; the line above it says "Installed"
      or "Not installed".
  - [ ] `settings.json` gains and then loses only noir's entries: UserPromptSubmit, PermissionRequest,
        PreToolUse (matcher `AskUserQuestion`), Notification and Stop.
  - [ ] A user hook in the same event survives both.
  - [ ] Uninstall also deletes `~/.noir/hooks/noir-hook.ps1`.
- [ ] "Your hooks" never lists noir's entries, installed or not.
- [ ] Add a Stop command to your hooks and save. The existing `UserPromptSubmit` and noir's Stop
      entry are still there, and the new command is written as
      `{"hooks": [{"type": "command", ...}]}`.
- [ ] Save lights up only after a change, and stays off while a command is empty or a tool pattern is
      invalid (the errors are listed).
- [ ] Templates › Protect the main branch, then Save: `settings.json` gets a PreToolUse `Bash` hook with
      `"shell": "powershell"`. In a card on `main`, asking Claude to commit is blocked with "Commit on a
      feature branch, not main."
- [ ] A command like `Remove-Item C:\x -Recurse` shows a warning under it.

## MCP servers

- [ ] With no workspace selected, only user servers show, and Add offers only the user scope.
- [ ] Select demo-app and add a stdio server with an environment variable and a quoted argument with a space
      (e.g. `"C:\My Files"`) in local scope: it lists under Local with its real command line.
- [ ] Add an HTTP server in project scope: demo-app gets a `.mcp.json`, and the server lists under Project as `http`.
- [ ] A server's environment shows its variable names, never their values.
- [ ] Test asks Claude Code to connect and shows its status and issue (a bad URL says it failed to connect).
- [ ] Remove asks first, then the server is gone from its scope.
- [ ] Import from a JSON file with an `mcpServers` map adds each server, and says which failed and why.
- [ ] Import from Claude Desktop without it installed says it wasn't found.

## Slash commands

- [ ] With no workspace selected, the view lists your commands from `~/.claude/commands`.
- [ ] Select a workspace (e.g. demo-app): its `.claude/commands` show too, and the scope filter appears.
- [ ] Create a user command and a project command; each lands in its own `commands` folder.
- [ ] Rename a command (or change its namespace): the old file is gone, no duplicate is left.
- [ ] A save that fails (e.g. a name with `/`) shows the error inside the dialog, which stays open.
- [ ] Delete the last command in a namespace: the empty namespace folder goes, `commands` itself stays.
- [ ] A long list scrolls.

## Files

- [ ] Open, edit and save a file under `~/.claude` (Save button or Ctrl+S). "Save *" means unsaved edits.
- [ ] Switch files while one is still loading: nothing is saved across files.
- [ ] Edit a file, then click another one: noir asks before discarding your edits. Cancel keeps them.
- [ ] Edit a file, go to another view and come back: the edits are still there.
- [ ] Open a folder, open a folder inside it, collapse the outer one and open it again: the inner one is still open.
- [ ] The editor is light in the light theme and dark otherwise.
- [ ] A non-UTF-8 file shows "Couldn't open this file" and says it isn't UTF-8 text.

## Saved agents

- [ ] New agent: name, icon, model, default task and system prompt save; the agent appears in the library.
- [ ] Edit an agent and cancel with changes: it asks first. Edit an imported agent that has hooks: they survive.
- [ ] Export an agent to a file, delete it (asks first), import the file: it's back.
- [ ] Run: the folder defaults to the selected workspace; Choose… picks another. Run stays disabled
      until there's a folder and a task.
- [ ] A run streams its output as it works, with the elapsed time ticking; it ends as Completed.
- [ ] Stop a run: it ends as Stopped (not Completed), in the run view and under Recent runs.
- [ ] Leave a running run (it asks), open it from Recent runs: its output keeps growing until it ends.
- [ ] A finished run in Recent runs shows its output, duration and cost; Copy JSONL / Markdown work.
- [ ] Hooks (with a folder chosen) edits that folder's project and local hooks.

## Preferences

- [ ] The theme applies at once, also in the floating widget's window, and persists across a
      restart.
- [ ] The startup intro switch takes effect on the next start.
- [ ] Notification switches persist across a restart.
- [ ] Agent names shows the built-in names (Jak, Daxter, …). Replace them with your own and Save: the next
      new agent card takes the first name no open card uses. It survives a restart.
- [ ] "Built-in names" goes back to Jak and Daxter; cards already open keep their names.
- [ ] Claude Code executable lists what was found; picking one saves it. With none picked, opening
      Preferences doesn't save one.
- [ ] Proxy settings save with their Save button.

### Saved-agents database

- [ ] Tables list with row counts; search filters a table once you stop typing.
- [ ] Edit a row, add a row, delete a row (asks first); a failed save shows its error in the dialog.
- [ ] SQL runs a SELECT (shows rows) and an UPDATE (says how many rows changed).
- [ ] Reset asks first, then the tables are back, empty.
