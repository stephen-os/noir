import { useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ipc, type Project } from "@/platform/ipc";
import { useChange } from "@/shared/hooks/useChange";
import { unhideProject } from "./workspaces.store";

const PROJECTS = ["projects"];
const POLL_MS = 5000;

/**
 * The ~/.claude projects, re-read every 5 s and when the window regains focus
 * (not while it's hidden). After a failed read the last good list stays.
 */
export function useProjects() {
  return useQuery({
    queryKey: PROJECTS,
    queryFn: () => ipc.projectsList(),
    refetchInterval: POLL_MS,
  });
}

/**
 * The folders among `paths` that no longer exist on disk, rechecked every 5 s.
 * A folder counts as missing only once it was checked, so new rows don't flicker.
 */
export function useMissingFolders(paths: string[]): Set<string> {
  const { data } = useQuery({
    queryKey: ["existing-dirs", paths],
    queryFn: async () => ({ checked: paths, found: new Set(await ipc.foldersExisting(paths)) }),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  });
  return useMemo(() => new Set(data?.checked.filter((p) => !data.found.has(p)) ?? []), [data]);
}

/** Deletes a project's whole history from ~/.claude. */
export function useDeleteProject() {
  return useChange(PROJECTS, (project: Project) => ipc.projectsDelete(project.id), {
    // Drop the now-stale hide; it would otherwise hide the folder's next history.
    onSuccess: (_, project) => unhideProject(project.id),
  });
}
