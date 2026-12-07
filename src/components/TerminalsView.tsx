import { Fragment, useEffect, useRef, useState } from "react";
import { Plus, X, SquareTerminal, Bot, ArrowLeft, Columns2, Rows2 } from "lucide-react";
import { PanelGroup, Panel, PanelResizeHandle } from "react-resizable-panels";
import { TerminalPane } from "./TerminalPane";
import { api } from "@/lib/api";

interface TermTab {
  key: string;
  title: string;
  command?: string;
  args?: string[];
  cwd?: string;
}

interface TerminalsViewProps {
  onBack: () => void;
}

/**
 * Terminals workspace: every open terminal is visible at once in a resizable
 * split layout (drag the dividers). Toggle between side-by-side and stacked.
 * Terminals stay alive when you add/close/resize others.
 */
export function TerminalsView({ onBack }: TerminalsViewProps) {
  const [tabs, setTabs] = useState<TermTab[]>([]);
  const [direction, setDirection] = useState<"horizontal" | "vertical">("horizontal");
  const [home, setHome] = useState<string | undefined>(undefined);
  const counter = useRef(0);

  useEffect(() => {
    api.getHomeDirectory().then(setHome).catch(() => setHome("."));
  }, []);

  const addTerminal = (command?: string, title?: string) => {
    counter.current += 1;
    const key = crypto.randomUUID();
    setTabs((prev) => [
      ...prev,
      { key, title: title ?? `Terminal ${counter.current}`, command, cwd: home },
    ]);
  };

  const closeTerminal = (key: string) => setTabs((prev) => prev.filter((t) => t.key !== key));

  useEffect(() => {
    if (home !== undefined && tabs.length === 0) addTerminal(undefined, "Terminal 1");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [home]);

  const handleClass =
    direction === "horizontal"
      ? "w-1.5 bg-border/30 hover:bg-primary/60 transition-colors"
      : "h-1.5 bg-border/30 hover:bg-primary/60 transition-colors";

  return (
    <div className="h-full flex flex-col bg-[#0b0b0e]">
      {/* Header */}
      <div className="flex items-center gap-1 px-2 py-1 border-b border-border/50 bg-background/60">
        <button
          onClick={onBack}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50"
          title="Back"
        >
          <ArrowLeft size={14} />
        </button>
        <div className="w-px h-5 bg-border/50 mx-1" />
        <span className="text-xs text-muted-foreground">
          {tabs.length} terminal{tabs.length === 1 ? "" : "s"}
        </span>
        <div className="flex-1" />
        <button
          onClick={() => setDirection((d) => (d === "horizontal" ? "vertical" : "horizontal"))}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50"
          title={
            direction === "horizontal"
              ? "Switch to stacked (rows)"
              : "Switch to side-by-side (columns)"
          }
        >
          {direction === "horizontal" ? <Columns2 size={13} /> : <Rows2 size={13} />}
        </button>
        <div className="w-px h-5 bg-border/50 mx-1" />
        <button
          onClick={() => addTerminal("claude", `claude ${counter.current + 1}`)}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50"
          title="New Claude agent terminal"
        >
          <Bot size={12} /> Claude
        </button>
        <button
          onClick={() => addTerminal(undefined)}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50"
          title="New shell terminal"
        >
          <Plus size={12} /> Shell
        </button>
      </div>

      {/* Resizable split panes — all terminals visible at once */}
      <div className="flex-1 overflow-hidden">
        {tabs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
            No terminals open.
          </div>
        ) : (
          <PanelGroup direction={direction} className="h-full w-full">
            {tabs.map((t, i) => (
              <Fragment key={t.key}>
                {i > 0 && <PanelResizeHandle className={handleClass} />}
                <Panel minSize={10} className="flex flex-col overflow-hidden">
                  <div className="flex items-center justify-between px-2 py-1 bg-background/50 border-b border-border/40 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1.5 truncate">
                      {t.command === "claude" ? <Bot size={11} /> : <SquareTerminal size={11} />}
                      {t.title}
                    </span>
                    <button
                      onClick={() => closeTerminal(t.key)}
                      className="hover:text-red-400"
                      title="Close terminal"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div className="flex-1 min-h-0 min-w-0">
                    <TerminalPane cwd={t.cwd} command={t.command} args={t.args} visible />
                  </div>
                </Panel>
              </Fragment>
            ))}
          </PanelGroup>
        )}
      </div>
    </div>
  );
}
