import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  MessageSquare,
  Star,
  Search,
  X,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, type Project, type Session } from "@/lib/api";

interface Props {
  activePath?: string;
  activeSessionId?: string;
  extraWorkspaces?: string[];
  /** project ids hidden from the rail via the Workspaces tab */
  hiddenProjects?: Set<string>;
  onSelect: (p: Project) => void;
  onAddWorkspace: (path: string) => void;
  /** remove a picked (extra) folder from the rail */
  onRemoveWorkspace: (path: string) => void;
  onOpenSession: (s: Session, p: Project) => void;
  /** double-click a workspace → open a terminal there */
  onOpenTerminal: (p: Project) => void;
  /** double-click a conversation → open a terminal resuming it */
  onResumeInTerminal: (s: Session, p: Project) => void;
}

function baseName(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

function synthProject(path: string): Project {
  return { id: path, path, sessions: [], created_at: 0 };
}

function loadSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {
    /* ignore */
  }
  return new Set();
}

type Row = { path: string; isProject: boolean; project?: Project };

/**
 * Contextual left panel for Code and Threads: workspaces (+ picked folders) that
 * expand to their sessions. Single-click = navigate (select workspace / open
 * thread); double-click = open a terminal (in the workspace / resuming the
 * conversation). Rows can be pinned (sort to top), filtered (pinned-only), and
 * removed — picked folders drop from the rail, ~/.claude projects hide from the
 * view (their session history is never touched). The list is live: rows whose
 * folder no longer exists on disk drop off until it comes back.
 */
export function WorkspaceSidebar({
  activePath,
  activeSessionId,
  extraWorkspaces,
  hiddenProjects,
  onSelect,
  onAddWorkspace,
  onRemoveWorkspace,
  onOpenSession,
  onOpenTerminal,
  onResumeInTerminal,
}: Props) {
  const [projects, setProjects] = useState<Project[]>([]);
  /** paths checked and found not to exist on disk (deleted/moved folders) */
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sessions, setSessions] = useState<Record<string, Session[]>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Set<string>>(() => loadSet("noir:pinnedWorkspaces"));
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // Live view: re-read projects every few seconds and on focus (skipped while
  // the window is hidden), so new projects appear and the folder check below
  // re-runs.
  useEffect(() => {
    const refresh = () => {
      if (document.hidden) return;
      api.listProjects().then(setProjects).catch(() => setProjects([]));
    };
    refresh();
    const timer = setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    // Deletes/changes from the Workspaces tab ask the rail to re-read.
    window.addEventListener("noir:projects-changed", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("noir:projects-changed", refresh);
    };
  }, []);

  // Rows whose folder no longer exists drop off; they come back if the folder
  // does. Nothing is deleted (history, pins and picked folders are kept).
  useEffect(() => {
    const paths = [...projects.map((p) => p.path), ...(extraWorkspaces ?? [])];
    let stale = false;
    api
      .existingDirs(paths)
      .then((found) => {
        if (stale) return;
        const ok = new Set(found);
        setMissing(new Set(paths.filter((p) => !ok.has(p))));
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [projects, extraWorkspaces]);

  useEffect(() => {
    try {
      localStorage.setItem("noir:pinnedWorkspaces", JSON.stringify([...pinned]));
    } catch {
      /* ignore */
    }
  }, [pinned]);

  // Distinguish single- from double-click: delay the single action briefly and
  // cancel it if a double-click lands.
  const rowHandlers = (id: string, single: () => void, double: () => void) => ({
    onClick: () => {
      if (timers.current[id]) return;
      timers.current[id] = setTimeout(() => {
        delete timers.current[id];
        single();
      }, 250);
    },
    onDoubleClick: () => {
      const t = timers.current[id];
      if (t) {
        clearTimeout(t);
        delete timers.current[id];
      }
      double();
    },
  });

  const pickFolder = async () => {
    try {
      const sel = await open({ directory: true, multiple: false });
      if (typeof sel === "string") onAddWorkspace(sel);
    } catch {
      /* cancelled */
    }
  };

  const toggle = async (p: Project) => {
    onSelect(p);
    const isOpen = !expanded[p.id];
    setExpanded((e) => ({ ...e, [p.id]: isOpen }));
    if (isOpen && !sessions[p.id]) {
      setLoadingId(p.id);
      try {
        const s = await api.getProjectSessions(p.id);
        setSessions((prev) => ({ ...prev, [p.id]: s }));
      } catch {
        setSessions((prev) => ({ ...prev, [p.id]: [] }));
      } finally {
        setLoadingId(null);
      }
    }
  };

  const togglePin = (path: string) =>
    setPinned((s) => {
      const n = new Set(s);
      n.has(path) ? n.delete(path) : n.add(path);
      return n;
    });

  // Picked (extra) folders can be removed from the rail; ~/.claude projects are
  // only ever filtered (pin + pinned-only), never hidden or deleted.
  const removeExtra = (path: string) => {
    onRemoveWorkspace(path);
    setPinned((s) => {
      if (!s.has(path)) return s;
      const n = new Set(s);
      n.delete(path);
      return n;
    });
  };

  // Projects + picked folders, deduped by path (a picked folder that also has
  // ~/.claude history renders once, as its expandable project row). Picked
  // folders stay on top; hidden rows drop out; then pins float to the top.
  const projectPaths = new Set(projects.map((p) => p.path));
  const extras = (extraWorkspaces ?? []).filter((p) => !projectPaths.has(p));
  const q = query.trim().toLowerCase();
  const rows: Row[] = [
    ...extras.map((p): Row => ({ path: p, isProject: false })),
    ...projects.map((p): Row => ({ path: p.path, isProject: true, project: p })),
  ]
    .filter((r) => !missing.has(r.path))
    .filter((r) => !(r.isProject && r.project && hiddenProjects?.has(r.project.id)))
    .filter((r) => !onlyPinned || pinned.has(r.path))
    .filter((r) => !q || baseName(r.path).toLowerCase().includes(q) || r.path.toLowerCase().includes(q))
    .sort((a, b) => Number(pinned.has(b.path)) - Number(pinned.has(a.path)));

  return (
    <div className="w-64 shrink-0 flex flex-col bg-background border-r border-border/60">
      <div className="flex items-center justify-between px-3 pt-2">
        <span className="text-xs font-semibold text-muted-foreground tracking-wide">
          Workspaces
        </span>
        <div className="flex items-center gap-0.5">
          <button
            onClick={() =>
              setSearching((v) => {
                const next = !v;
                if (!next) setQuery("");
                return next;
              })
            }
            className={`p-0.5 rounded hover:bg-white/10 ${
              searching ? "bg-white/10 text-foreground" : "text-muted-foreground"
            }`}
            title="Search workspaces"
          >
            <Search size={13} />
          </button>
          <button
            onClick={() => setOnlyPinned((v) => !v)}
            className={`p-0.5 rounded hover:bg-white/10 ${
              onlyPinned ? "text-amber-400" : "text-muted-foreground"
            }`}
            title={onlyPinned ? "Showing pinned only" : "Show pinned only"}
          >
            <Star size={13} className={onlyPinned ? "fill-amber-400" : ""} />
          </button>
          <button
            onClick={pickFolder}
            className="p-0.5 rounded hover:bg-white/10 text-muted-foreground"
            title="Open a folder as a workspace"
          >
            <Plus size={14} />
          </button>
        </div>
      </div>
      {searching && (
        <div className="px-3 pt-1.5">
          <div className="relative">
            <Search
              size={12}
              className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
            />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  setSearching(false);
                }
              }}
              placeholder="Filter workspaces…"
              className="w-full bg-white/5 rounded-md pl-7 pr-7 py-1 text-xs outline-none focus:bg-white/10 placeholder:text-muted-foreground/60"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                title="Clear"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-white/10 text-muted-foreground"
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>
      )}
      <div className="px-3 pb-1.5 text-[10px] text-muted-foreground/60">
        double-click → open terminal
      </div>

      <div className="flex-1 overflow-auto px-1">
        {rows.length === 0 && (
          <div className="px-2 py-1 text-xs text-muted-foreground">
            {q
              ? `No workspaces match “${query.trim()}”.`
              : onlyPinned
              ? "No pinned workspaces."
              : "No workspaces yet — use + to open a folder."}
          </div>
        )}

        {rows.map((row) => {
          const p = row.project;
          const active = row.path === activePath;
          const isOpen = row.isProject && !!p && !!expanded[p.id];
          const isPinned = pinned.has(row.path);
          const ss = p ? sessions[p.id] || [] : [];
          const count = p?.sessions?.length ?? 0;
          return (
            <div key={row.path}>
              <div className="group flex items-center rounded-md hover:bg-white/5">
                <button
                  {...rowHandlers(
                    row.isProject ? `ws:${p!.id}` : `x:${row.path}`,
                    () => (row.isProject ? toggle(p!) : onSelect(synthProject(row.path))),
                    () => onOpenTerminal(row.isProject ? p! : synthProject(row.path))
                  )}
                  className={`flex-1 min-w-0 flex items-center gap-1 px-2 py-1.5 text-xs text-left ${
                    active ? "text-foreground" : "text-muted-foreground"
                  }`}
                  title={`${row.path}\n(double-click: open terminal here)`}
                >
                  {row.isProject ? (
                    isOpen ? (
                      <ChevronDown size={12} className="shrink-0" />
                    ) : (
                      <ChevronRight size={12} className="shrink-0" />
                    )
                  ) : (
                    <span className="w-3 shrink-0" />
                  )}
                  {active ? (
                    <FolderOpen size={13} className="shrink-0" />
                  ) : (
                    <Folder size={13} className="shrink-0" />
                  )}
                  <span className="truncate">{baseName(row.path)}</span>
                </button>
                <div className="flex items-center gap-0.5 pr-1.5 shrink-0">
                  {count > 0 && (
                    <span className="text-[10px] text-muted-foreground group-hover:hidden">
                      {count}
                    </span>
                  )}
                  {isPinned && (
                    <Star size={11} className="text-amber-400 fill-amber-400 group-hover:hidden" />
                  )}
                  <div className="hidden group-hover:flex items-center gap-0.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePin(row.path);
                      }}
                      title={isPinned ? "Unpin" : "Pin to top"}
                      className="p-0.5 rounded hover:bg-white/10 text-muted-foreground hover:text-amber-400"
                    >
                      <Star size={12} className={isPinned ? "fill-amber-400 text-amber-400" : ""} />
                    </button>
                    {!row.isProject && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeExtra(row.path);
                        }}
                        title="Remove workspace from rail"
                        className="p-0.5 rounded hover:bg-white/10 text-muted-foreground hover:text-red-400"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {isOpen && p && (
                <div className="ml-4 border-l border-border/40 pl-1">
                  {loadingId === p.id && (
                    <div className="px-2 py-1 text-[11px] text-muted-foreground">Loading…</div>
                  )}
                  {ss.map((s) => (
                    <button
                      key={s.id}
                      {...rowHandlers(
                        `s:${s.id}`,
                        () => onOpenSession(s, p),
                        () => onResumeInTerminal(s, p)
                      )}
                      className={`w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-left ${
                        activeSessionId === s.id
                          ? "bg-white/10 text-foreground"
                          : "text-muted-foreground hover:bg-white/5"
                      }`}
                      title={`${s.id}\n(double-click: resume in a terminal)`}
                    >
                      <MessageSquare size={11} className="shrink-0" />
                      <span className="truncate">{s.first_message || s.id.slice(0, 8)}</span>
                    </button>
                  ))}
                  {loadingId !== p.id && ss.length === 0 && (
                    <div className="px-2 py-1 text-[11px] text-muted-foreground">No sessions.</div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
