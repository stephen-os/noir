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
