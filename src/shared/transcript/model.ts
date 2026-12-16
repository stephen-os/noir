import type { ClaudeStreamMessage, ToolResultBlock, ToolUse } from "./types";

/** A transcript's tool calls and their results, each by the tool-call id. */
export interface TranscriptIndex {
  calls: Map<string, any>;
  results: Map<string, any>;
}

/** The kinds of line `StreamMessage` draws. */
export type MessageKind = "summary" | "init" | "assistant" | "user" | "result";

/**
 * What a transcript line is drawn as, or null when it isn't drawn: a session's
 * JSONL also holds Claude Code's bookkeeping (titles, attachments, API request
 * records, hook and turn summaries…), which gets no row.
 */
export function messageKind(m: ClaudeStreamMessage): MessageKind | null {
  if (m.leafUuid && m.summary && (m as any).type === "summary") return "summary";
  if (m.type === "system" && m.subtype === "init") return "init";
  if (m.type === "assistant" && m.message) return "assistant";
  if (m.type === "user") return "user";
  if (m.type === "result") return "result";
  return null;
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

/**
 * A prompt's text without the tags Claude Code wraps around pasted text
 * (`<pasted_content id="…">…</pasted_content id="…">`), keeping what was pasted.
 */
export function withoutPasteTags(text: string): string {
  return text.replace(/<\/?pasted_content\b[^>]*>/g, "");
}

/** What a user turn given as one string is: a slash command, a command's output, or plain text. */
export type StringTurnView =
  | { kind: "command"; name: string; message: string; args: string }
  | { kind: "stdout"; output: string }
  | { kind: "text"; text: string };

export function classifyStringTurn(text: string): StringTurnView {
  const command = text.match(
    /<command-name>(.+?)<\/command-name>[\s\S]*?<command-message>(.+?)<\/command-message>[\s\S]*?<command-args>(.*?)<\/command-args>/,
  );
  if (command) {
    const [, name, message, args] = command;
    return { kind: "command", name: name.trim(), message: message.trim(), args: args.trim() };
  }
  const stdout = text.match(/<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/);
  if (stdout) return { kind: "stdout", output: stdout[1] };
  return { kind: "text", text: withoutPasteTags(text) };
}

/** How a tool result shown on its own is drawn. */
export type ToolResultView =
  | { kind: "reminder"; before: string; reminder: string; after: string }
  | { kind: "edit" | "multiedit" | "ls"; text: string }
  | { kind: "read"; text: string; filePath?: string }
  | { kind: "empty" }
  | { kind: "text"; text: string; isError: boolean };

/**
 * Tells what a tool result's text is: a system reminder (with the text around
 * it), an Edit or MultiEdit report, an LS listing, numbered file lines, nothing,
 * or plain text. `call` is the tool call it answers, when the index has it.
 */
export function classifyToolResult(
  result: ToolResultBlock,
  call: ToolUse | undefined,
): ToolResultView {
  const text = toolResultText(result);
  const toolName = call?.name?.toLowerCase();

  const reminder = text.match(/<system-reminder>(.*?)<\/system-reminder>/s);
  if (reminder) {
    const start = reminder.index || 0;
    return {
      kind: "reminder",
      before: text.substring(0, start).trim(),
      reminder: reminder[1].trim(),
      after: text.substring(start + reminder[0].length).trim(),
    };
  }

  if (text.includes("has been updated. Here's the result of running `cat -n`")) {
    return { kind: "edit", text };
  }

  if (
    text.includes("has been updated with multiple edits") ||
    text.includes("MultiEdit completed successfully") ||
    text.includes("Applied multiple edits to")
  ) {
    return { kind: "multiedit", text };
  }

  if (result.tool_use_id && toolName === "ls") {
    const isTree = text
      .split("\n")
      .some((line) => /^\s*-\s+/.test(line) || line.trim().startsWith("NOTE: do any of the files"));
    if (isTree) return { kind: "ls", text };
  }

  // Read output: lines numbered "  12→code"
  if (result.tool_use_id && /^\s*\d+→/.test(text)) {
    return {
      kind: "read",
      text,
      filePath: toolName === "read" ? call?.input?.file_path : undefined,
    };
  }

  if (text.trim() === "") return { kind: "empty" };
  return { kind: "text", text, isError: !!result.is_error };
}
