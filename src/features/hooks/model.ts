/** Claude Code hooks as the hooks editor edits them, and the conversions to and from settings. */

export type HookScope = "user" | "project" | "local";

export interface HookCommand {
  type: "command";
  command: string;
  /** Seconds; Claude Code's default is 60. */
  timeout?: number;
  /** The shell that runs `command`; on Windows the default is Git Bash. */
  shell?: "bash" | "powershell";
}

export interface HookMatcher {
  /** Tool name pattern (regex); empty matches every tool. */
  matcher?: string;
  hooks: HookCommand[];
}

/** Events whose hooks are grouped by a tool-name matcher. */
export const TOOL_EVENTS = ["PreToolUse", "PostToolUse"] as const;
/** Events whose hooks are a plain list. */
export const OTHER_EVENTS = ["Notification", "Stop", "SubagentStop"] as const;
export type ToolEvent = (typeof TOOL_EVENTS)[number];
export type OtherEvent = (typeof OTHER_EVENTS)[number];
export type HookEvent = ToolEvent | OtherEvent;
export const EVENTS: HookEvent[] = [...TOOL_EVENTS, ...OTHER_EVENTS];

export const isToolEvent = (event: HookEvent): event is ToolEvent =>
  (TOOL_EVENTS as readonly string[]).includes(event);

export const EVENT_INFO: Record<HookEvent, { label: string; description: string }> = {
  PreToolUse: {
    label: "Pre tool use",
    description: "Runs before a tool call; it can block the call and tell Claude why.",
  },
  PostToolUse: { label: "Post tool use", description: "Runs after a tool call succeeds." },
  Notification: { label: "Notification", description: "Runs when Claude Code notifies you." },
  Stop: { label: "Stop", description: "Runs when Claude finishes responding." },
  SubagentStop: { label: "Subagent stop", description: "Runs when a subagent finishes." },
};

/** Tool-name patterns offered for a matcher. */
export const COMMON_TOOL_MATCHERS = [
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
  "Notebook.*",
  "Edit|Write",
  "mcp__.*",
];

export interface EditableHookCommand extends HookCommand {
  id: string;
  /** For non-tool events: the matcher of the group this command came from. */
  matcher?: string;
}

export interface EditableGroup {
  id: string;
  matcher: string;
  hooks: EditableHookCommand[];
}

/** Every event the editor manages, with ids for React keys. */
export type EditorState = Record<ToolEvent, EditableGroup[]> &
  Record<OtherEvent, EditableHookCommand[]>;

export const newId = () => crypto.randomUUID();

/** noir's own status hook: managed from Hooks › noir's hooks, and kept by the backend on save. */
export const isNoirHook = (hook: Partial<HookCommand>) =>
  String(hook?.command ?? "").includes("noir-hook");

const asGroups = (value: unknown): Partial<HookMatcher & HookCommand>[] =>
  Array.isArray(value) ? value : [];

/**
 * Flattens a non-tool event's matcher groups into the editor's command list,
 * keeping each group's matcher and leaving out noir's own hook. Legacy flat
 * command entries are accepted too.
 */
export function toEditableCommands(groups: unknown): EditableHookCommand[] {
  return asGroups(groups).flatMap((group) =>
    Array.isArray(group?.hooks)
      ? group.hooks
          .filter((hook) => !isNoirHook(hook))
          .map((hook) => ({
            ...hook,
            ...(group.matcher ? { matcher: group.matcher } : {}),
            id: newId(),
          }))
      : [{ ...(group as HookCommand), id: newId() }],
  );
}

/** Writes each command back as its own matcher group, the shape Claude Code expects. */
export function toHookGroups(commands: EditableHookCommand[]): HookMatcher[] {
  return commands.map(({ id: _id, matcher, ...hook }) => ({
    ...(matcher ? { matcher } : {}),
    hooks: [hook],
  }));
}

/** A scope's `hooks` setting as the editor's state. */
export function toEditor(config: unknown): EditorState {
  const hooks = (config && typeof config === "object" ? config : {}) as Record<string, unknown>;
  const state = {} as EditorState;
  for (const event of TOOL_EVENTS) {
    state[event] = asGroups(hooks[event]).map((group) => ({
      id: newId(),
      matcher: group.matcher ?? "",
      hooks: (group.hooks ?? [])
        .filter((hook) => !isNoirHook(hook))
        .map((hook) => ({ ...hook, id: newId() })),
    }));
  }
  for (const event of OTHER_EVENTS) state[event] = toEditableCommands(hooks[event]);
  return state;
}

/** The editor's state as the `hooks` to save. Every event is sent, even empty, so deletions save. */
export function fromEditor(state: EditorState): Record<HookEvent, HookMatcher[]> {
  const hooks = {} as Record<HookEvent, HookMatcher[]>;
  for (const event of TOOL_EVENTS) {
    hooks[event] = state[event].map((group) => ({
      matcher: group.matcher,
      hooks: group.hooks.map(({ id: _id, matcher: _m, ...hook }) => hook),
    }));
  }
  for (const event of OTHER_EVENTS) hooks[event] = toHookGroups(state[event]);
  return hooks;
}

/** What would stop the hooks from working: an invalid matcher pattern, or an empty command. */
export function validate(state: EditorState): string[] {
  const errors: string[] = [];
  for (const event of TOOL_EVENTS) {
    for (const group of state[event]) {
      try {
        new RegExp(group.matcher);
      } catch {
        errors.push(`${EVENT_INFO[event].label}: “${group.matcher}” isn't a valid pattern.`);
      }
      if (group.hooks.some((h) => !h.command.trim())) {
        errors.push(`${EVENT_INFO[event].label}: a command is empty.`);
      }
    }
  }
  for (const event of OTHER_EVENTS) {
    if (state[event].some((h) => !h.command.trim())) {
      errors.push(`${EVENT_INFO[event].label}: a command is empty.`);
    }
  }
  return errors;
}

const DANGEROUS = [
  { pattern: /rm\s+-rf\s+\/(?:\s|$)/, message: "Deletes the root folder" },
  { pattern: /rm\s+-rf\s+~/, message: "Deletes your home folder" },
  { pattern: /Remove-Item\b.*-Recurse/i, message: "Deletes folders recursively" },
  {
    pattern: /\b(?:curl|wget|iwr|Invoke-WebRequest)\b.*\|\s*(?:bash|sh|iex|Invoke-Expression)\b/i,
    message: "Downloads and runs remote code",
  },
  { pattern: /\bsudo\s+/, message: "Asks for elevated privileges" },
  { pattern: /\bformat\s+[a-z]:/i, message: "Formats a drive" },
  { pattern: /mkfs\.|dd\s+.*of=\/dev\//, message: "Writes to a disk directly" },
];

/** Warnings about what a command could do. */
export function commandWarnings(command: string): string[] {
  return DANGEROUS.filter(({ pattern }) => pattern.test(command)).map(({ message }) => message);
}
