import { useState } from "react";
import {
  Plus,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  MessageSquare,
  Trash2,
  Eye,
  EyeOff,
  X,
  ArrowRight,
} from "lucide-react";
import { open } from "@tauri-apps/plugin-dialog";
import { api, type Project, type Session } from "@/lib/api";
import { useLiveProjects } from "@/hooks/useLiveProjects";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  extraWorkspaces: string[];
  /** project ids hidden from the Code/Threads rail (never deleted) */
  hiddenProjects: Set<string>;
  onAddWorkspace: (path: string) => void;
  /** remove a picked (extra) folder from the rail */
  onRemoveWorkspace: (path: string) => void;
  /** hide/show a ~/.claude project in the rail */
  onToggleHidden: (projectId: string) => void;
  /** open a workspace in the Code view */
  onOpen: (p: Project) => void;
}

function baseName(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || p;
}

function synthProject(path: string): Project {
  return { id: path, path, sessions: [], created_at: 0 };
}

const notifyChanged = () => window.dispatchEvent(new Event("noir:projects-changed"));

function MissingBadge() {
  return (
    <span
      className="text-[10px] text-amber-400 px-1.5 py-0.5 rounded bg-amber-400/10"
      title="This folder no longer exists on disk"
    >
      folder missing
    </span>
  );
}

/** A destructive action awaiting confirmation in the dialog. */
type Pending = { title: string; body: string; confirmLabel: string; run: () => void };

/**
 * Full-page hub for managing workspaces. Picked folders and ~/.claude history
 * projects are listed together; from here you can add a folder, remove a row
 * from the rail (picked folders drop entirely, history projects hide — their
 * transcripts are untouched), permanently delete a project's history, or expand
 * a project and delete individual sessions. Destructive actions confirm first.
 * Rows whose folder no longer exists on disk are marked "folder missing" and
 * can't be opened, but their history can still be deleted.
 */
export function WorkspacesManager({
  extraWorkspaces,
  hiddenProjects,
  onAddWorkspace,
  onRemoveWorkspace,
  onToggleHidden,
  onOpen,
}: Props) {
  const { projects, missing } = useLiveProjects(extraWorkspaces);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [sessions, setSessions] = useState<Record<string, Session[]>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<Pending | null>(null);

  const markBusy = (id: string, on: boolean) =>
    setBusy((s) => {
      const n = new Set(s);
      on ? n.add(id) : n.delete(id);
      return n;
    });

  const loadSessions = async (p: Project) => {
    const isOpen = !expanded[p.id];
    setExpanded((e) => ({ ...e, [p.id]: isOpen }));
    if (isOpen && !sessions[p.id]) {
      setLoadingId(p.id);
      try {
        const list = await api.getProjectSessions(p.id);
        setSessions((prev) => ({ ...prev, [p.id]: list }));
      } catch {
        setSessions((prev) => ({ ...prev, [p.id]: [] }));
      } finally {
        setLoadingId(null);
      }
    }
  };

  const pickFolder = async () => {
    try {
      const sel = await open({ directory: true, multiple: false });
      if (typeof sel === "string") onAddWorkspace(sel);
    } catch {
      /* cancelled */
    }
  };

  const deleteProject = async (p: Project) => {
    markBusy(p.id, true);
    try {
      await api.deleteProject(p.id);
      if (hiddenProjects.has(p.id)) onToggleHidden(p.id); // drop the now-stale hide
      notifyChanged();
    } catch (e) {
      window.alert(`Failed to delete history: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      markBusy(p.id, false);
    }
  };

  const deleteSession = async (p: Project, s: Session) => {
    markBusy(s.id, true);
    try {
      await api.deleteSession(p.id, s.id);
      setSessions((prev) => ({ ...prev, [p.id]: (prev[p.id] || []).filter((x) => x.id !== s.id) }));
      notifyChanged();
    } catch (e) {
      window.alert(`Failed to delete conversation: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      markBusy(s.id, false);
    }
  };

  const confirmDeleteProject = (p: Project) => {
    const count = p.sessions.length;
    setPending({
      title: `Delete “${baseName(p.path)}” history?`,
      body: `This permanently removes ${count} session${count === 1 ? "" : "s"} from ~/.claude. This can’t be undone.`,
      confirmLabel: "Delete history",
      run: () => deleteProject(p),
    });
  };

  const confirmDeleteSession = (p: Project, s: Session) => {
    setPending({
      title: "Delete conversation?",
      body: `“${s.first_message || s.id}” will be permanently removed. This can’t be undone.`,
      confirmLabel: "Delete conversation",
      run: () => deleteSession(p, s),
    });
  };

  // Picked folders that aren't also ~/.claude projects render as plain rows;
  // ones that have history fold into their project row (deduped by path).
  const projectPaths = new Set(projects.map((p) => p.path));
  const extras = extraWorkspaces.filter((p) => !projectPaths.has(p));

  const empty = projects.length === 0 && extras.length === 0;

  return (
    <div className="h-full flex flex-col bg-background text-foreground">
      <div className="flex items-center justify-between px-5 py-3 border-b border-border/60">
        <div>
          <h1 className="text-sm font-semibold">Workspaces</h1>
          <p className="text-xs text-muted-foreground">
            Add folders, hide rows from the rail, or delete history for good.
          </p>
        </div>
        <button
          onClick={pickFolder}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs bg-white/10 hover:bg-white/15 text-foreground"
        >
          <Plus size={14} /> Add workspace
        </button>
      </div>

      <div className="flex-1 overflow-auto px-3 py-2">
        {empty && (
          <div className="px-2 py-6 text-center text-sm text-muted-foreground">
            No workspaces yet — use “Add workspace” to open a folder.
          </div>
        )}

        {/* Picked folders with no ~/.claude history */}
        {extras.map((path) => (
          <div
            key={`x:${path}`}
            className="group flex items-center gap-2 rounded-md px-2 py-2 hover:bg-white/5"
          >
            <Folder size={15} className="shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{baseName(path)}</div>
              <div className="truncate text-[11px] text-muted-foreground">{path}</div>
            </div>
            {missing.has(path) && <MissingBadge />}
            <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 rounded bg-white/5">
              no history
            </span>
            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
              <button
                onClick={() => onOpen(synthProject(path))}
                disabled={missing.has(path)}
                title={missing.has(path) ? "Folder no longer exists" : "Open in Code"}
                className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
              >
                <ArrowRight size={14} />
              </button>
              <button
                onClick={() => onRemoveWorkspace(path)}
                title="Remove from rail"
                className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-red-400"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        ))}

        {/* ~/.claude history projects */}
        {projects.map((p) => {
          const isOpen = !!expanded[p.id];
          const isHidden = hiddenProjects.has(p.id);
          const ss = sessions[p.id] || [];
          const isBusy = busy.has(p.id);
          const isMissing = missing.has(p.path);
          return (
            <div key={p.id}>
              <div
                className={`group flex items-center gap-2 rounded-md px-2 py-2 hover:bg-white/5 ${
                  isHidden ? "opacity-50" : ""
                }`}
              >
                <button
                  onClick={() => loadSessions(p)}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  title={isOpen ? "Collapse" : "Expand sessions"}
                >
                  {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
                {isOpen ? (
                  <FolderOpen size={15} className="shrink-0 text-muted-foreground" />
                ) : (
                  <Folder size={15} className="shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{baseName(p.path)}</div>
                  <div className="truncate text-[11px] text-muted-foreground">{p.path}</div>
                </div>
                <span className="text-[10px] text-muted-foreground">
                  {p.sessions.length} session{p.sessions.length === 1 ? "" : "s"}
                </span>
                {isMissing && <MissingBadge />}
                {isHidden && (
                  <span className="text-[10px] text-muted-foreground px-1.5 py-0.5 rounded bg-white/5">
                    hidden
                  </span>
                )}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                  <button
                    onClick={() => onOpen(p)}
                    disabled={isMissing}
                    title={isMissing ? "Folder no longer exists" : "Open in Code"}
                    className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none"
                  >
                    <ArrowRight size={14} />
                  </button>
                  <button
                    onClick={() => onToggleHidden(p.id)}
                    title={isHidden ? "Show in rail" : "Hide from rail"}
                    className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-foreground"
                  >
                    {isHidden ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <button
                    onClick={() => confirmDeleteProject(p)}
                    disabled={isBusy}
                    title="Delete history (permanent)"
                    className="p-1 rounded hover:bg-white/10 text-muted-foreground hover:text-red-400 disabled:opacity-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="ml-7 border-l border-border/40 pl-2 mb-1">
                  {loadingId === p.id && (
                    <div className="px-2 py-1 text-[11px] text-muted-foreground">Loading…</div>
                  )}
                  {ss.map((s) => (
                    <div
                      key={s.id}
                      className="group/s flex items-center gap-2 rounded-md px-2 py-1 hover:bg-white/5"
                    >
                      <MessageSquare size={12} className="shrink-0 text-muted-foreground" />
                      <span className="truncate flex-1 text-[12px] text-muted-foreground">
                        {s.first_message || s.id.slice(0, 8)}
                      </span>
                      <button
                        onClick={() => confirmDeleteSession(p, s)}
                        disabled={busy.has(s.id)}
                        title="Delete conversation (permanent)"
                        className="p-1 rounded opacity-0 group-hover/s:opacity-100 hover:bg-white/10 text-muted-foreground hover:text-red-400 disabled:opacity-50"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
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

      <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{pending?.title}</DialogTitle>
            <DialogDescription>{pending?.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const run = pending?.run;
                setPending(null);
                run?.();
              }}
            >
              {pending?.confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
