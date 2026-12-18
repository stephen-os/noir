import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type Project, type Session } from "@/platform/ipc";
import type { SessionRef } from "./sessions.store";

/** A session's transcript, read again when the window regains focus. */
export function useSessionHistory(session: Session) {
  return useQuery({
    queryKey: ["history", session.project_id, session.id],
    queryFn: () => ipc.sessionsHistory(session.id, session.project_id),
  });
}

/** What a session sends the model on its next turn, turn by turn, read again on focus. */
export function useSessionContext(session: Session) {
  return useQuery({
    queryKey: ["context", session.project_id, session.id],
    queryFn: () => ipc.sessionsContext(session.project_id, session.id),
  });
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

/**
 * One session as its project's list has it now (null once it's gone), so a
 * rename shows wherever it's open. Not loading when there's no session to find.
 */
export function useSession(session: SessionRef | null) {
  return useQuery({
    queryKey: ["sessions", session?.projectId],
    queryFn: () => ipc.sessionsList(session!.projectId),
    enabled: !!session,
    select: (list) => list.find((s) => s.id === session?.sessionId) ?? null,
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
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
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
