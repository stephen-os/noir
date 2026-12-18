import type { ITheme } from "@xterm/xterm";
import type { FontWeight, LineSpacing, TerminalText } from "@/platform/ipc";

/**
 * Terminal theme. Only the background is set, so the terminal sits flush in the
 * card; text, cursor, selection and the 16 ANSI colors are left to xterm's
 * defaults so noir doesn't change how programs (e.g. Claude Code) color their
 * output. The old noir palette is kept commented out below.
 */
const noirTerminalTheme: ITheme = {
  background: "#0b0b0e",
  /*
  foreground: "#d4d4d8",
  cursor: "#a78bfa",
  cursorAccent: "#0b0b0e",
  selectionBackground: "#3f3f46",
  selectionForeground: "#fafafa",
  black: "#18181b",
  red: "#f87171",
  green: "#4ade80",
  yellow: "#fbbf24",
  blue: "#60a5fa",
  magenta: "#c084fc",
  cyan: "#22d3ee",
  white: "#d4d4d8",
  brightBlack: "#52525b",
  brightRed: "#fca5a5",
  brightGreen: "#86efac",
  brightYellow: "#fde68a",
  brightBlue: "#93c5fd",
  brightMagenta: "#d8b4fe",
  brightCyan: "#67e8f9",
  brightWhite: "#f4f4f5",
  */
};

/** noir's own monospace fonts, first installed wins; a chosen font goes before them. */
const FONT_STACK =
  '"JetBrains Mono", "Cascadia Code", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

/** The sizes a card's text can take, in pixels. */
export const TEXT_SIZE = { min: 8, max: 32 } as const;

export const clampTextSize = (size: number) =>
  Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, Math.round(size)));

const LINE_HEIGHTS: Record<LineSpacing, number> = { compact: 1.1, normal: 1.3, relaxed: 1.5 };
const FONT_WEIGHTS: Record<FontWeight, "normal" | "500"> = { regular: "normal", medium: "500" };

/** How cards draw their text (Preferences › Terminal), every field filled in. */
export type FullTerminalText = Required<TerminalText>;

export const DEFAULT_TERMINAL_TEXT: FullTerminalText = {
  font: "",
  size: 13,
  spacing: "normal",
  weight: "regular",
};

/** xterm's options for drawing `text`, at `size` when a card is zoomed. */
export function terminalTextOptions(text: FullTerminalText, size = text.size) {
  const font = text.font.replace(/["\\]/g, "").trim();
  return {
    fontFamily: font ? `"${font}", ${FONT_STACK}` : FONT_STACK,
    fontSize: clampTextSize(size),
    lineHeight: LINE_HEIGHTS[text.spacing],
    fontWeight: FONT_WEIGHTS[text.weight],
  };
}

export type TerminalTextOptions = ReturnType<typeof terminalTextOptions>;

export const noirTerminalOptions = {
  ...terminalTextOptions(DEFAULT_TERMINAL_TEXT),
  letterSpacing: 0,
  cursorBlink: true,
  cursorStyle: "bar" as const,
  allowProposedApi: true,
  scrollback: 5000,
  theme: noirTerminalTheme,
};
