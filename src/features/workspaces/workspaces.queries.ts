import { useMemo } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type Project } from "@/platform/ipc";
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

/**
 * A project's sessions (for an expanded row). They're read again whenever the
 * project's sessions change.
 */
export function useProjectSessions(project: Project) {
  return useQuery({
    queryKey: ["sessions", project.id, project.sessions.length, project.most_recent_session],
    queryFn: () => ipc.sessionsList(project.id),
    placeholderData: keepPreviousData,
  });
}

/** Deletes a project's whole history from ~/.claude. */
export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (project: Project) => ipc.projectsDelete(project.id),
    // Drop the now-stale hide; it would otherwise hide the folder's next history.
    onSuccess: (_, project) => unhideProject(project.id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PROJECTS }),
  });
}

/** Deletes one session's transcript. */
export function useDeleteSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { projectId: string; sessionId: string }) =>
      ipc.sessionsDelete(v.projectId, v.sessionId),
    onSettled: (_, __, v) => {
      void queryClient.invalidateQueries({ queryKey: ["sessions", v.projectId] });
      void queryClient.invalidateQueries({ queryKey: PROJECTS });
    },
  });
}

/** Names a session the way Claude Code's rename does (shown by `claude --resume` too). */
export function useRenameSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { projectId: string; sessionId: string; title: string }) =>
      ipc.sessionsRename(v.projectId, v.sessionId, v.title),
    onSettled: (_, __, v) => queryClient.invalidateQueries({ queryKey: ["sessions", v.projectId] }),
  });
}
