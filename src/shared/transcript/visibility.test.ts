import { describe, expect, it } from "vitest";
import { indexTranscript } from "./model";
import { visibleMessages } from "./visibility";
import type { ClaudeStreamMessage } from "./types";

const call = (id: string, name: string, input: object): ClaudeStreamMessage => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id, name, input }] },
});
const result = (id: string): ClaudeStreamMessage => ({
  type: "user",
  message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] },
});
const said = (text: string): ClaudeStreamMessage => ({
  type: "user",
  message: { content: [{ type: "text", text }] },
});

describe("visibleMessages", () => {
  it("drops results already shown by their tool's widget, keeps the others", () => {
    const messages = [
      call("t1", "Bash", { command: "ls" }),
      result("t1"),
      call("t2", "SomeNewTool", {}),
      result("t2"),
    ];
    const visible = visibleMessages(messages, indexTranscript(messages));
    expect(visible).toEqual([messages[0], messages[2], messages[3]]);
  });

  it("keeps the result of a call shown without its widget", () => {
    const messages = [call("t1", "Write", { file_path: "empty.txt", content: "" }), result("t1")];
    expect(visibleMessages(messages, indexTranscript(messages))).toEqual(messages);
  });

  it("drops the lines the renderer doesn't draw, which made blank gaps in threads (#26)", () => {
    const drawn: ClaudeStreamMessage[] = [
      said("hi"),
      { type: "assistant", message: { content: [{ type: "text", text: "hello" }] } },
      { type: "system", subtype: "init", session_id: "s" },
      { type: "result", subtype: "success" },
      {
        type: "summary",
        summary: "Fixed the bug",
        leafUuid: "u1",
      } as unknown as ClaudeStreamMessage,
    ];
    // Claude Code's bookkeeping lines, as they appear in a session's JSONL.
    const bookkeeping = [
      { type: "custom-title" },
      { type: "attachment" },
      { type: "api-request" },
      { type: "file-history-snapshot" },
      { type: "system", subtype: "turn_duration" },
    ] as unknown as ClaudeStreamMessage[];
    const messages = [...bookkeeping, ...drawn];
    expect(visibleMessages(messages, indexTranscript(messages))).toEqual(drawn);
  });

  it("drops meta and empty user turns, keeps text", () => {
    const meta: ClaudeStreamMessage = { ...said("hidden"), isMeta: true };
    const empty: ClaudeStreamMessage = { type: "user", message: { content: [] } };
    const messages = [meta, empty, said("hello")];
    expect(visibleMessages(messages, indexTranscript(messages))).toEqual([said("hello")]);
  });
});
