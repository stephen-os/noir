# Smoke checklist

Manual checks for the running app, done in the dev VM (`docs/dev-vm.md`) after each migration step
(`docs/architecture.md` §8 and §14). Run only the sections for the views a change touched, plus
**Shell**.

**Setup:** seed a throwaway `~/.claude` with `scripts/seed-claude-fixture.ps1` (or revert to a
snapshot), then `npm run build` and `npm run tauri dev`. Keep a copy of `~/.claude/settings.json`
before you start, so you can diff it afterwards.

## Shell

- [ ] The app starts and every nav item opens its view.
- [ ] Minimize hides to the tray; tray left-click restores the window.
- [ ] The floating widget toggles from the titlebar.
- [ ] A crash in one view leaves the agents running. To force one, temporarily throw in that view's
      render function: the view shows an error card and the Code cards keep running.

## Workspaces

- [ ] Projects from `~/.claude/projects` are listed.
- [ ] Rename a project's folder on disk: it shows as "folder missing" with Open disabled. Rename it
      back and it recovers.
- [ ] Pin and unpin a project; the pinned-only filter works.
- [ ] Add a folder with the picker, then remove it. It disappears, including from the pins.
- [ ] Delete history asks for confirmation first.
- [ ] Pin a picked folder, then remove it from the Workspaces view (not the panel): the pin goes too.
- [ ] Expand a project in the panel, start a new session there: the list picks it up within seconds.
- [ ] Deleting the session open in Threads clears Threads.

## Code

- [ ] "+ Agent" opens a card in the selected workspace, running `claude`.
- [ ] Rename a card (double-click its title).
- [ ] Drag a card onto another card's edge to split; resize with the dividers.
- [ ] Fullscreen, then restore.
- [ ] The screenshot button inserts a PNG path into the card.
- [ ] Close a card.
- [ ] Restart noir: cards come back and resume their sessions (`claude --resume`).
- [ ] With status hooks installed, a card waiting for permission glows amber ("needs you").

## Threads

- [ ] Open a thread from the left panel.
- [ ] Switch quickly between two threads: the right one ends up showing.
- [ ] "Resume" opens a card running `claude --resume <id>`.
- [ ] Tool calls show as widgets (Bash, Read, Edit diffs, todos), in every theme.
- [ ] A long session (hundreds of messages) opens quickly and scrolls smoothly.
- [ ] With nothing selected, Threads says to pick a conversation.

## Files

- [ ] Open, edit and save a file under `~/.claude`.
- [ ] Switch files while one is still loading: nothing is saved across files.
- [ ] A non-UTF-8 file shows "Couldn't open this file" and can't be saved.

## Dashboard and floating widget

- [ ] Statuses update live while a card runs.
- [ ] Clicking a row jumps to its card; a session no card is running says so instead.
- [ ] Rows show the project's real folder name (e.g. `demo-app`, hover for the full path).
- [ ] With the status hooks off, the Dashboard says so and its link opens Hooks.
- [ ] The floating widget follows the theme and shows the same counts as the Dashboard.

## Hooks

- [ ] Install, then uninstall noir's status hooks.
  - [ ] `settings.json` gains and then loses only noir's entries.
  - [ ] A user hook in the same event survives both.
- [ ] Add a Stop command to your hooks and save. The existing `UserPromptSubmit` and noir's Stop
      entry are still there, and the new command is written as
      `{"hooks": [{"type": "command", ...}]}`.

## Claude settings

- [ ] Change one setting (e.g. Verbose) and save. Diff `settings.json`: only that key changed,
      including `permissions.ask` / `defaultMode` and any keys noir doesn't edit.
- [ ] Save twice in one visit after editing `settings.json` from outside in between: the outside
      edit survives.
- [ ] Errors show the backend's message, e.g. after making `settings.json` invalid JSON.

## Preferences

- [ ] The theme applies at once, also in the floating widget's window, and persists across a
      restart.
- [ ] The startup intro switch takes effect on the next start.
- [ ] Notification switches persist across a restart; turning off "Highlight the card" stops the
      amber card header.
- [ ] Picking a Claude executable saves it; with none picked, opening Preferences doesn't save one.
- [ ] Proxy settings save with their Save button.

## Commands, MCP, Usage, Saved agents

- [ ] Each lists its items.
- [ ] Create, edit and delete work where the view offers them.
- [ ] Errors show the backend's message.
