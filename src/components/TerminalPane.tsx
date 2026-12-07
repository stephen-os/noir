import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";
import "@/assets/terminal.css";
import { noirTerminalOptions } from "@/lib/terminalTheme";
import { logError } from "@/lib/logError";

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

interface TerminalDataPayload {
  id: string;
  data: string; // base64-encoded raw PTY bytes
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
    try {
      fit.fit();
    } catch {
      /* container not yet sized */
    }
    termRef.current = term;
    fitRef.current = fit;

    // Clipboard: Ctrl/Cmd+Shift+C copies the selection, Ctrl/Cmd+Shift+V pastes.
    // (Plain Ctrl+C is left alone so it still sends SIGINT to the process.)
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.shiftKey) {
        const k = e.key.toLowerCase();
        if (k === "c") {
          const sel = term.getSelection();
          if (sel) {
            navigator.clipboard?.writeText(sel).catch(() => {});
            return false;
          }
        }
        if (k === "v") {
          navigator.clipboard
            ?.readText?.()
            .then((t) => {
              if (t) invoke("terminal_write", { id, data: t }).catch(() => {});
            })
            .catch(() => {});
          return false;
        }
      }
      return true;
    });

    let unlistenData: UnlistenFn | undefined;
    let unlistenExit: UnlistenFn | undefined;
    let disposed = false;

    (async () => {
      unlistenData = await listen<TerminalDataPayload>("terminal:data", (ev) => {
        if (ev.payload.id === id) term.write(b64ToBytes(ev.payload.data));
      });
      unlistenExit = await listen<{ id: string }>("terminal:exit", (ev) => {
        if (ev.payload.id === id) {
          term.write("\r\n\x1b[90m[process exited]\x1b[0m\r\n");
          onExit?.();
        }
      });
      if (disposed) return;
      await invoke("terminal_create", {
        id,
        cwd: cwd ?? null,
        command: command ?? null,
        args: args ?? null,
        initCommand: initCommand ?? null,
        noirAgentId: noirAgentId ?? null,
        cols: term.cols,
        rows: term.rows,
      }).catch((e) =>
        term.write(`\r\n\x1b[31mfailed to start terminal: ${e}\x1b[0m\r\n`)
      );
    })();

    const onData = term.onData((data) => {
      invoke("terminal_write", { id, data }).catch(() => {});
    });
    const onResize = term.onResize(({ cols, rows }) => {
      invoke("terminal_resize", { id, rows, cols }).catch(() => {});
    });

    const ro = new ResizeObserver(() => {
      try {
        fit.fit();
      } catch {
        /* ignore */
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      ro.disconnect();
      onData.dispose();
      onResize.dispose();
      unlistenData?.();
      unlistenExit?.();
      invoke("terminal_close", { id }).catch(logError("terminal_close"));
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
      try {
        fitRef.current?.fit();
      } catch {
        /* ignore */
      }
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
