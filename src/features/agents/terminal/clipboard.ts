/** The keys a terminal key event carries. */
interface Keys {
  type: string;
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/**
 * The clipboard shortcut a key press is, if any: Ctrl+Shift+C copies,
 * Ctrl+Shift+V pastes. Plain Ctrl+C isn't one, so it still interrupts the process.
 */
export function clipboardShortcut(e: Keys): "copy" | "paste" | null {
  if (e.type !== "keydown" || !(e.ctrlKey || e.metaKey) || !e.shiftKey) return null;
  const key = e.key.toLowerCase();
  if (key === "c") return "copy";
  if (key === "v") return "paste";
  return null;
}
