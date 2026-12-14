import { createContext, useContext } from "react";
import type { Card } from "../model";

/** What the grid's tiles share: where each card's body is, the screenshot flow, highlighting. */
export interface Grid {
  /** A tile reports the element its terminal moves into, and null once it unmounts. */
  setTileNode: (key: string, el: HTMLElement | null) => void;
  snip: (card: Card) => void;
  snippingKey: string | null;
  /** Whether cards show needs-you and your-turn (the "Highlight the card" preference). */
  highlight: boolean;
}

export const GridContext = createContext<Grid | null>(null);

export function useGrid(): Grid {
  const grid = useContext(GridContext);
  if (!grid) throw new Error("useGrid outside AgentGrid");
  return grid;
}
