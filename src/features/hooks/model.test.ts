import { describe, expect, it } from "vitest";
import {
  commandWarnings,
  fromEditor,
  toEditableCommands,
  toEditor,
  toHookGroups,
  validate,
} from "./model";

const noir = {
  type: "command" as const,
  command: "powershell -File C:/x/.noir/hooks/noir-hook.ps1",
};
const cmd = (command: string) => ({ type: "command" as const, command });
const withoutIds = <T extends { id: string }>(xs: T[]) => xs.map(({ id, ...rest }) => rest);

describe("toEditableCommands", () => {
  it("flattens matcher groups and keeps each group's matcher", () => {
    const got = toEditableCommands([
      { matcher: "m", hooks: [cmd("a"), cmd("b")] },
      { hooks: [cmd("c")] },
    ]);
    expect(withoutIds(got)).toEqual([
      { ...cmd("a"), matcher: "m" },
      { ...cmd("b"), matcher: "m" },
      cmd("c"),
    ]);
  });

  it("leaves out noir's own hook, even inside a shared group", () => {
    const got = toEditableCommands([{ hooks: [noir, cmd("mine")] }, { hooks: [noir] }]);
    expect(withoutIds(got)).toEqual([cmd("mine")]);
  });

  it("accepts legacy flat command entries", () => {
    expect(withoutIds(toEditableCommands([cmd("old")]))).toEqual([cmd("old")]);
  });

  it("returns nothing for missing or malformed input", () => {
    expect(toEditableCommands(undefined)).toEqual([]);
    expect(toEditableCommands({})).toEqual([]);
  });
});

describe("toHookGroups", () => {
  it("writes one matcher group per command and keeps matchers", () => {
    const groups = toHookGroups([
      { ...cmd("a"), id: "1", matcher: "m" },
      { ...cmd("b"), id: "2" },
    ]);
    expect(groups).toEqual([{ matcher: "m", hooks: [cmd("a")] }, { hooks: [cmd("b")] }]);
  });

  it("round-trips user commands", () => {
    const disk = [{ matcher: "m", hooks: [cmd("a")] }, { hooks: [cmd("b")] }];
    expect(toHookGroups(toEditableCommands(disk))).toEqual(disk);
  });
});

describe("the editor state", () => {
  const disk = {
    PreToolUse: [{ matcher: "Bash", hooks: [cmd("a"), { ...cmd("b"), timeout: 30 }] }],
    Stop: [{ hooks: [cmd("c")] }, { hooks: [noir] }],
  };

  it("round-trips a scope's hooks, sending every event so deletions save", () => {
    expect(fromEditor(toEditor(disk))).toEqual({
      PreToolUse: disk.PreToolUse,
      PostToolUse: [],
      Notification: [],
      Stop: [{ hooks: [cmd("c")] }],
      SubagentStop: [],
    });
  });

  it("reads missing or malformed hooks as empty", () => {
    expect(fromEditor(toEditor(null)).PreToolUse).toEqual([]);
    expect(fromEditor(toEditor({ Stop: "nope" })).Stop).toEqual([]);
  });

  it("reports invalid patterns and empty commands", () => {
    const state = toEditor({ PreToolUse: [{ matcher: "Bash(", hooks: [cmd(" ")] }] });
    expect(validate(state)).toHaveLength(2);
    expect(validate(toEditor(disk))).toEqual([]);
  });

  it("warns about destructive commands, PowerShell ones included", () => {
    expect(commandWarnings("rm -rf ~/x")).toHaveLength(1);
    expect(commandWarnings("Remove-Item C:/work -Recurse -Force")).toHaveLength(1);
    expect(commandWarnings("npx prettier --write $f")).toEqual([]);
  });
});
