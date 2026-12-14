# Smoke checklist

Manual checks for the running app, done in the dev VM (`docs/dev-vm.md`) after each migration step
(`docs/architecture.md` §8 and §14). Run only the sections for the views a change touched, plus
**Shell**.

**Setup:** seed a throwaway `~/.claude` with `scripts/seed-claude-fixture.ps1` (or revert to a
snapshot), then `npm run build` and `npm run tauri dev`. Keep a copy of `~/.claude/settings.json`
before you start, so you can diff it afterwards.

## Shell

- [X] The app starts and every nav item opens its view.
- [X] Minimize hides to the tray; tray left-click restores the window.
- [X] The floating widget toggles from the titlebar.
- [ ] A crash in one view leaves the agents running:
  1. Add `throw new Error("crash test");` as the first line inside `UsageView()` in
     `src/views/usage/UsageView.tsx`, then run `npm run build` and restart noir.
  2. Open Usage: it shows "Something went wrong" with the error, while the Code cards keep running.
  3. Remove the line and rebuild.

### Feedback
1. I dont know how to test the crash. Could you give instructions here.  → Steps added above.

## Workspace panel (beside Code and Threads)

- [X] Projects from `~/.claude/projects` are listed.
- [ ] Rename a project's folder on disk: it drops out of the panel; with the eye toggle it shows as
      "missing" (no New thread). Rename it back and it recovers.
- [X] Pin and unpin a project with its star; the pinned-only filter works.
- [ ] Add a folder with +, then right-click it → Remove from the panel: it goes, pin included.
- [ ] Right-click a project → Hide from the panel: it goes, and its open thread closes. The eye toggle
      shows it as "hidden"; right-click → Show in the panel brings it back.
- [ ] Right-click a project → Delete history… asks first, then removes it.
- [ ] An expanded project ends with "New thread": it opens an agent card in that folder, like
      right-click → New thread here or double-clicking the folder.
- [ ] Expand a project, start a new session there: the list picks it up within seconds.
- [ ] Right-click a session → Rename, type a name, Enter. The panel, the open thread and the Dashboard
      show it, and `claude --resume` in that folder lists it under the new name.
- [ ] Right-click a session → Delete… asks first; deleting the open one closes Threads.
- [ ] Right-click a session → Open and → Resume in a card do what a click and a double-click do.

## Code

- [X] "+ Agent" opens a card in the selected workspace, running `claude`
- [X] Rename a card (double-click its title).
- [X] Drag a card onto another card's edge to split; resize with the dividers.
- [X] Fullscreen, then restore.
- [X] The screenshot button inserts a PNG path into the card.
- [X] Close a card.
- [ ] "+ Terminal" opens a plain PowerShell card (footer says "terminal"); after a restart it comes
      back as a plain shell.
- [ ] A fullscreen card has the screenshot button and the needs-you marker (no close button).
- [X] Restart noir: cards come back and resume their sessions (`claude --resume`).
- [ ] Needs you / your turn. Setup: in Hooks, turn on noir's status hooks, then open an agent card in
      demo-app (the seed script gives demo-app a permission rule for this test).
  - [ ] Permission: tell the card "Run `echo noir-needs-you`". When Claude asks permission, the card
        turns amber ("needs you"), with a desktop notification and the tray badge (an amber dot with
        the number waiting, 1–9 or 9+). Approve it: the amber and the badge clear within seconds
        (green while it works, blue once it finishes).
  - [ ] Question: tell it "Use your question tool to ask me which colour I prefer." When the choices
        appear, the card turns amber. Pick one: the amber clears the same way.
  - [ ] Your turn: tell it "Say hi and stop." When it finishes, the card shows a blue dot and "your
        turn" (a notification only if "Notify when finished" is on). Sending a message turns it green.
  - [ ] The Dashboard and the floating widget show the same states and counts.
  - [ ] With "Highlight the card" off in Preferences, the cards show no amber or blue marker.

### Feedback 
1. We should add a button for adding a regular terminal. Should be simple with no code duplication.  → Batch 1.
2. Fullscreen's card should still include screenshot. I am fine with it not having the close out button. → Batch 1.
3. the card glowing amber should be anytime that the agent requires input from me. Its anything blocking it. Please also build in instructions for what I should ask the agent to do for me to cause a block and build in a test permission. → Batch 2: amber when blocked, blue "your turn" when done; tests above.

## Threads

- [X] Open a thread from the left panel.
- [X] Switch quickly between two threads: the right one ends up showing.
- [X] "Resume" opens a card running `claude --resume <id>`.
- [X] Tool calls show as widgets (Bash, Read, Edit diffs, todos), in every theme.
- [X] A long session (hundreds of messages) opens quickly and scrolls smoothly.
- [ ] Close a thread with its ✕: Threads says to pick a conversation.
- [ ] Click the thread's name to rename it (Enter saves, Escape cancels).
- [ ] The trash button deletes the thread after asking.

### Feedback
1. No way to test "nothing selected". We should maybe add something to close the thread?  → Close button, batch 1.
2. Bug: When the conversation is hidden, it still keeps the last conversation from the now hidden thread open. → Fixed, batch 1.
3. Should we be able to rename thread and manage them here? It almost seems to me that management and viewership are similar enough that we could probably get away with folding it all into threads.  → Agreed: right-click menus, a "New thread" row, renames in Claude's session file. Batch 3, done.

## Files

- [ ] Open, edit and save a file under `~/.claude` (Save button or Ctrl+S). "Save *" means unsaved edits.
- [ ] Switch files while one is still loading: nothing is saved across files.
- [ ] Edit a file, then click another one: noir asks before discarding your edits. Cancel keeps them.
- [ ] Edit a file, go to another view and come back: the edits are still there.
- [ ] Open a folder, open a folder inside it, collapse the outer one and open it again: the inner one is still open.
- [ ] The editor is light in the light theme and dark otherwise.
- [ ] A non-UTF-8 file shows "Couldn't open this file" and says it isn't UTF-8 text.

## Dashboard and floating widget

- [ ] Statuses update live while a card runs.
- [ ] Clicking a row jumps to its card; a session no card is running says so instead.
- [ ] Rows show the project's real folder name (e.g. `demo-app`, hover for the full path).
- [ ] With the status hooks off, the Dashboard says so and its link opens Hooks.
- [ ] The floating widget follows the theme and shows the same counts as the Dashboard.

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

## Preferences › Saved-agents database

- [ ] Tables list with row counts; search filters a table once you stop typing.
- [ ] Edit a row, add a row, delete a row (asks first); a failed save shows its error in the dialog.
- [ ] SQL runs a SELECT (shows rows) and an UPDATE (says how many rows changed).
- [ ] Reset asks first, then the tables are back, empty.
- [ ] Claude Code executable lists what was found; picking one saves it.

## Claude settings

- [ ] Change one setting (e.g. Verbose) and save. Diff `settings.json`: only that key changed,
      including `permissions.ask` / `defaultMode` and any keys noir doesn't edit.
- [ ] Save twice in one visit after editing `settings.json` from outside in between: the outside
      edit survives.
- [ ] Errors show the backend's message, e.g. after making `settings.json` invalid JSON.
- [ ] Each section's Save lights up only once that section has changes, and saves only its keys.
- [ ] Edit Permissions and Environment, save Permissions only: the Environment edits are still there.
- [ ] Add an Ask rule and save: it lands in `permissions.ask`; `defaultMode` is untouched.
- [ ] Opening the view and saving nothing adds nothing to `settings.json` (no `verbose: false`).
- [ ] A transcript retention of 0 or 1.5 can't be saved.

## Preferences

- [ ] Agent names shows the built-in names (Jak, Daxter, …). Replace them with your own and Save: the next
      new agent card takes the first name no open card uses. It survives a restart.
- [ ] "Built-in names" goes back to Jak and Daxter; cards already open keep their names.
- [ ] The theme applies at once, also in the floating widget's window, and persists across a
      restart.
- [ ] The startup intro switch takes effect on the next start.
- [ ] Notification switches persist across a restart; turning off "Highlight the card" stops the
      amber card header.
- [ ] Picking a Claude executable saves it; with none picked, opening Preferences doesn't save one.
- [ ] Proxy settings save with their Save button.

## Slash commands

- [ ] With no workspace selected, the view lists your commands from `~/.claude/commands`.
- [ ] Select a workspace (e.g. demo-app): its `.claude/commands` show too, and the scope filter appears.
- [ ] Create a user command and a project command; each lands in its own `commands` folder.
- [ ] Rename a command (or change its namespace): the old file is gone, no duplicate is left.
- [ ] A save that fails (e.g. a name with `/`) shows the error inside the dialog, which stays open.
- [ ] Delete the last command in a namespace: the empty namespace folder goes, `commands` itself stays.
- [ ] A long list scrolls.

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

## Usage & cost

- [ ] Costs show for current models (Opus 5.5, Opus 4.8, …), not $0.00.
- [ ] Last 7 days, Last 30 days and All time each change the numbers; the old numbers stay (dimmed) while
      the next range loads.
- [ ] Sessions counts sessions (a handful), not API responses (thousands).
- [ ] Projects show their folder name (`noir`, `demo-app`), with the full path on hover.
- [ ] The day bars match your local days: work late in the evening lands on that day, not the next.
- [ ] A long page scrolls.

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
