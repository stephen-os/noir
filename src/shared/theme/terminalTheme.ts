import type { ITheme } from "@xterm/xterm";

/**
 * Terminal theme. Only the background is set, so the terminal sits flush in the
 * card; text, cursor, selection and the 16 ANSI colors are left to xterm's
 * defaults so noir doesn't change how programs (e.g. Claude Code) color their
 * output. The old noir palette is kept commented out below.
 */
export const noirTerminalTheme: ITheme = {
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

export const noirTerminalOptions = {
  fontFamily:
    '"JetBrains Mono", "Cascadia Code", "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  fontSize: 13,
  lineHeight: 1.3,
  letterSpacing: 0,
  cursorBlink: true,
  cursorStyle: "bar" as const,
  allowProposedApi: true,
  scrollback: 5000,
  theme: noirTerminalTheme,
};
