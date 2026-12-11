import { useMemo, useState } from "react";
import { Plus, Search, Star, X } from "lucide-react";
import type { Session } from "@/platform/ipc";
import { PanelLayout } from "@/shared/components/PanelLayout";
import { useClickOrDoubleClick } from "@/shared/hooks/useClickOrDoubleClick";
import { logError } from "@/shared/lib/logError";
import { cn } from "@/shared/lib/utils";
import { isPinned, mergeWorkspaces, panelWorkspaces } from "../model";
import { addPickedFolder } from "../pickFolder";
import { useMissingFolders, useProjects } from "../workspaces.queries";
import { removeFolder, selectWorkspace, togglePin, useWorkspaces } from "../workspaces.store";
import { SessionList } from "./SessionList";
import { WorkspaceRow } from "./WorkspaceRow";

/**
 * The workspace list beside Code and Threads: picked folders and ~/.claude
 * projects, which expand to their sessions. A single click selects (a workspace)
 * or opens (a session); a double-click opens a card there or resumes the session.
 * Rows can be pinned, searched and filtered to pins. Missing folders drop out
 * until they come back.
 */
export function WorkspacePanel({
  activeSessionId,
  onOpenSession,
  onOpenCard,
  onResumeSession,
  onFolderAdded,
}: {
  activeSessionId?: string;
  onOpenSession: (session: Session, workspacePath: string) => void;
  onOpenCard: (workspacePath: string) => void;
  onResumeSession: (session: Session, workspacePath: string) => void;
  onFolderAdded?: (path: string) => void;
}) {
  const projects = useProjects();
  const { selectedPath, pickedFolders, hiddenProjects, pinned } = useWorkspaces();
  const all = useMemo(
    () => mergeWorkspaces(projects.data ?? [], pickedFolders),
    [projects.data, pickedFolders],
  );
  const paths = useMemo(() => all.map((w) => w.path), [all]);
  const missing = useMissingFolders(paths);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const clicks = useClickOrDoubleClick();

  const rows = panelWorkspaces(all, { missing, hiddenProjects, pinned, pinnedOnly, query });
  const toggleExpanded = (projectId: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (!next.delete(projectId)) next.add(projectId);
      return next;
    });
  const addFolder = () =>
    addPickedFolder()
      .then((path) => path && onFolderAdded?.(path))
      .catch(logError("add folder"));
  const stopSearching = () => {
    setQuery("");
    setSearching(false);
  };

  const actions = (
    <>
      <IconToggle
        on={searching}
        title="Search workspaces"
        onClick={() => (searching ? stopSearching() : setSearching(true))}
      >
        <Search size={13} />
      </IconToggle>
      <IconToggle
        on={pinnedOnly}
        title={pinnedOnly ? "Showing pinned only" : "Show pinned only"}
        onClick={() => setPinnedOnly((v) => !v)}
      >
        <Star size={13} className={pinnedOnly ? "fill-warning text-warning" : ""} />
      </IconToggle>
      <IconToggle on={false} title="Add a folder as a workspace" onClick={addFolder}>
        <Plus size={14} />
      </IconToggle>
    </>
  );

  const toolbar = (
    <>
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
              onKeyDown={(e) => e.key === "Escape" && stopSearching()}
              placeholder="Filter workspaces…"
              className="w-full bg-accent/50 rounded-md pl-7 pr-7 py-1 text-xs outline-none focus:bg-accent placeholder:text-muted-foreground/60"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                title="Clear"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-accent text-muted-foreground"
              >
                <X size={11} />
              </button>
            )}
          </div>
        </div>
      )}
      <div className="px-3 pb-1.5 text-[10px] text-muted-foreground/60">
        double-click → open a card
      </div>
    </>
  );

  return (
    <PanelLayout title="Workspaces" actions={actions} toolbar={toolbar}>
      {projects.isError && !projects.data && (
        <div className="px-2 py-1 text-xs text-destructive">
          Couldn't read ~/.claude/projects: {projects.error.message}
        </div>
      )}
      {projects.isSuccess && rows.length === 0 && (
        <div className="px-2 py-1 text-xs text-muted-foreground">
          {query.trim()
            ? `No workspaces match “${query.trim()}”.`
            : pinnedOnly
              ? "No pinned workspaces."
              : "No workspaces yet. Use + to add a folder."}
        </div>
      )}

      {rows.map((w) => {
        const project = w.project;
        const open = !!project && expanded.has(project.id);
        return (
          <div key={w.path}>
            <WorkspaceRow
              workspace={w}
              active={w.path === selectedPath}
              expanded={open}
              pinned={isPinned(pinned, w.path)}
              clicks={clicks(
                w.path,
                () => {
                  selectWorkspace(w.path);
                  if (project) toggleExpanded(project.id);
                },
                () => onOpenCard(w.path),
              )}
              onTogglePin={() => togglePin(w.path)}
              onRemove={project ? undefined : () => removeFolder(w.path)}
            />
            {open && (
              <div className="ml-4 border-l border-border/40 pl-1">
                <SessionList
                  project={project}
                  activeSessionId={activeSessionId}
                  sessionProps={(s) => ({
                    ...clicks(
                      `session:${s.id}`,
                      () => onOpenSession(s, w.path),
                      () => onResumeSession(s, w.path),
                    ),
                    title: `${s.id}\n(double-click: resume in a card)`,
                  })}
                />
              </div>
            )}
          </div>
        );
      })}
    </PanelLayout>
  );
}

function IconToggle({
  on,
  title,
  onClick,
  children,
}: {
  on: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        "p-0.5 rounded hover:bg-accent",
        on ? "bg-accent text-foreground" : "text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}
