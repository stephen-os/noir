import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  noirTerminalOptions,
  terminalTextOptions,
  type FullTerminalText,
} from "@/shared/theme/terminalTheme";

/** A few lines as Claude Code draws them, with its colours. */
const SAMPLE = [
  "\x1b[38;5;174m✻\x1b[0m Welcome to \x1b[1mClaude Code\x1b[0m",
  "",
  "\x1b[2m>\x1b[0m Rename the helper and update its callers",
  "",
  "\x1b[38;5;174m●\x1b[0m Update(src/lib/paths.ts)",
  "  \x1b[2m⎿\x1b[0m  \x1b[32m+ export function baseName(path: string) {\x1b[0m",
  "     \x1b[31m- export function basename(path: string) {\x1b[0m",
  "",
  "\x1b[38;5;174m●\x1b[0m Done: 3 files changed, and the tests pass.",
].join("\r\n");

function fitIfShown(fit: FitAddon, container: HTMLElement) {
  if (!container.offsetWidth || !container.offsetHeight) return;
  try {
    fit.fit();
  } catch {
    /* not measurable yet */
  }
}

/** `text` drawn by a real terminal, as a card would draw it. */
export function TerminalPreview({ text }: { text: FullTerminalText }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<{ term: Terminal; fit: FitAddon } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // No scrollback: when the text is too big for the box, the latest lines show.
    const term = new Terminal({
      ...noirTerminalOptions,
      cursorBlink: false,
      disableStdin: true,
      scrollback: 0,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    termRef.current = { term, fit };
    const ro = new ResizeObserver(() => fitIfShown(fit, container));
    ro.observe(container);
    return () => {
      ro.disconnect();
      term.dispose();
      termRef.current = null;
    };
  }, []);

  const { fontFamily, fontSize, lineHeight, fontWeight } = terminalTextOptions(text);
  useEffect(() => {
    const preview = termRef.current;
    const container = containerRef.current;
    if (!preview || !container) return;
    preview.term.options.fontFamily = fontFamily;
    preview.term.options.fontSize = fontSize;
    preview.term.options.lineHeight = lineHeight;
    preview.term.options.fontWeight = fontWeight;
    // Sized to its box first, then drawn from the top.
    fitIfShown(preview.fit, container);
    preview.term.reset();
    preview.term.write(SAMPLE);
  }, [fontFamily, fontSize, lineHeight, fontWeight]);

  return (
    <div
      className="h-52 p-2 rounded-md border border-border overflow-hidden"
      style={{ background: noirTerminalOptions.theme.background }}
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
