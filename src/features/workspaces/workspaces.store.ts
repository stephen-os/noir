import { create } from "zustand";
import { z } from "zod";
import { storedValue } from "@/platform/storage";

const savedSelection = storedValue({
  key: "noir:workspace",
  schema: z.string().nullable(),
  fallback: null,
  // Older versions saved the whole project; only its path is needed.
  migrate: (old) =>
    typeof old === "object" && old !== null && "path" in old && typeof old.path === "string"
      ? old.path
      : null,
});
const savedFolders = storedValue({
  key: "noir:extraWorkspaces",
  schema: z.array(z.string()),
  fallback: [],
});
const savedHidden = storedValue({
  key: "noir:hiddenProjects",
  schema: z.array(z.string()),
  fallback: [],
});

interface WorkspacesState {
  /** The selected workspace folder; new agent cards open here. */
  selectedPath: string | null;
  /** Folders added with "Add folder", newest first. */
  pickedFolders: string[];
  /** Ids of ~/.claude projects hidden from the panel. Their history is kept. */
  hiddenProjects: string[];
}

export const useWorkspaces = create<WorkspacesState>(() => ({
  selectedPath: savedSelection.load(),
  pickedFolders: savedFolders.load(),
  hiddenProjects: savedHidden.load(),
}));

useWorkspaces.subscribe((now, before) => {
  if (now.selectedPath !== before.selectedPath) savedSelection.save(now.selectedPath);
  if (now.pickedFolders !== before.pickedFolders) savedFolders.save(now.pickedFolders);
  if (now.hiddenProjects !== before.hiddenProjects) savedHidden.save(now.hiddenProjects);
});

export function selectWorkspace(path: string | null) {
  useWorkspaces.setState({ selectedPath: path });
}

/** Adds a folder to the top of the panel (once) and selects it. */
export function addFolder(path: string) {
  useWorkspaces.setState((s) => ({
    pickedFolders: s.pickedFolders.includes(path) ? s.pickedFolders : [path, ...s.pickedFolders],
    selectedPath: path,
  }));
}

/** Removes a picked folder, and the selection if it was selected. */
export function removeFolder(path: string) {
  useWorkspaces.setState((s) => ({
    pickedFolders: s.pickedFolders.filter((p) => p !== path),
    selectedPath: s.selectedPath === path ? null : s.selectedPath,
  }));
}

/** Hides a ~/.claude project from the panel, or shows it again. */
export function toggleHidden(projectId: string) {
  useWorkspaces.setState((s) => ({
    hiddenProjects: s.hiddenProjects.includes(projectId)
      ? s.hiddenProjects.filter((id) => id !== projectId)
      : [...s.hiddenProjects, projectId],
  }));
}
