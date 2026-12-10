import { beforeEach, describe, expect, it, vi } from "vitest";

const memory = vi.hoisted(() => {
  const memory = new Map<string, string>();
  // Saved by an older version: the whole project, not just its path.
  memory.set(
    "noir:workspace",
    JSON.stringify({ id: "C--dev-a", path: "C:\\dev\\a", sessions: [] }),
  );
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => void memory.set(k, v),
  });
  return memory;
});

import {
  addFolder,
  removeFolder,
  selectWorkspace,
  toggleHidden,
  useWorkspaces,
} from "./workspaces.store";

const state = () => useWorkspaces.getState();

it("loads an older saved selection as its path", () => {
  expect(state().selectedPath).toBe("C:\\dev\\a");
});

describe("workspaces store", () => {
  beforeEach(() => {
    useWorkspaces.setState({ selectedPath: null, pickedFolders: [], hiddenProjects: [] });
  });

  it("adds a folder once, newest first, and selects it", () => {
    addFolder("C:\\a");
    addFolder("C:\\b");
    addFolder("C:\\a");
    expect(state().pickedFolders).toEqual(["C:\\b", "C:\\a"]);
    expect(state().selectedPath).toBe("C:\\a");
  });

  it("clears the selection when the selected folder is removed", () => {
    addFolder("C:\\a");
    addFolder("C:\\b");
    removeFolder("C:\\b");
    expect(state().pickedFolders).toEqual(["C:\\a"]);
    expect(state().selectedPath).toBeNull();
  });

  it("keeps the selection when another folder is removed", () => {
    addFolder("C:\\a");
    addFolder("C:\\b");
    removeFolder("C:\\a");
    expect(state().selectedPath).toBe("C:\\b");
  });

  it("toggles a hidden project", () => {
    toggleHidden("p1");
    toggleHidden("p2");
    toggleHidden("p1");
    expect(state().hiddenProjects).toEqual(["p2"]);
  });

  it("saves changes to localStorage", () => {
    selectWorkspace("C:\\x");
    addFolder("C:\\y");
    toggleHidden("p1");
    expect(JSON.parse(memory.get("noir:workspace")!)).toBe("C:\\y");
    expect(JSON.parse(memory.get("noir:extraWorkspaces")!)).toEqual(["C:\\y"]);
    expect(JSON.parse(memory.get("noir:hiddenProjects")!)).toEqual(["p1"]);
  });
});
