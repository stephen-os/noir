# features/hooks

Claude Code hooks: the editor for a scope's own hooks (user, project or local) and noir's
status hooks (install and uninstall).

- `model.ts`: hook types, the editor's state and its conversions to and from settings,
  validation and command warnings. `templates.ts`: PowerShell templates.
- `hooks.queries.ts` / `statusHooks.queries.ts`: reading and saving hooks.
- `components/`: `HooksEditor` (with `MatcherGroupEditor`, `CommandRow`, `TemplatesDialog`)
  and `StatusHooksSection`.
