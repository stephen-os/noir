import type { HookCommand, HookEvent } from "./model";

/** A ready-made hook to start from. */
export interface HookTemplate {
  id: string;
  name: string;
  description: string;
  event: HookEvent;
  matcher?: string;
  commands: HookCommand[];
}

/** A PowerShell command (`shell: "powershell"`, so Git Bash never expands its `$`). */
const ps = (command: string): HookCommand => ({ type: "command", command, shell: "powershell" });

/** Reads the event's JSON, which Claude Code writes to the hook's stdin. */
const EVENT = "[Console]::In.ReadToEnd() | ConvertFrom-Json";

/** Windows templates, in PowerShell. */
export const HOOK_TEMPLATES: HookTemplate[] = [
  {
    id: "log-bash-commands",
    name: "Log shell commands",
    description: "Appends every command Claude runs to ~/.claude/bash-command-log.txt.",
    event: "PreToolUse",
    matcher: "Bash",
    commands: [
      ps(
        String.raw`$e = ${EVENT}; Add-Content -Path "$HOME\.claude\bash-command-log.txt" -Value $e.tool_input.command`,
      ),
    ],
  },
  {
    id: "format-on-save",
    name: "Format with Prettier",
    description:
      "Runs Prettier on a TypeScript, JavaScript, JSON, CSS or Markdown file Claude edits.",
    event: "PostToolUse",
    matcher: "Write|Edit|MultiEdit",
    commands: [
      ps(
        String.raw`$f = (${EVENT}).tool_input.file_path; if ($f -match '\.(ts|tsx|js|jsx|json|css|md)$') { npx prettier --write $f }`,
      ),
    ],
  },
  {
    id: "protect-main",
    name: "Protect the main branch",
    description: "Blocks git commit on main or master, and tells Claude to use a branch.",
    event: "PreToolUse",
    matcher: "Bash",
    commands: [
      ps(
        String.raw`$c = (${EVENT}).tool_input.command; if ($c -match 'git commit' -and (git branch --show-current) -match '^(main|master)$') { [Console]::Error.WriteLine('Commit on a feature branch, not main.'); exit 2 }`,
      ),
    ],
  },
  {
    id: "beep-on-notification",
    name: "Beep when Claude needs you",
    description: "Plays a short beep whenever Claude Code notifies you.",
    event: "Notification",
    commands: [ps("[Console]::Beep(880, 300)")],
  },
];
