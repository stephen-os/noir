import { create } from "zustand";

/** What the Saved agents view shows. */
export type Screen =
  | { kind: "library" }
  | { kind: "edit"; agentId: number | null }
  | { kind: "run"; agentId: number }
  | { kind: "viewRun"; runId: number };

export const useSavedAgentsScreen = create<{ screen: Screen }>(() => ({
  screen: { kind: "library" },
}));

export function showScreen(screen: Screen) {
  useSavedAgentsScreen.setState({ screen });
}

export const showLibrary = () => showScreen({ kind: "library" });
