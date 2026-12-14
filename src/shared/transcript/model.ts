import type { ClaudeStreamMessage } from "./types";

/** A transcript's tool calls and their results, each by the tool-call id. */
export interface TranscriptIndex {
  calls: Map<string, any>;
  results: Map<string, any>;
}

/** Indexes a transcript once, so each message can find its tool call or result. */
export function indexTranscript(messages: ClaudeStreamMessage[]): TranscriptIndex {
  const index: TranscriptIndex = { calls: new Map(), results: new Map() };
  for (const msg of messages) addToIndex(index, msg);
  return index;
}

/** Adds one message's tool calls and results to an index, for output that arrives a line at a time. */
export function addToIndex(index: TranscriptIndex, msg: ClaudeStreamMessage): void {
  if (!Array.isArray(msg.message?.content)) return;
  for (const content of msg.message.content) {
    if (msg.type === "assistant" && content.type === "tool_use" && content.id) {
      index.calls.set(content.id, content);
    } else if (msg.type === "user" && content.type === "tool_result" && content.tool_use_id) {
      index.results.set(content.tool_use_id, content);
    }
  }
}

/**
 * A tool result's text. Its content is a string, an object with `text`, or a
 * list of strings and text blocks; anything else is shown as JSON.
 */
export function toolResultText(result: { content?: unknown } | null | undefined): string {
  const content = result?.content;
  if (typeof content === "string") return content;
  if (!content || typeof content !== "object") return "";
  const { text } = content as { text?: string };
  if (text) return text;
  if (Array.isArray(content)) {
    return content.map((c) => (typeof c === "string" ? c : c.text || JSON.stringify(c))).join("\n");
  }
  return JSON.stringify(content, null, 2);
}

/** Tools whose widget shows their result too, so the separate result isn't shown. */
const TOOLS_WITH_WIDGETS = [
  "task",
  "edit",
  "multiedit",
  "todowrite",
  "todoread",
  "ls",
  "read",
  "glob",
  "bash",
  "write",
  "grep",
  "websearch",
  "webfetch",
];

/** Whether a tool call's widget already shows its result (every MCP tool's does). */
export function widgetShowsResult(toolCall: { name?: string } | undefined): boolean {
  const name = toolCall?.name?.toLowerCase();
  return !!name && (TOOLS_WITH_WIDGETS.includes(name) || name.startsWith("mcp__"));
}

/**
 * The messages worth a row: no meta messages, no empty user turns, and no user
 * turn made only of tool results whose tools' widgets already show them.
 */
export function visibleMessages(
  messages: ClaudeStreamMessage[],
  index: TranscriptIndex,
): ClaudeStreamMessage[] {
  return messages.filter((m) => isVisible(m, index));
}

/** Whether one message gets a row (see `visibleMessages`). Its tool calls must already be indexed. */
export function isVisible(m: ClaudeStreamMessage, index: TranscriptIndex): boolean {
  if (m.isMeta && !m.leafUuid && !m.summary) return false;
  if (m.type !== "user" || !m.message) return true;
  if (m.isMeta) return false;
  const content = m.message.content;
  if (!Array.isArray(content)) return !!content;
  return content.some(
    (c) =>
      c.type === "text" ||
      (c.type === "tool_result" && !widgetShowsResult(index.calls.get(c.tool_use_id))),
  );
}
