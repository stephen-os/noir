import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Plus, X, Bot, Camera, Maximize2, Minimize2, FolderOpen } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Mosaic, MosaicWindow, useMosaicWindow, type MosaicPath } from "react-mosaic-component";
import "react-mosaic-component/react-mosaic-component.css";
import "@/assets/mosaic-noir.css";
import { TerminalPane } from "./TerminalPane";
import { reconcileTree, type Tree } from "@/features/agents/layout";
import { onAgentRequest } from "@/features/agents";
import { StatusDot, type AgentStatus } from "@/shared/components/StatusDot";
import type { Activity } from "@/platform/ipc";
import { api } from "@/lib/api";
import { useNotificationPrefs } from "@/features/app-settings";
import { logError } from "@/shared/lib/logError";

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
  /** "terminal": a plain shell that starts without `claude`. */
  kind?: "terminal";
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

function loadAgents(): Agent[] {
  try {
    const raw = localStorage.getItem("noir:agents");
    if (raw) return JSON.parse(raw) as Agent[];
  } catch {
    /* ignore */
  }
  return [];
}

function loadTree(agents: Agent[]): Tree | null {
  try {
    const raw = localStorage.getItem("noir:mosaic");
    if (raw) return JSON.parse(raw) as Tree;
  } catch {
    /* ignore */
  }
  return reconcileTree(
    null,
    agents.map((a) => a.key),
  );
}

// ── Shared state the per-window chrome reads by agent key ─────────────────────

interface Ctx {
  agents: Agent[];
  activity: Record<string, Activity>;
  cardHighlight: boolean;
  snippingKey: string | null;
  fullscreenKey: string | null;
  rename: (key: string, name: string) => void;
  remove: (key: string) => void;
  snip: (agent: Agent) => void;
  toggleFullscreen: (key: string) => void;
  setTileNode: (key: string, el: HTMLElement) => void;
}

const AgentCtx = createContext<Ctx | null>(null);
const useAgentCtx = (): Ctx => {
  const c = useContext(AgentCtx);
  if (!c) throw new Error("AgentCtx not provided");
  return c;
};

/** A card's state: blocked on you or your turn (when card highlighting is on), else active. */
function cardStatus(activity: Activity | undefined, highlight: boolean): AgentStatus {
  if (highlight && activity === "needs-you") return "needs-you";
  if (highlight && activity === "your-turn") return "your-turn";
  return "active";
}

/** The words beside a card's name when it waits for you. */
function CardMarker({ status }: { status: AgentStatus }) {
  if (status === "needs-you") {
    return <span className="text-[10px] text-warning shrink-0">needs you</span>;
  }
  if (status === "your-turn") {
    return <span className="text-[10px] text-info shrink-0">your turn</span>;
  }
  return null;
}

/**
 * A window's title bar: status dot + name on the left, controls on the right.
 * MosaicWindow wraps this whole element as the drag source, so the entire bar
 * is the handle. Buttons stop propagation so clicks don't start a drag.
 */
function AgentHeader({ agentKey }: { agentKey: string }) {
  const { agents, activity, cardHighlight, rename } = useAgentCtx();
  const { mosaicWindowActions } = useMosaicWindow();
  const agent = agents.find((a) => a.key === agentKey);
  const [editing, setEditing] = useState(false);
  if (!agent) return <div className="h-7 flex-1" />;

  const status = cardStatus(activity[agent.id], cardHighlight);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  // react-dnd requires a NATIVE element as the drag source; we connect this
  // <div> directly (a composite component element is rejected). A lone window
  // (root path) has nowhere to dock, so it isn't made draggable.
  const draggable = mosaicWindowActions.getPath().length > 0;

  const bar = (
    <div
      data-card-status={status}
      className={`flex items-center h-7 flex-1 min-w-0 bg-background border-b border-border/50 text-muted-foreground ${
        draggable ? "cursor-move" : ""
      }`}
    >
      <div className="flex-1 min-w-0 flex items-center gap-2 px-2">
        <StatusDot status={status} />
        {editing ? (
          <input
            autoFocus
            defaultValue={agent.name}
            onPointerDown={stop}
            onMouseDown={stop}
            onClick={stop}
            onBlur={(e) => {
              rename(agentKey, e.target.value.trim() || agent.name);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditing(false);
            }}
            className="min-w-0 flex-1 bg-transparent border-b border-primary/50 text-xs font-medium outline-none"
          />
        ) : (
          <span
            onDoubleClick={() => setEditing(true)}
            className="min-w-0 truncate text-xs font-medium cursor-text"
            title={agent.name}
          >
            {agent.name}
          </span>
        )}
        <CardMarker status={status} />
      </div>
      <CardControls agent={agent} closable />
    </div>
  );

  return draggable ? (mosaicWindowActions.connectDragSource(bar) ?? bar) : bar;
}

/**
 * A card's buttons: screenshot, fullscreen/restore and, unless `closable` is
 * false (the fullscreen header), close. Clicks don't reach the drag handle.
 */
function CardControls({ agent, closable }: { agent: Agent; closable: boolean }) {
  const { snippingKey, fullscreenKey, remove, snip, toggleFullscreen } = useAgentCtx();
  const maxed = fullscreenKey === agent.key;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <div className="flex items-center gap-1.5 px-2 shrink-0">
      <button
        onPointerDown={stop}
        onClick={(e) => {
          stop(e);
          snip(agent);
        }}
        disabled={snippingKey === agent.key}
        className="hover:text-foreground disabled:opacity-50"
        title="Snip a screenshot into this agent"
      >
        <Camera size={12} />
      </button>
      <button
        onPointerDown={stop}
        onClick={(e) => {
          stop(e);
          toggleFullscreen(agent.key);
        }}
        className="hover:text-foreground"
        title={maxed ? "Restore" : "Fullscreen"}
      >
        {maxed ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
      </button>
      {closable && (
        <button
          onPointerDown={stop}
          onClick={(e) => {
            stop(e);
            remove(agent.key);
          }}
          className="hover:text-red-400"
          title="Close agent"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );
}

/** The window body: a slot the matching terminal's stable container is moved into. */
function TileBody({ agentKey }: { agentKey: string }) {
  const { setTileNode } = useAgentCtx();
  return <div className="h-full w-full" ref={(el) => el && setTileNode(agentKey, el)} />;
}

/**
 * A terminal rendered once into its own stable container div, so React never
 * remounts it and the PTY survives. The container is physically moved (via
 * appendChild) into whichever window body — or the fullscreen overlay —
 * currently hosts this agent as the layout is dragged/retiled/fullscreened.
 */
function TerminalHost({
  agent,
  home,
  container,
  slot,
}: {
  agent: Agent;
  home?: string;
  container: HTMLDivElement;
  slot: HTMLElement | null;
}) {
  useEffect(() => {
    if (slot && container.parentElement !== slot) slot.appendChild(container);
  }, [slot, container]);
  // Detach the container from the DOM when the agent is closed.
  useEffect(() => () => container.remove(), [container]);
  return createPortal(
    <div className="h-full w-full flex flex-col">
      <div className="flex-1 min-h-0">
        <TerminalPane
          id={agent.id}
          noirAgentId={agent.id}
          initCommand={agent.initCommand ?? (agent.kind === "terminal" ? undefined : "claude")}
          cwd={agent.cwd ?? home}
          visible
        />
      </div>
      <div className="px-3 py-1 border-t border-border/40 text-[10px] text-muted-foreground truncate bg-card">
        {baseName(agent.cwd ?? home)} ·{" "}
        {agent.kind === "terminal" && !agent.initCommand ? "terminal" : "claude"}
      </div>
    </div>,
    container,
  );
}

/**
 * Code mode — a free-form tiling field of named Claude Code agents, each a real
 * PTY. Windows split (drag a title bar onto a window's edge), resize (drag the
 * dividers), and fullscreen; every agent is always visible, never tabbed. The
 * layout fills the viewport and is persisted. Terminals live in a stable portal
 * layer so dragging/retiling never restarts a PTY.
 */
export function AgentGrid({
  cwd,
  onPickWorkspace,
}: {
  cwd?: string;
  onPickWorkspace?: () => void;
}) {
  const [agents, setAgents] = useState<Agent[]>(loadAgents);
  const [tree, setTree] = useState<Tree | null>(() => loadTree(agents));
  const [tileNodes, setTileNodes] = useState<Record<string, HTMLElement>>({});
  const [overlayNode, setOverlayNode] = useState<HTMLElement | null>(null);
  const [fullscreenKey, setFullscreenKey] = useState<string | null>(null);
  const [home, setHome] = useState<string | undefined>(undefined);
  const [snippingKey, setSnippingKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [activity, setActivity] = useState<Record<string, Activity>>({});
  const cardHighlight = useNotificationPrefs().card_highlight;
  const counter = useRef(0);
  const agentsRef = useRef<Agent[]>(agents);
  const treeRef = useRef<Tree | null>(tree);
  // One stable, reusable DOM container per agent — the terminal is portaled into
  // it once and it's moved around the layout, so the PTY never restarts.
  const containersRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const getContainer = (key: string): HTMLDivElement => {
    let c = containersRef.current.get(key);
    if (!c) {
      c = document.createElement("div");
      c.style.width = "100%";
      c.style.height = "100%";
      containersRef.current.set(key, c);
    }
    return c;
  };

  useEffect(() => {
    api.getHomeDirectory().then(setHome).catch(logError("getHomeDirectory"));
    counter.current = agents.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyTree = useCallback((next: Tree | null, persist: boolean) => {
    treeRef.current = next;
    setTree(next);
    if (persist) {
      try {
        localStorage.setItem("noir:mosaic", next == null ? "" : JSON.stringify(next));
      } catch {
        /* ignore */
      }
    }
  }, []);

  // Persist agents + register them with the backend (used for notifications).
  useEffect(() => {
    agentsRef.current = agents;
    try {
      localStorage.setItem("noir:agents", JSON.stringify(agents));
    } catch {
      /* ignore */
    }
    invoke("register_agents", {
      agents: agents.map((a) => ({ id: a.id, name: a.name })),
    }).catch(logError("register_agents"));
  }, [agents]);

  // Keep the layout tree's leaves in sync with the open agents.
  useEffect(() => {
    const next = reconcileTree(
      treeRef.current,
      agents.map((a) => a.key),
    );
    if (next !== treeRef.current) applyTree(next, true);
  }, [agents, applyTree]);

  const remove = useCallback((key: string) => {
    setAgents((a) => a.filter((x) => x.key !== key));
    setFullscreenKey((f) => (f === key ? null : f));
  }, []);

  const rename = useCallback((key: string, name: string) => {
    setAgents((a) => a.map((x) => (x.key === key ? { ...x, name } : x)));
  }, []);

  const toggleFullscreen = useCallback(
    (key: string) => setFullscreenKey((f) => (f === key ? null : key)),
    [],
  );

  const setTileNode = useCallback((key: string, el: HTMLElement) => {
    setTileNodes((prev) => (prev[key] === el ? prev : { ...prev, [key]: el }));
  }, []);

  const snip = useCallback(async (agent: Agent) => {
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
  }, []);

  // Listen for what each card is doing (needs you, your turn) and its session.
  useEffect(() => {
    const unAtt = listen<{ agentId: string; activity: Activity }>("agent:activity", (ev) => {
      setActivity((prev) => ({ ...prev, [ev.payload.agentId]: ev.payload.activity }));
    });
    // Record each card's latest session so it reopens there on restart.
    const unSess = listen<{ agentId: string; sessionId: string }>("agent:session", (ev) => {
      const { agentId, sessionId } = ev.payload;
      if (!sessionId) return;
      setAgents((prev) =>
        prev.map((a) =>
          a.id === agentId && a.sessionId !== sessionId
            ? { ...a, sessionId, initCommand: `claude --resume ${sessionId}` }
            : a,
        ),
      );
    });
    return () => {
      unAtt.then((f) => f());
      unSess.then((f) => f());
    };
  }, []);

  // Requests from other views: open a card (double-click a workspace or session),
  // or jump to one by id or session id, which fullscreens it to surface it.
  useEffect(
    () =>
      onAgentRequest((r) => {
        if (r.kind === "focus") {
          const match = agentsRef.current.find(
            (a) =>
              (r.agentId && a.id === r.agentId) || (r.sessionId && a.sessionId === r.sessionId),
          );
          if (match) setFullscreenKey(match.key);
          return !!match;
        }
        counter.current += 1;
        // Always use a generic agent name, never the resumed conversation's title.
        const name = NAMES[counter.current % NAMES.length];
        setAgents((a) => [
          ...a,
          {
            key: crypto.randomUUID(),
            id: crypto.randomUUID(),
            name,
            cwd: r.cwd,
            initCommand: r.initCommand,
          },
        ]);
      }),
    [],
  );

  // A new card in the selected workspace: an agent running `claude`, or a plain terminal.
  const add = (kind?: "terminal") => {
    let name = "Terminal";
    if (!kind) {
      name = NAMES[counter.current % NAMES.length];
      counter.current += 1;
    }
    setAgents((a) => [
      ...a,
      { key: crypto.randomUUID(), id: crypto.randomUUID(), name, cwd, kind },
    ]);
  };

  const ctx = useMemo<Ctx>(
    () => ({
      agents,
      activity,
      cardHighlight,
      snippingKey,
      fullscreenKey,
      rename,
      remove,
      snip,
      toggleFullscreen,
      setTileNode,
    }),
    [
      agents,
      activity,
      cardHighlight,
      snippingKey,
      fullscreenKey,
      rename,
      remove,
      snip,
      toggleFullscreen,
      setTileNode,
    ],
  );

  const renderTile = useCallback(
    (id: string, path: MosaicPath) => (
      <MosaicWindow<string>
        path={path}
        // We connect only the drag handle inside AgentHeader via
        // mosaicWindowActions.connectDragSource. Leaving draggable at its
        // default (true) makes MosaicWindow pass the whole toolbar — our
        // composite <AgentHeader> element — into react-dnd's connectDragSource,
        // which rejects non-native elements ("Only native element nodes…").
        draggable={false}
        title={agentsRef.current.find((a) => a.key === id)?.name ?? id}
        renderToolbar={() => <AgentHeader agentKey={id} />}
      >
        <TileBody agentKey={id} />
      </MosaicWindow>
    ),
    [],
  );

  const fullscreenAgent = fullscreenKey ? agents.find((a) => a.key === fullscreenKey) : undefined;
  const fullscreenStatus = fullscreenAgent
    ? cardStatus(activity[fullscreenAgent.id], cardHighlight)
    : "active";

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
          onClick={() => add("terminal")}
          title="A plain PowerShell card, without claude"
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-white/5 hover:bg-white/10"
        >
          <Plus size={12} /> Terminal
        </button>
        <button
          onClick={() => add()}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs bg-white/5 hover:bg-white/10"
        >
          <Plus size={12} /> Agent
        </button>
      </div>

      <AgentCtx.Provider value={ctx}>
        <div className="relative flex-1 min-h-0">
          {agents.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground gap-3 p-3">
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
                    onClick={() => add()}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-md text-xs bg-white/5 hover:bg-white/10"
                  >
                    <Plus size={13} /> New agent
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              <Mosaic<string>
                className="noir-mosaic"
                value={tree}
                onChange={(n) => applyTree(n, false)}
                onRelease={(n) => applyTree(n, true)}
                renderTile={renderTile}
                resize={{ minimumPaneSizePercentage: 10 }}
                zeroStateView={<div />}
              />
              {/* Persistent terminal layer: each terminal is portaled into its
                  window body, or the overlay when fullscreened. */}
              {agents.map((a) => (
                <TerminalHost
                  key={a.key}
                  agent={a}
                  home={home}
                  container={getContainer(a.key)}
                  slot={fullscreenKey === a.key ? overlayNode : (tileNodes[a.key] ?? null)}
                />
              ))}
              {fullscreenAgent && (
                <div
                  className={`absolute inset-0 z-30 bg-background flex flex-col ${
                    fullscreenStatus === "needs-you" ? "noir-card-needs-you" : ""
                  }`}
                >
                  <div className="flex items-center h-7 bg-background/40 border-b border-border/50 text-muted-foreground shrink-0">
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-2">
                      <StatusDot status={fullscreenStatus} />
                      <span className="min-w-0 truncate text-xs font-medium text-foreground">
                        {fullscreenAgent.name}
                      </span>
                      <CardMarker status={fullscreenStatus} />
                    </div>
                    <CardControls agent={fullscreenAgent} closable={false} />
                  </div>
                  <div className="flex-1 min-h-0" ref={setOverlayNode} />
                </div>
              )}
            </>
          )}
        </div>
      </AgentCtx.Provider>
    </div>
  );
}
