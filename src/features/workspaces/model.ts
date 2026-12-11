import type { Project } from "@/platform/ipc";
import { pathKey } from "@/shared/lib/paths";

/** A folder you work in, with its ~/.claude history project when it has one. */
export interface Workspace {
  path: string;
  project?: Project;
}

/**
 * Picked folders and history projects as one list, one entry per folder:
 * picked folders without history first (newest first), then the projects. A
 * picked folder that also has history appears once, as its project.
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

export interface PanelFilter {
  /** Folders that no longer exist on disk. */
  missing: Set<string>;
  hiddenProjects: string[];
  pinned: string[];
  pinnedOnly: boolean;
  query: string;
}

/**
 * What the panel lists: no missing folders, no hidden projects, only pinned
 * ones if asked, matching the search; pinned first, otherwise in order.
 */
export function panelWorkspaces(all: Workspace[], filter: PanelFilter): Workspace[] {
  const q = filter.query.trim().toLowerCase();
  const pinned = (w: Workspace) => isPinned(filter.pinned, w.path);
  return all
    .filter((w) => !filter.missing.has(w.path))
    .filter((w) => !(w.project && filter.hiddenProjects.includes(w.project.id)))
    .filter((w) => !filter.pinnedOnly || pinned(w))
    .filter((w) => !q || w.path.toLowerCase().includes(q))
    .sort((a, b) => Number(pinned(b)) - Number(pinned(a)));
}
