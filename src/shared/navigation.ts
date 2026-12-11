import { create } from "zustand";
import { z } from "zod";
import { storedValue } from "@/platform/storage";

/** The top-nav views. The registry in app/navigation.ts says what each one shows. */
export type ViewId =
  | "workspaces"
  | "code"
  | "threads"
  | "saved-agents"
  | "files"
  | "usage"
  | "mcp"
  | "commands"
  | "dashboard"
  | "claude-settings"
  | "hooks"
  | "preferences";

const savedCollapsed = storedValue({
  key: "noir:panelCollapsed",
  schema: z.boolean(),
  fallback: false,
});

interface NavState {
  current: ViewId;
  /** Whether the left panel is hidden, in every view that has one. */
  panelCollapsed: boolean;
}

export const useNav = create<NavState>(() => ({
  current: "code",
  panelCollapsed: savedCollapsed.load(),
}));

/** Shows a view. */
export function go(view: ViewId) {
  useNav.setState({ current: view });
}

export function togglePanel() {
  const panelCollapsed = !useNav.getState().panelCollapsed;
  useNav.setState({ panelCollapsed });
  savedCollapsed.save(panelCollapsed);
}
