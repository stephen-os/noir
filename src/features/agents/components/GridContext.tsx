import { createContext, useContext } from "react";
import type { FullTerminalText } from "@/shared/theme/terminalTheme";
import type { Card } from "../model";

/** What the grid's tiles share: where each card's body is, the screenshot flow, highlighting, text. */
export interface Grid {
  /** A tile reports the element its terminal moves into, and null once it unmounts. */
  setTileNode: (key: string, el: HTMLElement | null) => void;
  snip: (card: Card) => void;
  snippingKey: string | null;
  /** Opens a card's conversation in Threads, to trim it (#32). */
  trim: (card: Card) => void;
  /** Whether cards show needs-you and your-turn (the "Highlight the card" preference). */
  highlight: boolean;
  /** How cards draw their text (Preferences › Terminal), unless one is zoomed. */
  text: FullTerminalText;
}

export const GridContext = createContext<Grid | null>(null);

export function useGrid(): Grid {
  const grid = useContext(GridContext);
  if (!grid) throw new Error("useGrid outside AgentGrid");
  return grid;
}
