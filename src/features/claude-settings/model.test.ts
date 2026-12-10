import { describe, expect, it } from "vitest";
import { buildSettingsPatch } from "./model";

const disk = {
  model: "opus",
  verbose: false,
  hooks: { Stop: [] },
  permissions: { allow: ["Read"], deny: [], ask: ["Bash"] },
  env: { A: "1", B: "" },
};
const lists = { allow: ["Read"], deny: [], env: { A: "1", B: "" } };

describe("buildSettingsPatch", () => {
  it("is empty when nothing changed", () => {
    expect(buildSettingsPatch(disk, { ...disk }, lists.allow, lists.deny, lists.env)).toEqual({});
  });

  it("sends only the changed top-level keys", () => {
    const patch = buildSettingsPatch(
      disk,
      { ...disk, verbose: true },
      lists.allow,
      lists.deny,
      lists.env,
    );
    expect(patch).toEqual({ verbose: true });
  });

  it("removes a key that was cleared", () => {
    const patch = buildSettingsPatch(
      disk,
      { ...disk, model: undefined },
      lists.allow,
      lists.deny,
      lists.env,
    );
    expect(patch).toEqual({ model: null });
  });

  it("sends only the permission lists that changed", () => {
    const patch = buildSettingsPatch(disk, disk, ["Read", "Edit"], lists.deny, lists.env);
    expect(patch).toEqual({ permissions: { allow: ["Read", "Edit"] } });
  });

  it("keeps empty env values and sends env when it changes", () => {
    const patch = buildSettingsPatch(disk, disk, lists.allow, lists.deny, { A: "1", B: "", C: "" });
    expect(patch).toEqual({ env: { A: "1", B: "", C: "" } });
  });

  it("never sends keys the editor doesn't manage when they're untouched", () => {
    const patch = buildSettingsPatch(
      disk,
      { ...disk, verbose: true },
      lists.allow,
      lists.deny,
      lists.env,
    );
    expect(patch).not.toHaveProperty("hooks");
    expect(patch).not.toHaveProperty("permissions");
  });
});
