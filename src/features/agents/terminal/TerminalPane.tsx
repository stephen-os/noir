import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import "@/assets/terminal.css";
import { noirTerminalOptions } from "@/shared/theme/terminalTheme";
import { logError } from "@/shared/lib/logError";
import { createChannel, ipc, type TerminalEvent } from "@/platform/ipc";
import { clipboardShortcut } from "./clipboard";

interface TerminalPaneProps {
  /** Stable backend PTY id. Generated if omitted. Pass it to address the PTY (e.g. to inject text). */
  id?: string;
  /** Working directory for the spawned process. */
  cwd?: string;
  /** Program to run; defaults to the platform shell when omitted. */
  command?: string;
  args?: string[];
  /** A command typed into the shell after launch (e.g. "claude"); on exit you return to the shell. */
  initCommand?: string;
  /** noir agent card id, tagged onto the PTY so Claude Code hooks map back to this card. */
  noirAgentId?: string;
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
  initCommand,
  noirAgentId,
  visible,
  onExit,
}: TerminalPaneProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const idRef = useRef<string>(id ?? crypto.randomUUID());

  useEffect(() => {
    const id = idRef.current;
    const container = containerRef.current;
    if (!container) return;

    const term = new Terminal(noirTerminalOptions);
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    fitIfShown(fit, container);
    termRef.current = term;
    fitRef.current = fit;

    // Ctrl+Shift+C copies the selection (with nothing selected it goes to the
    // terminal), Ctrl+Shift+V pastes. Returning false keeps xterm from handling it.
    term.attachCustomKeyEventHandler((e) => {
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
          init_command: initCommand ?? null,
          noir_agent_id: noirAgentId ?? null,
          cols: term.cols,
          rows: term.rows,
        },
        channel,
      )
      .catch((e) => term.write(`\r\n\x1b[31mfailed to start terminal: ${e}\x1b[0m\r\n`));

    const onData = term.onData((data) => {
      ipc.terminalWrite(id, data).catch(() => {});
    });
    const onResize = term.onResize(({ cols, rows }) => {
      ipc.terminalResize(id, rows, cols).catch(() => {});
    });

    const ro = new ResizeObserver(() => fitIfShown(fit, container));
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

  // Refit + focus when this pane becomes visible.
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => {
      if (fitRef.current && containerRef.current) fitIfShown(fitRef.current, containerRef.current);
      termRef.current?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [visible]);

  return (
    <div
      ref={containerRef}
      className="noir-term"
      style={{ width: "100%", height: "100%", display: visible ? "block" : "none" }}
    />
  );
}
