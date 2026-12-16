import { createContext, useContext } from "react";

/**
 * The search term, given only to the row of the search result you're on, so
 * the collapsed widgets in that row that hold it can open. Empty elsewhere.
 */
export const RevealContext = createContext("");

/** Whether a collapsed widget should open because the current search result's term is in `text`. */
export function useRevealed(text: string | undefined): boolean {
  const term = useContext(RevealContext);
  return term !== "" && !!text && text.toLowerCase().includes(term.toLowerCase());
}
