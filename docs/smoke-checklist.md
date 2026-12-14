# Smoke checklist

Manual checks for the running app, done in the dev VM (`docs/dev-vm.md`). Sections follow the nav
(Work, Monitor, Claude Code, Preferences). After a change, run the sections it touched plus **Shell**.
Checks that passed and whose code hasn't changed since are removed, so everything listed still needs
a run. Passed in full on 2026-12-14: Threads and the left panel, Dashboard and floating widget, Usage &
cost (before the usage ledger), Hooks, Files. The code review fixes later that day (BACKLOG #17–#19) changed
some of those again; their checks are back below.

**Setup:** seed a throwaway `~/.claude` with `scripts/seed-claude-fixture.ps1` (or revert to a
snapshot), then `npm run build` and `npm run tauri dev`. Keep a copy of `~/.claude/settings.json`
before you start, so you can diff it afterwards.

## Shell

- [ ] A crash in one view leaves the agents running:
  1. Add `throw new Error("crash test");` as the first line inside `UsageView()` in
     `src/views/usage/UsageView.tsx`, then run `npm run build` and restart noir.
  2. Open Usage: it shows "Something went wrong" with the error, while the Code cards keep running.
  3. Remove the line and rebuild.
- [ ] Only one noir runs: with noir in the tray, start it again (Start menu, or
      `src-tauri\target\debug\noir.exe`). The running one comes forward; there's no second tray icon and
      no card restarts.
- [ ] A web link clicked anywhere in noir (a Threads transcript, a Bash output in it, an agent's markdown
      preview) opens in your browser, and noir stays as it was.

## Code

- [ ] A card's title bar shows the text cursor only over its name; everywhere else on it (except the
      buttons) shows the move cursor.
- [ ] Ctrl+Shift+V in a card pastes the clipboard once (it used to paste twice). Paste several lines into
      claude this way: they arrive as one paste, not submitted line by line.
- [ ] Hidden terminals keep their size: in a card run `mode con` and note the columns. Fullscreen another
      card, switch to Dashboard and back, then leave fullscreen. `mode con` again: same columns, and the
      card's earlier output isn't squashed into a narrow strip.
- [ ] Type `exit` in a card's shell: the card shows "[process exited]".
- [ ] Drag a split to about 70/30, then close a card in a different part of the layout: the 70/30 stays.
- [ ] Double-click a session in the left panel that a card is already running: that card comes forward,
      and no second card opens.
- [ ] Terminal ↔ agent (needs noir's status hooks installed):
  1. Open a Terminal card and run `claude`: as claude starts, the card becomes an agent card and gets an
     agent name.
  2. In claude, run `/clear`: it stays an agent card.
  3. Quit claude (`/exit`): it's a plain terminal again, and any highlight clears.
  4. Restart noir: that card opens as a plain shell, not into the old session.
- [ ] Close a card while it needs you (amber): the tray badge drops it straight away.
- [ ] Snip a full-screen area twice in a row: the second snip is inserted too (same-size snips used to time
      out).
- [ ] Hooks survive non-English text: with noir's hooks installed, send claude a prompt containing "–", "é"
      or an emoji. The highlights keep working for that card and the others afterwards.
- [ ] Needs you, permission. Setup: in Hooks, install noir's status hooks, then open an agent card in
      demo-app. Tell it "Run this exact shell command: echo noir-needs-you". Claude may use its
      PowerShell or its Bash tool; demo-app's settings ask first for both (it only covered Bash before,
      and Claude picked PowerShell). When it asks, the card gets a pulsing amber outline ("needs you"),
      with a desktop notification and the tray badge (an amber dot with the number waiting, 1–9 or 9+).
      Approve it: the amber and the badge clear within seconds (green while it works, blue once it
      finishes).

## Threads and the left panel

- [ ] A session shows the same title in the left panel, the Threads header and the Dashboard: its name, else
      its first real prompt (not a slash command or caveat line), else its id.
- [ ] Open a thread, then "Delete history…" on its project: Threads closes the thread.
- [ ] Rename and delete still work from both the left panel and the Threads header, and each asks first.

## Usage & cost

- [ ] The top of the page says it's local usage only (Claude Code on this computer, since a date), and
      that deleted conversations still count.
- [ ] `~/.noir/usage.jsonl` exists after noir starts, one line per API response.
- [ ] Deleted history still counts: give a card in demo-app a short task, then restart noir and note
      All time's cost and sessions. Delete that thread from the left panel, restart noir again (Usage
      keeps its numbers for a minute), open All time: the cost and sessions haven't dropped.

## Claude settings

- [ ] Advanced shows `settings.json` with syntax colours that follow the theme.
- [ ] Opening the view and saving nothing adds nothing to `settings.json` (no `verbose: false`).
- [ ] A transcript retention of 0 or 1.5 can't be saved.
- [ ] Permissions, end to end:
  1. In Permissions add an **Ask** rule `PowerShell(echo noir-settings-test:*)` and another
     `Bash(echo noir-settings-test:*)`, and a **Deny** rule `WebFetch(domain:example.com)`. Save
     Permissions.
  2. `settings.json` now has them under `permissions.ask` and `permissions.deny`; `defaultMode` is
     still `auto`.
  3. Open a new agent card. Tell it "Run this exact shell command: echo noir-settings-test": it asks
     first (the card turns amber). Then tell it "Fetch https://example.com and tell me its title": it
     says it isn't allowed to.
  4. Remove the three rules and save: they're gone from `settings.json`.
- [ ] Sections save separately: in Environment add `NOIR_TEST` = `hello`, and in Permissions add any
      rule. Save Permissions only: the Environment row is still there and its Save is still lit. Save
      Environment, open a new card and tell it "Run this exact shell command: echo $env:NOIR_TEST": it
      prints `hello`. Remove both afterwards.
- [ ] An outside edit survives: with Claude settings open, run `notepad $HOME\.claude\settings.json`, add
      `"cleanupPeriodDays": 45,` after the first `{`, and save. Back in noir (stay in the view), turn
      Verbose on or off and Save: `cleanupPeriodDays` is still 45 in the file. Remove it afterwards.
- [ ] Errors show the backend's message: in Notepad delete the last `}` of `settings.json` and save, then
      reopen Claude settings: within about a second (not seven) it says the file couldn't be read, with the
      parse error. Put the `}` back.

## MCP servers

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
- [ ] A description with a colon (`Usage: /review <pr>`) saves, and reopening the command shows it intact.

## Saved agents

- [ ] New agent: name, icon, model, default task and system prompt save; the agent appears in the library.
- [ ] Edit an agent and cancel with changes: it asks first. Edit an imported agent that has hooks: they survive.
- [ ] Export an agent to a file, delete it (asks first), import the file: it's back.
- [ ] Run: the folder defaults to the selected workspace; Choose… picks another. Run stays disabled
      until there's a folder and a task.
- [ ] A run streams its output as it works, with the elapsed time ticking; it ends as Completed.
- [ ] Stop a run: it ends as Stopped (not Completed), in the run view and under Recent runs, and no claude
      is left running (`Get-Process node, claude` in PowerShell shows none from the run).
- [ ] A live run keeps scrolling to its newest message while you stay at the bottom.
- [ ] An agent whose system prompt and task both have several lines runs. If you have an npm install of
      Claude Code (`claude.cmd`), pick it under Preferences › Claude Code executable and run it again.
- [ ] Quit noir from the tray while a run is going, then start noir: the run shows Failed, not Running.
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
- [ ] Proxy settings save with their Save button. Set an HTTP proxy, save, and in a new card run
      `echo $env:HTTP_PROXY`: it's set. Clear the field, save, and in another new card it's empty (no
      restart).
- [ ] With the tray badge showing a count, turn the tray badge off: the badge clears at once.

### Saved-agents database

- [ ] Tables list with row counts; search filters a table once you stop typing.
- [ ] Edit a row, add a row, delete a row (asks first); a failed save shows its error in the dialog.
- [ ] SQL runs a SELECT (shows rows) and an UPDATE (says how many rows changed).
- [ ] Reset asks first, then the tables are back, empty.
- [ ] A table with an awkward name works: in SQL run `CREATE TABLE "my table" ("order" TEXT)`. The table
      list still shows every table, and "my table" opens and takes a new row. Drop it with
      `DROP TABLE "my table"`.

## Hooks, Claude settings and Files

- [ ] The Hooks and Claude settings editors load and save as before.
- [ ] Files: the tree starts at `~/.claude`. Edit and save a file: the change is there, and no `.noir-tmp`
      file is left beside it.
