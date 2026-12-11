import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { storedValue } from "./storage";

const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
});
vi.spyOn(console, "warn").mockImplementation(() => {});

beforeEach(() => memory.clear());

const folders = storedValue({ key: "folders", schema: z.array(z.string()), fallback: [] });

describe("storedValue", () => {
  it("round-trips a value", () => {
    folders.save(["C:\\a", "C:\\b"]);
    expect(folders.load()).toEqual(["C:\\a", "C:\\b"]);
  });

  it("removes a value", () => {
    folders.save(["C:\\a"]);
    folders.remove();
    expect(memory.has("folders")).toBe(false);
    expect(folders.load()).toEqual([]);
  });

  it("gives the fallback when nothing is saved", () => {
    expect(folders.load()).toEqual([]);
  });

  it("gives the fallback for a value that isn't JSON", () => {
    memory.set("folders", "{oops");
    expect(folders.load()).toEqual([]);
  });

  it("gives the fallback for a value of the wrong shape", () => {
    memory.set("folders", JSON.stringify({ a: 1 }));
    expect(folders.load()).toEqual([]);
  });

  it("converts an older shape once and saves the result", () => {
    const selected = storedValue({
      key: "selected",
      schema: z.string().nullable(),
      fallback: null,
      migrate: (old) => (old as { path?: string }).path,
    });
    memory.set("selected", JSON.stringify({ id: "x", path: "C:\\dev\\noir" }));
    expect(selected.load()).toBe("C:\\dev\\noir");
    expect(memory.get("selected")).toBe(JSON.stringify("C:\\dev\\noir"));
  });

  it("gives the fallback when a migration doesn't produce the current shape", () => {
    const n = storedValue({ key: "n", schema: z.number(), fallback: 0, migrate: () => "x" });
    memory.set("n", JSON.stringify("old"));
    expect(n.load()).toBe(0);
  });
});
