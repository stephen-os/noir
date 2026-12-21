import { create } from "zustand";
import { z } from "zod";
import { storedValue } from "@/platform/storage";

/** The top-nav views. The registry in app/navigation.ts says what each one shows. */
export type ViewId =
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

/** The left panel's width limits, in pixels. Dragged narrower than `PANEL_COLLAPSE`, it collapses. */
export const PANEL_MIN = 220;
export const PANEL_MAX = 560;
const PANEL_COLLAPSE = 120;

const savedCollapsed = storedValue({
  key: "noir:panelCollapsed",
  schema: z.boolean(),
  fallback: false,
});

const savedWidth = storedValue({
  key: "noir:panelWidth",
  schema: z.number().min(PANEL_MIN).max(PANEL_MAX),
  fallback: 256,
});

interface NavState {
  current: ViewId;
  /** Whether the left panel is hidden, in every view that has one. */
  panelCollapsed: boolean;
  /** The left panel's width in pixels, shared by every view that has one. */
  panelWidth: number;
}

export const useNav = create<NavState>(() => ({
  current: "code",
  panelCollapsed: savedCollapsed.load(),
  panelWidth: savedWidth.load(),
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

/**
 * Sizes the left panel to `width` as its edge is dragged, within its limits.
 * Dragged far enough left it collapses, and dragged back out it opens again,
 * as VS Code's sidebar does. `endPanelDrag` keeps the result.
 */
export function dragPanel(width: number) {
  useNav.setState(
    width < PANEL_COLLAPSE
      ? { panelCollapsed: true }
      : { panelCollapsed: false, panelWidth: Math.min(PANEL_MAX, Math.max(PANEL_MIN, width)) },
  );
}

/**
 * Keeps where a drag of the panel's edge left it. A panel dragged shut opens
 * again at `widthBefore`, the width it had when the drag began, not the
 * narrowest one it passed on the way.
 */
export function endPanelDrag(widthBefore: number) {
  if (useNav.getState().panelCollapsed) useNav.setState({ panelWidth: widthBefore });
  const { panelCollapsed, panelWidth } = useNav.getState();
  savedCollapsed.save(panelCollapsed);
  savedWidth.save(panelWidth);
}
