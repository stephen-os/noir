import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { storedValue } from "./storage";

// ~/.noir/state.json, as the backend keeps it.
const backend = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock("./ipc", () => ({ ipc: { uiStateLoad: backend.load, uiStateSave: backend.save } }));

const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  get length() {
    return memory.size;
  },
  key: (i: number) => [...memory.keys()][i] ?? null,
});
vi.spyOn(console, "warn").mockImplementation(() => {});
vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => {
  memory.clear();
  backend.load.mockReset();
  backend.save.mockReset().mockResolvedValue(null);
});

describe("loadStoredValues (#33)", () => {
  // A fresh module each time: whether saves go to the file is the module's state.
  const freshStorage = async () => {
    vi.resetModules();
    return import("./storage");
  };

  it("puts the saved values back from state.json, which wins over localStorage", async () => {
    memory.set("noir:agents", JSON.stringify(["stale"]));
    memory.set("noir:gone", "1");
    memory.set("other", "kept");
    backend.load.mockResolvedValue({ "noir:agents": ["Jak"], "noir:mosaic": "k1" });

    const storage = await freshStorage();
    await storage.loadStoredValues();
    expect(memory.get("noir:agents")).toBe(JSON.stringify(["Jak"]));
    expect(memory.get("noir:mosaic")).toBe(JSON.stringify("k1"));
    expect(memory.has("noir:gone")).toBe(false);
    expect(memory.get("other")).toBe("kept");

    // From then on every save and removal reaches the file too.
    const agents = storage.storedValue({
      key: "noir:agents",
      schema: z.array(z.string()),
      fallback: [],
    });
    agents.save(["Jak", "Daxter"]);
    agents.remove();
    expect(backend.save.mock.calls).toEqual([
      ["noir:agents", ["Jak", "Daxter"]],
      ["noir:agents", null],
    ]);
  });

  it("moves what localStorage holds into state.json on a first start", async () => {
    memory.set("noir:pinnedWorkspaces", JSON.stringify(["C:\\dev\\noir"]));
    memory.set("other", "not noir's");
    backend.load.mockResolvedValue(null);

    const storage = await freshStorage();
    await storage.loadStoredValues();
    expect(backend.save.mock.calls).toEqual([["noir:pinnedWorkspaces", ["C:\\dev\\noir"]]]);
    expect(memory.get("noir:pinnedWorkspaces")).toBe(JSON.stringify(["C:\\dev\\noir"]));
  });

  it("saves nothing to a file it couldn't read, so it's never overwritten with less", async () => {
    backend.load.mockRejectedValue(new Error("no backend"));

    const storage = await freshStorage();
    await storage.loadStoredValues();
    storage.storedValue({ key: "noir:workspace", schema: z.string(), fallback: "" }).save("C:\\x");
    expect(backend.save).not.toHaveBeenCalled();
    expect(memory.get("noir:workspace")).toBe(JSON.stringify("C:\\x"));
  });
});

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
