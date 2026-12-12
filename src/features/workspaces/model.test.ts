import { describe, expect, it } from "vitest";
import type { Project } from "@/platform/ipc";
import { mergeWorkspaces, panelWorkspaces, type PanelFilter } from "./model";

const project = (id: string, path: string): Project => ({
  id,
  path,
  sessions: [],
  created_at: 0,
});

const noir = project("C--dev-noir", "C:\\dev\\noir");
const demo = project("C--dev-demo", "C:\\dev\\demo");

describe("mergeWorkspaces", () => {
  it("lists picked folders first, then projects", () => {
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
    ).toEqual(["C:\\scratch", "C:\\dev\\noir", "C:\\dev\\demo"]);
  });

  it("puts pinned workspaces first and can show only them", () => {
    expect(paths({ pinned: ["c:/dev/demo"] })).toEqual([
      "C:\\dev\\demo",
      "C:\\scratch",
      "C:\\dev\\noir",
    ]);
    expect(paths({ pinned: ["C:\\dev\\demo"], pinnedOnly: true })).toEqual(["C:\\dev\\demo"]);
  });

  it("filters by the search, ignoring case", () => {
    expect(paths({ query: " NOIR " })).toEqual(["C:\\dev\\noir"]);
  });
});
