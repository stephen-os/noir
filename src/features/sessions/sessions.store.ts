import { create } from "zustand";

/** Which session: the Session itself comes from its project's list, so it's never stale. */
export interface SessionRef {
  projectId: string;
  sessionId: string;
}

/** What Threads shows of a session: its conversation, or what it sends the model (#32). */
export type ThreadMode = "transcript" | "context";

interface SessionsState {
  /** The session the Threads view shows. */
  selected: SessionRef | null;
  /** How Threads shows it. It stays as you switch sessions. */
  mode: ThreadMode;
}

export const useSessions = create<SessionsState>(() => ({ selected: null, mode: "transcript" }));

export function selectSession(session: SessionRef | null) {
  useSessions.setState({ selected: session });
}

export function setThreadMode(mode: ThreadMode) {
  useSessions.setState({ mode });
}

/** Clears the selection if it's this session (it was deleted, say). */
export function forgetSession(sessionId: string) {
  useSessions.setState((s) => (s.selected?.sessionId === sessionId ? { selected: null } : s));
}

/** Clears the selection if it's a session of this project (the project was hidden, say). */
export function forgetProject(projectId: string) {
  useSessions.setState((s) => (s.selected?.projectId === projectId ? { selected: null } : s));
}
