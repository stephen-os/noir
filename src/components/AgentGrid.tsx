import { useEffect, useRef, useState } from "react";
import { Plus, X, Bot, Camera, Maximize2, Minimize2, FolderOpen } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { TerminalPane } from "./TerminalPane";
import { api } from "@/lib/api";
import { getPrefs } from "@/lib/noirPrefs";
import { logError } from "@/lib/logError";

interface Agent {
  key: string;
  /** backend PTY id */
  id: string;
  name: string;
  cwd?: string;
  /** command typed into the shell on launch (default "claude") */
  initCommand?: string;
  /** latest Claude session id (from hooks) — used to resume on restart */
  sessionId?: string;
}

const NAMES = [
  "Matthew",
  "John",
  "Cynthia",
  "Andy",
  "Sarah",
  "David",
  "Nina",
  "Leo",
  "Mara",
  "Omar",
];

function baseName(p?: string): string {
  if (!p) return "~";
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

/**
 * Code mode — a grid of named Claude Code agents, each running `claude` in a
 * real PTY. Cards can be renamed (double-click), maximized, and closed. The
 * focused card is highlighted; Snip captures a region screenshot and types its
 * path into the focused agent. All cards stay mounted so hidden/maximized
 * siblings keep running.
 */
export function AgentGrid({
  cwd,
  onPickWorkspace,
}: {
  cwd?: string;
  onPickWorkspace?: () => void;
}) {
  const [agents, setAgents] = useState<Agent[]>(() => {
    try {
      const raw = localStorage.getItem("noir:agents");
      if (raw) return JSON.parse(raw) as Agent[];
    } catch {
      /* ignore */
    }
    return [];
  });
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [maximizedKey, setMaximizedKey] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [home, setHome] = useState<string | undefined>(undefined);
  const [snippingKey, setSnippingKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [attention, setAttention] = useState<Record<string, boolean>>({});
  const [cardHighlight, setCardHighlight] = useState(getPrefs().cardHighlight);
  const counter = useRef(0);
  // Latest agents, for event handlers that must not re-subscribe on every change.
  const agentsRef = useRef<Agent[]>(agents);

  useEffect(() => {
    api.getHomeDirectory().then(setHome).catch(logError("getHomeDirectory"));
    counter.current = agents.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the open agents so they come back on restart.
  useEffect(() => {
    agentsRef.current = agents;
    try {
      localStorage.setItem("noir:agents", JSON.stringify(agents));
    } catch {
      /* ignore */
    }
  }, [agents]);

  // Register agent names with the backend (used for notifications).
  useEffect(() => {
    invoke("register_agents", {
      agents: agents.map((a) => ({ id: a.id, name: a.name })),
    }).catch(logError("register_agents"));
  }, [agents]);

  // Listen for per-agent needs-you signals, session links, card-highlight pref
  // changes, and jump-to-agent requests.
  useEffect(() => {
    const unAtt = listen<{ agentId: string; needs: boolean }>("agent:attention", (ev) => {
      setAttention((prev) => ({ ...prev, [ev.payload.agentId]: ev.payload.needs }));
    });
    // Record each card's latest session so it reopens there on restart.
    const unSess = listen<{ agentId: string; sessionId: string }>("agent:session", (ev) => {
      const { agentId, sessionId } = ev.payload;
      if (!sessionId) return;
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agentId && a.sessionId !== sessionId
            ? { ...a, sessionId, initCommand: `claude --resume ${sessionId}` }
            : a
        )
      );
    });
    const onPrefs = () => setCardHighlight(getPrefs().cardHighlight);
    window.addEventListener("noir:prefs", onPrefs);
    // Jump to a card by agent id or session id: focus + maximize it.
    const onFocus = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const match = agentsRef.current.find(
        (a) => (d.agentId && a.id === d.agentId) || (d.sessionId && a.sessionId === d.sessionId)
      );
      if (match) {
        setFocusedKey(match.key);
        setMaximizedKey(match.key);
      }
    };
    window.addEventListener("noir:focus-agent", onFocus as EventListener);
    return () => {
      unAtt.then((f) => f());
      unSess.then((f) => f());
      window.removeEventListener("noir:prefs", onPrefs);
      window.removeEventListener("noir:focus-agent", onFocus as EventListener);
    };
  }, []);

  // Open a terminal on request (double-click a workspace/session in the sidebar).
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      counter.current += 1;
      const name = d.name || NAMES[counter.current % NAMES.length];
      const key = crypto.randomUUID();
      const id = crypto.randomUUID();
      setAgents((a) => [...a, { key, id, name, cwd: d.cwd, initCommand: d.initCommand }]);
      setFocusedKey(key);
    };
    window.addEventListener("noir:open-agent", onOpen as EventListener);
    return () => window.removeEventListener("noir:open-agent", onOpen as EventListener);
  }, []);

  const add = () => {
    const name = NAMES[counter.current % NAMES.length];
    counter.current += 1;
    const key = crypto.randomUUID();
    const id = crypto.randomUUID();
    setAgents((a) => [...a, { key, id, name, cwd }]);
    setFocusedKey(key);
  };

  const remove = (key: string) =>
    setAgents((a) => {
      const next = a.filter((x) => x.key !== key);
      setFocusedKey((c) => (c === key ? next[next.length - 1]?.key ?? null : c));
      setMaximizedKey((m) => (m === key ? null : m));
      return next;
    });

  const rename = (key: string, name: string) =>
    setAgents((a) => a.map((x) => (x.key === key ? { ...x, name } : x)));

  const snip = async (agent: Agent) => {
    setSnippingKey(agent.key);
    setNote(`Snipping for ${agent.name}…`);
    try {
      const path = await invoke<string>("capture_snip");
      await invoke("terminal_write", { id: agent.id, data: `${path} ` });
      setNote(`Inserted screenshot into ${agent.name}`);
    } catch (e) {
      setNote(typeof e === "string" ? e : "Snip cancelled");
    } finally {
      setSnippingKey(null);
      setTimeout(() => setNote(null), 3000);
    }
  };

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/50">
        <span className="text-xs text-muted-foreground truncate">
          {agents.length} agent{agents.length === 1 ? "" : "s"}
          {cwd ? ` · ${baseName(cwd)}` : ""}
        </span>
        {note && <span className="text-xs text-primary/80 truncate">· {note}</span>}
        <div className="flex-1" />
        <button
          onClick={add}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-white/5 hover:bg-white/10"
        >
          <Plus size={12} /> Agent
        </button>
      </div>

      <div className="flex-1 overflow-auto p-3">
        {agents.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-3">
            <Bot size={28} className="opacity-50" />
            {!cwd ? (
              <>
                <div className="text-sm">Pick a project folder to start.</div>
                <button
                  onClick={() => onPickWorkspace?.()}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs bg-white/5 hover:bg-white/10"
                >
                  <FolderOpen size={13} /> Open folder
                </button>
              </>
            ) : (
              <>
                <div className="text-sm">No agents yet in {baseName(cwd)}.</div>
                <button
                  onClick={add}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs bg-white/5 hover:bg-white/10"
                >
                  <Plus size={13} /> New agent
                </button>
              </>
            )}
          </div>
        ) : (
          <div
            className={maximizedKey ? "h-full" : "grid gap-3"}
            style={
              maximizedKey
                ? undefined
                : {
                    gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
                    gridAutoRows: "minmax(280px, 1fr)",
                  }
            }
          >
            {agents.map((a) => {
              const focused = a.key === focusedKey;
              const shown = !maximizedKey || maximizedKey === a.key;
              const mode = maximizedKey ? (shown ? "h-full" : "hidden") : "";
              const needsYou = cardHighlight && !!attention[a.id];
              return (
                <div
                  key={a.key}
                  onPointerDown={() => setFocusedKey(a.key)}
                  className={`${mode} flex flex-col rounded-lg border bg-card overflow-hidden ${
                    needsYou
                      ? "border-amber-500/70"
                      : focused
                      ? "border-primary/60"
                      : "border-border/60"
                  }`}
                >
                  <div className="flex items-center justify-between px-3 py-2 border-b border-border/50 bg-background/40">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 rounded-full animate-pulse ${
                          needsYou ? "bg-amber-500" : "bg-green-500"
                        }`}
                      />
                      {editingKey === a.key ? (
                        <input
                          autoFocus
                          defaultValue={a.name}
                          onBlur={(e) => {
                            rename(a.key, e.target.value.trim() || a.name);
                            setEditingKey(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                            if (e.key === "Escape") setEditingKey(null);
                          }}
                          className="bg-transparent border-b border-primary/50 text-xs font-medium outline-none w-28"
                        />
                      ) : (
                        <span
                          onDoubleClick={() => setEditingKey(a.key)}
                          className="text-xs font-medium truncate cursor-text"
                          title="Double-click to rename"
                        >
                          {a.name}
                        </span>
                      )}
                      {needsYou && (
                        <span className="text-[10px] text-amber-400 shrink-0">needs you</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          snip(a);
                        }}
                        disabled={snippingKey === a.key}
                        className="hover:text-foreground disabled:opacity-50"
                        title="Snip a screenshot into this agent"
                      >
                        <Camera size={12} />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setMaximizedKey((m) => (m === a.key ? null : a.key));
                        }}
                        className="hover:text-foreground"
                        title={maximizedKey === a.key ? "Restore" : "Maximize"}
                      >
                        {maximizedKey === a.key ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          remove(a.key);
                        }}
                        className="hover:text-red-400"
                        title="Close agent"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0">
                    <TerminalPane
                      id={a.id}
                      noirAgentId={a.id}
                      initCommand={a.initCommand ?? "claude"}
                      cwd={a.cwd ?? home}
                      visible={shown}
                    />
                  </div>
                  <div className="px-3 py-1 border-t border-border/40 text-[10px] text-muted-foreground truncate">
                    {baseName(a.cwd ?? home)} · claude
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
