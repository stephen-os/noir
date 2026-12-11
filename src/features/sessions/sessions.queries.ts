import { useQuery } from "@tanstack/react-query";
import { ipc, type Session } from "@/platform/ipc";

/** A session's transcript, read again when the window regains focus. */
export function useSessionHistory(session: Session) {
  return useQuery({
    queryKey: ["history", session.project_id, session.id],
    queryFn: () => ipc.loadSessionHistory(session.id, session.project_id),
  });
}
