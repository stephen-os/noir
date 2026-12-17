import { useMemo, useState, type ReactNode } from "react";
import { Eye, Plus, Search, Star, X } from "lucide-react";
import type { Project } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { PanelLayout } from "@/shared/components/PanelLayout";
import { useClickOrDoubleClick } from "@/shared/hooks/useClickOrDoubleClick";
import { useConfirm } from "@/shared/hooks/useConfirm";
import { logError } from "@/shared/lib/logError";
import { baseName } from "@/shared/lib/paths";
import { cn } from "@/shared/lib/utils";
import { isHidden, isPinned, mergeWorkspaces, panelWorkspaces } from "../model";
import { addPickedFolder } from "../pickFolder";
import { useDeleteProject, useMissingFolders, useProjects } from "../workspaces.queries";
import {
  removeFolder,
  selectWorkspace,
  toggleHidden,
  togglePin,
  useWorkspaces,
} from "../workspaces.store";
import { WorkspaceRow } from "./WorkspaceRow";

/**
 * The workspace list beside Code and Threads: picked folders and ~/.claude
 * projects, which expand to show `renderSessions` (their sessions). A single
 * click selects a workspace; a double-click opens a card there. The star pins;
 * everything else (hide, remove, delete history) is in the right-click menu.
 * Hidden projects and missing folders show only with the eye toggle.
 */
export function WorkspacePanel({
  renderSessions,
  onNewThread,
  onFolderAdded,
  onProjectHidden,
}: {
  /** What an expanded project shows under its row. `gone` when its folder no longer exists. */
  renderSessions: (project: Project, workspacePath: string, gone: boolean) => ReactNode;
  /** Start a new conversation: an agent card in that folder. */
  onNewThread: (workspacePath: string) => void;
  onFolderAdded?: (path: string) => void;
  /** A project was hidden or its history deleted. */
  onProjectHidden?: (projectId: string) => void;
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
  const [showHidden, setShowHidden] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const clicks = useClickOrDoubleClick();
  const deleteProject = useDeleteProject();

  const rows = panelWorkspaces(all, {
    missing,
    hiddenProjects,
    pinned,
    pinnedOnly,
    query,
    showHidden,
  });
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

  const confirmDeleteHistory = (project: Project) => {
    const count = project.sessions.length;
    confirm({
      title: `Delete “${baseName(project.path)}” history?`,
      description: `This permanently removes ${count} session${count === 1 ? "" : "s"} from ~/.claude. This can’t be undone.`,
      confirmLabel: "Delete history",
      onConfirm: () =>
        deleteProject.mutate(project, { onSuccess: () => onProjectHidden?.(project.id) }),
    });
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
      <IconToggle
        on={showHidden}
        title={showHidden ? "Showing hidden and missing" : "Show hidden and missing"}
        onClick={() => setShowHidden((v) => !v)}
      >
        <Eye size={13} />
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
        double-click → open a card · right-click → more
      </div>
    </>
  );

  return (
    <PanelLayout title="Workspaces" actions={actions} toolbar={toolbar}>
      <InlineError error={deleteProject.error} className="px-2 py-1" />
      {!projects.data && (
        <InlineError
          error={projects.error}
          prefix="Couldn't read ~/.claude/projects"
          className="px-2 py-1"
        />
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
        const hidden = isHidden(hiddenProjects, w);
        const gone = missing.has(w.path);
        return (
          <div key={w.path}>
            <WorkspaceRow
              workspace={w}
              active={w.path === selectedPath}
              expanded={open}
              pinned={isPinned(pinned, w.path)}
              hidden={hidden}
              missing={gone}
              clicks={clicks(
                w.path,
                () => {
                  selectWorkspace(w.path);
                  if (project) toggleExpanded(project.id);
                },
                () => !gone && onNewThread(w.path),
              )}
              actions={{
                onNewThread: () => onNewThread(w.path),
                onTogglePin: () => togglePin(w.path),
                onToggleHidden: project
                  ? () => {
                      if (!hidden) onProjectHidden?.(project.id);
                      toggleHidden(project.id);
                    }
                  : undefined,
                onRemove: project ? undefined : () => removeFolder(w.path),
                onDeleteHistory: project ? () => confirmDeleteHistory(project) : undefined,
              }}
            />
            {open && (
              <div className="ml-4 border-l border-border/40 pl-1">
                {renderSessions(project, w.path, gone)}
              </div>
            )}
          </div>
        );
      })}

      {confirmDialog}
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
