import { describe, expect, it } from "vitest";
import { widgetShowsResult } from "./toolWidgets";

describe("widgetShowsResult", () => {
  it("knows the tools with their own widget, and every MCP tool", () => {
    expect(widgetShowsResult({ name: "Read", input: { file_path: "a.ts" } })).toBe(true);
    expect(widgetShowsResult({ name: "mcp__github__search", input: {} })).toBe(true);
    expect(widgetShowsResult({ name: "SomeNewTool", input: {} })).toBe(false);
    expect(widgetShowsResult(undefined)).toBe(false);
  });

  it("leaves the result to show when the input doesn't fit the widget", () => {
    expect(widgetShowsResult({ name: "Write", input: { file_path: "a.ts", content: "x" } })).toBe(
      true,
    );
    expect(widgetShowsResult({ name: "Write", input: { file_path: "a.ts", content: "" } })).toBe(
      false,
    );
    expect(widgetShowsResult({ name: "Bash", input: {} })).toBe(false);
  });
});
