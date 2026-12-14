import type { SlashCommand } from "@/platform/ipc";

export type Scope = "project" | "user";
export type ScopeFilter = Scope | "all";

/** What the editor dialog edits. */
export interface CommandForm {
  name: string;
  namespace: string;
  content: string;
  description: string;
  allowedTools: string[];
  scope: Scope;
}

/** Tools a command can be allowed, offered as toggles in the editor. */
export const TOOLS = [
  "Task",
  "Bash",
  "Glob",
  "Grep",
  "Read",
  "Edit",
  "MultiEdit",
  "Write",
  "WebFetch",
  "WebSearch",
];

/** The toggles to show: the usual tools, plus any others the command already allows. */
export function toolChoices(selected: string[]): string[] {
  return [...TOOLS, ...selected.filter((t) => !TOOLS.includes(t))];
}

/** Starting points offered when creating a command. */
export const EXAMPLES = [
  {
    name: "review",
    description: "Review code for best practices",
    content:
      "Review the following code for best practices, potential issues, and improvements:\n\n@$ARGUMENTS",
    allowedTools: ["Read", "Grep"],
  },
  {
    name: "explain",
    description: "Explain how something works",
    content:
      "Explain how $ARGUMENTS works in detail, including its purpose, implementation, and usage examples.",
    allowedTools: ["Read", "Grep", "WebSearch"],
  },
  {
    name: "fix-issue",
    description: "Fix a specific issue",
    content: "Fix issue #$ARGUMENTS following our coding standards and best practices.",
    allowedTools: ["Read", "Edit", "MultiEdit", "Write"],
  },
  {
    name: "test",
    description: "Write tests for code",
    content:
      "Write comprehensive tests for:\n\n@$ARGUMENTS\n\nInclude unit tests, edge cases, and integration tests where appropriate.",
    allowedTools: ["Read", "Write", "Edit"],
  },
];

export function emptyForm(scope: Scope): CommandForm {
  return { name: "", namespace: "", content: "", description: "", allowedTools: [], scope };
}

export function formFor(command: SlashCommand): CommandForm {
  return {
    name: command.name,
    namespace: command.namespace ?? "",
    content: command.content,
    description: command.description ?? "",
    allowedTools: command.allowed_tools,
    scope: command.scope === "project" ? "project" : "user",
  };
}

/** How the command is typed in Claude Code, e.g. `/git:review [arguments]`. */
export function commandPreview(form: CommandForm): string {
  const ns = form.namespace ? `${form.namespace}:` : "";
  const args = form.content.includes("$ARGUMENTS") ? " [arguments]" : "";
  return `/${ns}${form.name}${args}`;
}

/** Your commands (not Claude Code's built-ins) in `scope` that match `query`. */
export function visibleCommands(
  commands: SlashCommand[],
  scope: ScopeFilter,
  query: string,
): SlashCommand[] {
  const q = query.trim().toLowerCase();
  return commands.filter(
    (c) =>
      c.scope !== "default" &&
      (scope === "all" || c.scope === scope) &&
      (!q ||
        [c.name, c.full_command, c.description, c.namespace].some((s) =>
          s?.toLowerCase().includes(q),
        )),
  );
}

/** Commands grouped by namespace and scope, in the order they first appear. */
export function groupCommands(commands: SlashCommand[]): [string, SlashCommand[]][] {
  const groups = new Map<string, SlashCommand[]>();
  for (const c of commands) {
    const label = c.namespace
      ? `${c.namespace} (${c.scope})`
      : c.scope === "project"
        ? "Project commands"
        : "User commands";
    groups.set(label, [...(groups.get(label) ?? []), c]);
  }
  return [...groups];
}
