import { describe, expect, it } from "vitest";
import type { Project } from "@/platform/ipc";
import { mergeWorkspaces, panelWorkspaces, type PanelFilter } from "./model";

const project = (id: string, path: string): Project => ({
  id,
  path,
  sessions: [],
});

const noir = project("C--dev-noir", "C:\\dev\\noir");
const demo = project("C--dev-demo", "C:\\dev\\demo");

describe("mergeWorkspaces", () => {
  it("lists picked folders and projects together", () => {
    const all = mergeWorkspaces([noir], ["C:\\scratch"]);
    expect(all.map((w) => w.path)).toEqual(["C:\\scratch", "C:\\dev\\noir"]);
    expect(all[1].project).toBe(noir);
  });

  it("shows a picked folder that has history once, as its project, despite case and slashes", () => {
    const all = mergeWorkspaces([noir], ["c:/Dev/Noir/"]);
    expect(all).toEqual([{ path: "C:\\dev\\noir", project: noir }]);
  });
});

describe("panelWorkspaces", () => {
  const all = mergeWorkspaces([noir, demo], ["C:\\scratch"]);
  const none: PanelFilter = {
    missing: new Set(),
    hiddenProjects: [],
    pinned: [],
    pinnedOnly: false,
    query: "",
    showHidden: false,
  };
  const paths = (filter: Partial<PanelFilter>) =>
    panelWorkspaces(all, { ...none, ...filter }).map((w) => w.path);

  it("drops missing folders and hidden projects", () => {
    expect(paths({ missing: new Set(["C:\\scratch"]), hiddenProjects: [demo.id] })).toEqual([
      "C:\\dev\\noir",
    ]);
  });

  it("keeps hidden projects and missing folders when asked", () => {
    expect(
      paths({ missing: new Set(["C:\\scratch"]), hiddenProjects: [demo.id], showHidden: true }),
    ).toEqual(["C:\\dev\\demo", "C:\\dev\\noir", "C:\\scratch"]);
  });

  it("sorts A–Z by folder name, whatever came first or was busiest", () => {
    // Projects arrive newest activity first, picked folders before them.
    const mixed = mergeWorkspaces(
      [project("z", "C:\\dev\\zeta"), project("a10", "C:\\dev\\app10"), project("A", "D:\\Alpha")],
      ["C:\\work\\app2", "C:\\other\\alpha"],
    );
    expect(panelWorkspaces(mixed, none).map((w) => w.path)).toEqual([
      "C:\\other\\alpha",
      "D:\\Alpha",
      "C:\\work\\app2",
      "C:\\dev\\app10",
      "C:\\dev\\zeta",
    ]);
  });

  it("puts pinned workspaces first and can show only them", () => {
    expect(paths({ pinned: ["c:/dev/noir"] })).toEqual([
      "C:\\dev\\noir",
      "C:\\dev\\demo",
      "C:\\scratch",
    ]);
    expect(paths({ pinned: ["C:\\dev\\noir"], pinnedOnly: true })).toEqual(["C:\\dev\\noir"]);
  });

  it("filters by the search, ignoring case", () => {
    expect(paths({ query: " NOIR " })).toEqual(["C:\\dev\\noir"]);
  });
});
