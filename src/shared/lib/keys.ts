/** Ctrl+F, which opens noir's own search (and never WebView2's find bar). */
export function isFindKey(e: KeyboardEvent): boolean {
  return e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f";
}
