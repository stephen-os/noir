import { messageKind, type TranscriptIndex } from "./model";
import { widgetShowsResult } from "./toolWidgets";
import type { ClaudeStreamMessage } from "./types";

/**
 * The messages worth a row: only lines the renderer draws (not Claude Code's
 * bookkeeping), no meta messages, no empty user turns, and no user turn made
 * only of tool results whose tools' widgets already show them.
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
  const kind = messageKind(m);
  if (kind === null) return false;
  if (kind !== "user" || !m.message) return true;
  if (m.isMeta) return false;
  const content = m.message.content;
  if (!Array.isArray(content)) return !!content;
  return content.some(
    (c) =>
      c.type === "text" ||
      (c.type === "tool_result" && !widgetShowsResult(index.calls.get(c.tool_use_id))),
  );
}
