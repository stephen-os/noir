import type { Project } from "@/platform/ipc";
import { baseName, pathKey } from "@/shared/lib/paths";

/** A folder you work in, with its ~/.claude history project when it has one. */
export interface Workspace {
  path: string;
  project?: Project;
}

/**
 * Picked folders and history projects as one list, one entry per folder (the
 * panel sorts it). A picked folder that also has history appears once, as its
 * project.
 */
export function mergeWorkspaces(projects: Project[], pickedFolders: string[]): Workspace[] {
  const projectKeys = new Set(projects.map((p) => pathKey(p.path)));
  return [
    ...pickedFolders.filter((f) => !projectKeys.has(pathKey(f))).map((path) => ({ path })),
    ...projects.map((project) => ({ path: project.path, project })),
  ];
}

export function isPinned(pinned: string[], path: string): boolean {
  const key = pathKey(path);
  return pinned.some((p) => pathKey(p) === key);
}

/** Whether a workspace is a ~/.claude project hidden from the panel. */
export function isHidden(hiddenProjects: string[], w: Workspace): boolean {
  return !!w.project && hiddenProjects.includes(w.project.id);
}

export interface PanelFilter {
  /** Folders that no longer exist on disk. */
  missing: Set<string>;
  hiddenProjects: string[];
  pinned: string[];
  pinnedOnly: boolean;
  query: string;
  /** Keep hidden projects and missing folders too, to unhide them or clean up their history. */
  showHidden: boolean;
}

/**
 * What the panel lists: no missing folders or hidden projects (unless
 * `showHidden`), only pinned ones if asked, matching the search. Pinned first,
 * then A–Z by folder name, so nothing moves while you use it (#37).
 */
export function panelWorkspaces(all: Workspace[], filter: PanelFilter): Workspace[] {
  const q = filter.query.trim().toLowerCase();
  const pinned = (w: Workspace) => isPinned(filter.pinned, w.path);
  return all
    .filter((w) => filter.showHidden || !filter.missing.has(w.path))
    .filter((w) => filter.showHidden || !isHidden(filter.hiddenProjects, w))
    .filter((w) => !filter.pinnedOnly || pinned(w))
    .filter((w) => !q || w.path.toLowerCase().includes(q))
    .sort((a, b) => Number(pinned(b)) - Number(pinned(a)) || byName(a, b));
}

/** A–Z by the folder's name, as the panel shows it, ignoring case; the whole path breaks ties. */
function byName(a: Workspace, b: Workspace): number {
  const compare = (x: string, y: string) =>
    x.localeCompare(y, undefined, { sensitivity: "base", numeric: true });
  return compare(baseName(a.path), baseName(b.path)) || compare(a.path, b.path);
}
