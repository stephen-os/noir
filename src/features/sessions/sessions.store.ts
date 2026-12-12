import { create } from "zustand";
import type { Session } from "@/platform/ipc";

interface SessionsState {
  /** The session the Threads view shows. */
  selected: Session | null;
}

export const useSessions = create<SessionsState>(() => ({ selected: null }));

export function selectSession(session: Session | null) {
  useSessions.setState({ selected: session });
}

/** Clears the selection if it's this session (it was deleted, say). */
export function forgetSession(sessionId: string) {
  useSessions.setState((s) => (s.selected?.id === sessionId ? { selected: null } : s));
}

/** Clears the selection if it's a session of this project (the project was hidden, say). */
export function forgetProject(projectId: string) {
  useSessions.setState((s) => (s.selected?.project_id === projectId ? { selected: null } : s));
}

/** Updates the open thread's name after a rename. */
export function retitleSession(sessionId: string, title: string) {
  useSessions.setState((s) =>
    s.selected?.id === sessionId ? { selected: { ...s.selected, title } } : s,
  );
}
