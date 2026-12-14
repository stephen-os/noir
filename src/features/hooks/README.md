# features/hooks

Claude Code hooks: the editor for a scope's own hooks (user, project or local) and noir's
status hooks (install and uninstall).

- `model.ts`: hook types, the editor's state and its conversions to and from settings,
  validation and command warnings. `templates.ts`: PowerShell templates.
- `hooks.queries.ts` / `statusHooks.queries.ts`: reading and saving hooks.
- `components/`: `HooksEditor` (with `MatcherGroupEditor`, `CommandRow`, `TemplatesDialog`)
  and `StatusHooksSection`.

## unwired/

`ProjectSettings`: opcode's per-project page (project and local hooks, project slash
commands, a `.gitignore` check). Parked, not wired into any view (architecture P1):
per-project hooks and commands are a real gap, to wire when navigation gives them a home.
Its `.gitignore` check needs a project-scoped file command first (`files_read` only reads
inside `~/.claude`). ESLint treats `unwired/` like legacy code (warnings only).
