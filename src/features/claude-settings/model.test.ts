import { describe, expect, it } from "vitest";
import { envPatch, envRows, keysPatch, permissionsPatch, rulesOf, type Settings } from "./model";

const disk: Settings = {
  model: "opus",
  verbose: false,
  hooks: { Stop: [] },
  permissions: { allow: ["Read"], deny: [], ask: ["Bash"], defaultMode: "auto" },
  env: { A: "1", B: "" },
};
const lists = { allow: ["Read"], ask: ["Bash"], deny: [] };

describe("keysPatch", () => {
  it("sends only a section's keys that changed", () => {
    expect(keysPatch(disk, { ...disk }, ["verbose", "cleanupPeriodDays"])).toEqual({});
    expect(keysPatch(disk, { verbose: true, model: "other" }, ["verbose"])).toEqual({
      verbose: true,
    });
  });

  it("removes a key that was cleared", () => {
    expect(keysPatch(disk, {}, ["model"])).toEqual({ model: null });
  });
});

describe("permissionsPatch", () => {
  it("is empty when no list changed", () => {
    expect(permissionsPatch(disk, lists)).toEqual({});
  });

  it("sends only the lists that changed, ask included", () => {
    expect(permissionsPatch(disk, { ...lists, ask: ["Bash", "WebFetch"] })).toEqual({
      permissions: { ask: ["Bash", "WebFetch"] },
    });
  });

  it("drops blank rules and trims the rest", () => {
    expect(permissionsPatch(disk, { ...lists, deny: ["  Bash(curl:*) ", " "] })).toEqual({
      permissions: { deny: ["Bash(curl:*)"] },
    });
  });

  it("reads lists that are missing or malformed as empty", () => {
    expect(rulesOf({ permissions: { allow: "Read" } }, "allow")).toEqual([]);
    expect(rulesOf({}, "ask")).toEqual([]);
  });
});

describe("env", () => {
  it("round-trips rows, keeping empty values", () => {
    expect(envPatch(disk, envRows(disk))).toEqual({});
    expect(envPatch(disk, [...envRows(disk), { key: "C", value: "" }])).toEqual({
      env: { A: "1", B: "", C: "" },
    });
  });

  it("drops rows without a key", () => {
    expect(envPatch(disk, [...envRows(disk), { key: " ", value: "x" }])).toEqual({});
  });
});
