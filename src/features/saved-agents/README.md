# features/saved-agents

Saved agents: reusable system prompts that run a task in a folder with `claude -p`, and
their runs (`%APPDATA%\com.noir.app\agents.db`).

- `model.ts`: model names, run timing and status, parsing a run's stream-json output.
- `icons.ts`: the icons an agent can have.
- `savedAgents.queries.ts`: agents and runs, create / update / delete / import / export.
- `savedAgents.store.ts`: which screen the view shows (library, editor, run, past run).
- `run/`: `useAgentRun` (starts a run with a Channel for its output), `RunView`,
  `RunViewer` (a past or still running run, read from its transcript).
- `components/`: the library, editor, icon picker and runs list.
