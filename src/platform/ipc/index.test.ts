import { describe, expect, it } from "vitest";
import { toError, withErrors } from "./index";

describe("withErrors", () => {
  it("turns a backend's string rejection into an Error with that message", async () => {
    const fns = withErrors({ fail: () => Promise.reject("Project not found") });
    await expect(fns.fail()).rejects.toEqual(new Error("Project not found"));
  });

  it("passes arguments and results through", async () => {
    const fns = withErrors({ add: (a: number, b: number) => Promise.resolve(a + b) });
    await expect(fns.add(2, 3)).resolves.toBe(5);
  });
});

describe("toError", () => {
  it("keeps an Error as it is", () => {
    const e = new TypeError("boom");
    expect(toError(e)).toBe(e);
  });
});
