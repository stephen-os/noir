import { describe, expect, it } from "vitest";
import { toEditableCommands, toHookGroups } from "./model";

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
