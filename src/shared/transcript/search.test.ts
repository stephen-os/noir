import { describe, expect, it } from "vitest";
import { indexTranscript } from "./model";
import { MAX_HITS, searchTranscript } from "./search";
import type { ClaudeStreamMessage } from "./types";

const user = (content: unknown): ClaudeStreamMessage => ({
  type: "user",
  message: { content: content as any[] },
});
const assistant = (...content: any[]): ClaudeStreamMessage => ({
  type: "assistant",
  message: { content },
});
const toolResult = (id: string, content: string) =>
  user([{ type: "tool_result", tool_use_id: id, content }]);

const search = (rows: ClaudeStreamMessage[], term: string) =>
  searchTranscript(rows, indexTranscript(rows), term);

describe("searchTranscript", () => {
  it("finds every match in prompts, replies and thinking, ignoring case, labelled by what it's in", () => {
    const rows = [
      user("Fix the Login bug"),
      assistant(
        { type: "thinking", thinking: "the login form" },
        { type: "text", text: "Login fixed. login works." },
      ),
    ];
    expect(search(rows, "login").map(({ row, nth, label }) => [row, nth, label])).toEqual([
      [0, 0, "You"],
      [1, 0, "Thinking"],
      [1, 1, "Claude"],
      [1, 2, "Claude"],
    ]);
  });

  it("searches a tool call's input, and its result when the widget draws it", () => {
    const rows = [
      assistant({ type: "tool_use", id: "b", name: "Bash", input: { command: "npm test" } }),
      toolResult("b", "3 tests passed"),
    ];
    // The Bash widget draws the result in the call's row, so the result's own row isn't searched.
    expect(search(rows, "test").map(({ row, label }) => [row, label])).toEqual([
      [0, "Bash"],
      [0, "Bash output"],
    ]);
  });

  it("skips a result the widget hides", () => {
    const rows = [
      assistant({ type: "tool_use", id: "e", name: "Edit", input: { file_path: "a.ts" } }),
      toolResult("e", "a.ts has been updated"),
    ];
    expect(search(rows, "updated")).toEqual([]);
  });

  it("searches a failed result, which shows under a widget that hides the others (#20)", () => {
    const rows = [
      assistant({ type: "tool_use", id: "e", name: "Edit", input: { file_path: "a.ts" } }),
      user([
        {
          type: "tool_result",
          tool_use_id: "e",
          is_error: true,
          content: "String to replace not found",
        },
      ]),
    ];
    expect(search(rows, "not found").map(({ row, label }) => [row, label])).toEqual([
      [0, "Edit output"],
    ]);
  });

  it("finds a result shown in its own row when the tool has no widget", () => {
    const rows = [
      assistant({ type: "tool_use", id: "p", name: "PowerShell", input: { command: "ls" } }),
      toolResult("p", "Directory: C:\\dev"),
    ];
    expect(search(rows, "directory").map(({ row, label }) => [row, label])).toEqual([
      [1, "PowerShell output"],
    ]);
  });

  it("reads slash commands and pasted text as the thread shows them", () => {
    const rows = [
      user(
        "<command-name>/clear</command-name><command-message>clear</command-message><command-args></command-args>",
      ),
      user('<pasted_content id="1">the log</pasted_content id="1">'),
    ];
    expect(search(rows, "command")).toEqual([]);
    expect(search(rows, "pasted_content")).toEqual([]);
    expect(search(rows, "/clear")).toHaveLength(1);
    expect(search(rows, "the log")).toHaveLength(1);
  });

  it("gives each match a one-line snippet, cut with an ellipsis", () => {
    const text = `${"a".repeat(100)}\nthe needle\n${"b".repeat(100)}`;
    const [hit] = search([user(text)], "NEEDLE");
    expect(hit.match).toBe("needle");
    expect(hit.before).toMatch(/^….*a the $/);
    expect(hit.after).toMatch(/^ b+…$/);
  });

  it("finds nothing for an empty term", () => {
    expect(search([user("anything")], "")).toEqual([]);
  });

  it(`stops at ${MAX_HITS} matches`, () => {
    expect(search([user("x".repeat(MAX_HITS + 50))], "x")).toHaveLength(MAX_HITS);
  });
});
