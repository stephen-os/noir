import { describe, expect, it } from "vitest";
import { toError, withErrors } from "./index";

describe("withErrors", () => {
  it("turns a backend's AppError into an Error with its message and kind", async () => {
    const fns = withErrors({
      fail: () => Promise.reject({ kind: "notFound", message: "Project not found" }),
    });
    const e = await fns.fail().catch((e: unknown) => e);
    expect(e).toBeInstanceOf(Error);
    expect(e).toMatchObject({ message: "Project not found", kind: "notFound" });
  });

  it("still turns anything else into an Error", async () => {
    const fns = withErrors({ fail: () => Promise.reject("boom") });
    await expect(fns.fail()).rejects.toEqual(new Error("boom"));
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
