import type { AgentRun } from "@/platform/ipc";
import type { ClaudeStreamMessage } from "@/shared/transcript";

/** Models a run can use: Claude Code's aliases for the latest of each family. */
export const MODELS = [
  { value: "sonnet", label: "Sonnet", description: "Fast and capable" },
  { value: "opus", label: "Opus", description: "Most capable" },
  { value: "haiku", label: "Haiku", description: "Fastest" },
] as const;

export function modelName(model: string): string {
  return MODELS.find((m) => m.value === model)?.label ?? model;
}

export const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Stopped",
};

/**
 * A database timestamp as a Date. SQLite's `CURRENT_TIMESTAMP` is UTC without a
 * zone (`2026-12-13 10:00:00`); chrono's are RFC 3339.
 */
export function parseDbTime(value: string): Date {
  const iso = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  return new Date(iso);
}

/** How long a finished run took, from when its process started. */
export function runDuration(run: AgentRun): number | null {
  if (!run.completed_at) return null;
  const start = parseDbTime(run.process_started_at ?? run.created_at).getTime();
  const ms = parseDbTime(run.completed_at).getTime() - start;
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${seconds % 60}s`;
}

/** A run's output (stream-json lines) as transcript messages; lines that aren't JSON are skipped. */
export function parseOutput(jsonl: string): ClaudeStreamMessage[] {
  const messages: ClaudeStreamMessage[] = [];
  for (const line of jsonl.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      if (parsed && typeof parsed === "object" && "type" in parsed) {
        messages.push(parsed as ClaudeStreamMessage);
      }
    } catch {
      // A partial or non-JSON line.
    }
  }
  return messages;
}

/** What the run's final `result` message reports, if it has one. */
export function runSummary(
  messages: ClaudeStreamMessage[],
): { durationMs?: number; costUsd?: number; turns?: number; isError: boolean } | null {
  const result = [...messages].reverse().find((m) => m.type === "result");
  if (!result) return null;
  return {
    durationMs: result.duration_ms,
    costUsd: result.total_cost_usd ?? result.cost_usd,
    turns: result.num_turns,
    isError: result.is_error === true,
  };
}

/** A run as Markdown, to copy. */
export function runAsMarkdown(
  agentName: string,
  task: string,
  model: string,
  messages: ClaudeStreamMessage[],
): string {
  const parts = [
    `# Agent run: ${agentName}`,
    `**Task:** ${task}  \n**Model:** ${modelName(model)}`,
    "---",
  ];
  for (const msg of messages) {
    const content = Array.isArray(msg.message?.content) ? msg.message.content : [];
    if (msg.type === "assistant") {
      for (const c of content) {
        if (c.type === "text") parts.push(c.text);
        if (c.type === "tool_use") {
          parts.push(
            `### Tool: ${c.name}\n\n\`\`\`json\n${JSON.stringify(c.input, null, 2)}\n\`\`\``,
          );
        }
      }
    } else if (msg.type === "user") {
      for (const c of content) {
        if (c.type === "text") parts.push(`## You\n\n${c.text}`);
      }
    } else if (msg.type === "result" && msg.result) {
      parts.push(`## Result\n\n${msg.result}`);
    }
  }
  return parts.join("\n\n");
}
