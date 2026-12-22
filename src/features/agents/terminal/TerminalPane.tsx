import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import "@/assets/terminal.css";
import { noirTerminalOptions, type TerminalTextOptions } from "@/shared/theme/terminalTheme";
import { logError } from "@/shared/lib/logError";
import { createChannel, ipc, type TerminalEvent } from "@/platform/ipc";
import { onFileDrag } from "@/platform/window";
import { openUrl } from "@/platform/shell";
import { dropText } from "../model";
import { clipboardShortcut } from "./clipboard";

interface TerminalPaneProps {
  /** Stable backend PTY id. Generated if omitted. Pass it to address the PTY (e.g. to inject text). */
  id?: string;
  /** Working directory for the spawned process. */
  cwd?: string;
  /** Program to run; defaults to the platform shell when omitted. */
  command?: string;
  args?: string[];
  /** Starts claude in this session once the shell is up; on exit you return to the shell. */
  claudeSession?: string;
  /** noir agent card id, tagged onto the PTY so Claude Code hooks map back to this card. */
  noirAgentId?: string;
  /** How it draws its text; a change re-fits the terminal, so the program redraws. */
  textOptions: TerminalTextOptions;
  /** Ctrl+wheel over the terminal: one step larger (1) or smaller (-1). */
  onZoom?: (step: 1 | -1) => void;
  /** Ctrl+0 in the terminal. */
  onZoomReset?: () => void;
  /** `claudeSession` couldn't be resumed: it isn't on disk any more, so a new one started. */
  onConversationGone?: () => void;
  /** Whether this pane is the active/visible one. Hidden panes stay alive. */
  visible: boolean;
  onExit?: () => void;
}

/**
 * Fits the terminal to its container, unless the container is hidden (`display: none`
 * on it or an ancestor, e.g. another view is showing). FitAddon would then read the
 * container's `100%` as 100px and shrink the PTY to a few columns.
 */
function fitIfShown(fit: FitAddon, container: HTMLElement) {
  if (!container.offsetWidth || !container.offsetHeight) return;
  try {
    fit.fit();
  } catch {
    /* not measurable yet */
  }
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/**
 * A single xterm.js terminal bound to a backend PTY. The PTY stays alive as long
 * as the component is mounted, so inactive terminals keep running in the
 * background (hidden via CSS rather than unmounted).
 */
export function TerminalPane({
  id,
  cwd,
  command,
  args,
  claudeSession,
  noirAgentId,
  textOptions,
  onZoom,
  onZoomReset,
  onConversationGone,
  visible,
  onExit,
}: TerminalPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const idRef = useRef<string>(id ?? crypto.randomUUID());
  // The terminal is made once; its handlers reach the latest callbacks through this.
  const zoomRef = useRef({ onZoom, onZoomReset });
  useEffect(() => {
    zoomRef.current = { onZoom, onZoomReset };
  });
  // The text options to draw with, and the function that applies them.
  const textRef = useRef(textOptions);
  const showTextRef = useRef(() => {});

  useEffect(() => {
    const id = idRef.current;
    const container = containerRef.current;
    if (!container) return;

    // Ctrl+click opens a link in the browser, as in VS Code; a plain click still
    // selects. The addon finds plain URLs, linkHandler takes OSC 8 links (Claude Code's).
    const openLink = (event: MouseEvent, uri: string) => {
      if (event.ctrlKey) openUrl(uri).catch(logError("open link"));
    };
    const term = new Terminal({
      ...noirTerminalOptions,
      ...textOptions,
      linkHandler: { activate: openLink },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(new WebLinksAddon(openLink));
    term.open(container);
    fitIfShown(fit, container);
    termRef.current = term;
    fitRef.current = fit;

    // Draws with the latest text options and fits to the box, only while shown: a
    // hidden terminal can't measure its characters, so it would fit to the old size.
    const showText = () => {
      if (!container.offsetWidth || !container.offsetHeight) return;
      const text = textRef.current;
      term.options.fontFamily = text.fontFamily;
      term.options.fontSize = text.fontSize;
      term.options.lineHeight = text.lineHeight;
      term.options.fontWeight = text.fontWeight;
      fitIfShown(fit, container);
    };
    showTextRef.current = showText;

    // Ctrl+wheel zooms the text instead of scrolling.
    term.attachCustomWheelEventHandler((e) => {
      if (!e.ctrlKey) return true;
      e.preventDefault();
      if (e.deltaY !== 0) zoomRef.current.onZoom?.(e.deltaY < 0 ? 1 : -1);
      return false;
    });

    // Ctrl+0 puts the text size back. Ctrl+Shift+C copies the selection (with
    // nothing selected it goes to the terminal), Ctrl+Shift+V pastes. Returning
    // false keeps xterm from handling the key.
    term.attachCustomKeyEventHandler((e) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "0") {
        if (e.type === "keydown") zoomRef.current.onZoomReset?.();
        return false;
      }
      const shortcut = clipboardShortcut(e);
      if (shortcut === "copy") {
        const selection = term.getSelection();
        if (!selection) return true;
        navigator.clipboard?.writeText(selection).catch(logError("copy"));
        return false;
      }
      if (shortcut === "paste") {
        // WebView2 also treats Ctrl+Shift+V as "paste as plain text" and fires a
        // paste event into xterm's textarea, which would paste the text twice.
        // term.paste() adds bracketed paste and turns CRLF into CR, as a normal
        // paste does, so a multi-line paste isn't submitted line by line.
        e.preventDefault();
        navigator.clipboard
          ?.readText?.()
          .then((text) => text && term.paste(text))
          .catch(logError("paste"));
        return false;
      }
      return true;
    });

    // The PTY sends its output and its exit only to this pane, over this channel.
    let disposed = false;
    const channel = createChannel<TerminalEvent>((event) => {
      if (disposed) return;
      if (event.kind === "data") {
        term.write(b64ToBytes(event.data));
      } else {
        term.write("\r\n\x1b[90m[process exited]\x1b[0m\r\n");
        onExit?.();
      }
    });
    ipc
      .terminalCreate(
        id,
        {
          cwd: cwd ?? null,
          command: command ?? null,
          args: args ?? null,
          claude_session: claudeSession ?? null,
          noir_agent_id: noirAgentId ?? null,
          cols: term.cols,
          rows: term.rows,
        },
        channel,
      )
      .then((resumed) => {
        if (resumed === false) onConversationGone?.();
      })
      .catch((e) => term.write(`\r\n\x1b[31mfailed to start terminal: ${e}\x1b[0m\r\n`));

    const onData = term.onData((data) => {
      ipc.terminalWrite(id, data).catch(() => {});
    });
    const onResize = term.onResize(({ cols, rows }) => {
      ipc.terminalResize(id, rows, cols).catch(() => {});
    });

    // Also when it's shown again, after the text changed while it was hidden.
    const ro = new ResizeObserver(showText);
    ro.observe(container);

    return () => {
      disposed = true;
      ro.disconnect();
      onData.dispose();
      onResize.dispose();
      ipc.terminalClose(id).catch(logError("terminal_close"));
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { fontFamily, fontSize, lineHeight, fontWeight } = textOptions;
  useEffect(() => {
    textRef.current = { fontFamily, fontSize, lineHeight, fontWeight };
    showTextRef.current();
  }, [fontFamily, fontSize, lineHeight, fontWeight]);

  // Refit + focus when this pane becomes visible.
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      if (fitRef.current && containerRef.current) fitIfShown(fitRef.current, containerRef.current);
      termRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [visible]);

  // Files dragged from outside: the terminal under the pointer lights up, and a drop
  // pastes their paths. The topmost element counts, so a card under the fullscreen
  // one or another view never takes the drop.
  const [dropping, setDropping] = useState(false);
  useEffect(
    () =>
      onFileDrag((drag) => {
        const container = containerRef.current;
        const term = termRef.current;
        const under = drag.kind === "leave" ? null : document.elementFromPoint(drag.x, drag.y);
        const here = !!container && !!under && container.contains(under);
        setDropping(here && drag.kind === "over");
        if (here && term && drag.kind === "drop") {
          term.paste(dropText(drag.paths));
          term.focus();
        }
      }),
    [],
  );

  return (
    <div
      ref={containerRef}
      className="noir-term"
      data-drop-target={dropping || undefined}
      style={{ width: "100%", height: "100%", display: visible ? "block" : "none" }}
    />
  );
}
