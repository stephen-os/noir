import { describe, expect, it } from "vitest";
import { clipboardShortcut } from "./clipboard";

const press = (
  key: string,
  mods: Partial<{ ctrl: boolean; shift: boolean; type: string }> = {},
) => ({
  type: mods.type ?? "keydown",
  key,
  ctrlKey: mods.ctrl ?? false,
  metaKey: false,
  shiftKey: mods.shift ?? false,
});

describe("clipboardShortcut", () => {
  it("copies and pastes with Ctrl+Shift", () => {
    expect(clipboardShortcut(press("C", { ctrl: true, shift: true }))).toBe("copy");
    expect(clipboardShortcut(press("v", { ctrl: true, shift: true }))).toBe("paste");
  });

  it("leaves plain Ctrl+C to interrupt the process", () => {
    expect(clipboardShortcut(press("c", { ctrl: true }))).toBeNull();
  });

  it("ignores key-up events and other keys", () => {
    expect(clipboardShortcut(press("c", { ctrl: true, shift: true, type: "keyup" }))).toBeNull();
    expect(clipboardShortcut(press("x", { ctrl: true, shift: true }))).toBeNull();
  });
});
