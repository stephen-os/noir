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
