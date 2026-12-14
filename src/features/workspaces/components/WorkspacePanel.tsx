import { useMemo, useState } from "react";
import { Eye, Plus, Search, Star, X } from "lucide-react";
import type { Project, Session } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { InlineError } from "@/shared/components/InlineError";
import { PanelLayout } from "@/shared/components/PanelLayout";
import { useClickOrDoubleClick } from "@/shared/hooks/useClickOrDoubleClick";
import { logError } from "@/shared/lib/logError";
import { baseName } from "@/shared/lib/paths";
import { cn } from "@/shared/lib/utils";
import { isHidden, isPinned, mergeWorkspaces, panelWorkspaces } from "../model";
import { addPickedFolder } from "../pickFolder";
import {
  useDeleteProject,
  useDeleteSession,
  useMissingFolders,
  useProjects,
  useRenameSession,
} from "../workspaces.queries";
import {
  removeFolder,
  selectWorkspace,
  toggleHidden,
  togglePin,
  useWorkspaces,
} from "../workspaces.store";
import { SessionList, sessionLabel, type SessionActions } from "./SessionList";
import { WorkspaceRow } from "./WorkspaceRow";

/**
 * The workspace list beside Code and Threads: picked folders and ~/.claude
 * projects, which expand to their sessions and a "New thread" row. A single
 * click selects (a workspace) or opens (a session); a double-click opens a card
 * there or resumes the session. The star pins; everything else (hide, remove,
 * rename, delete) is in the right-click menus. Hidden projects and missing
 * folders show only with the eye toggle.
 */
export function WorkspacePanel({
  activeSessionId,
  onOpenSession,
  onResumeSession,
  onNewThread,
  onFolderAdded,
  onSessionRenamed,
  onSessionDeleted,
  onProjectHidden,
}: {
  activeSessionId?: string;
  onOpenSession: (session: Session, workspacePath: string) => void;
  onResumeSession: (session: Session, workspacePath: string) => void;
  /** Start a new conversation: an agent card in that folder. */
  onNewThread: (workspacePath: string) => void;
  onFolderAdded?: (path: string) => void;
  /** So whatever shows the session (Threads) can follow. */
  onSessionRenamed?: (session: Session, title: string) => void;
  onSessionDeleted?: (sessionId: string) => void;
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
  const [renamingId, setRenamingId] = useState<string>();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const clicks = useClickOrDoubleClick();
  const deleteProject = useDeleteProject();
  const deleteSession = useDeleteSession();
  const renameSession = useRenameSession();
  const failure = deleteProject.error ?? deleteSession.error ?? renameSession.error;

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
    setConfirmation({
      title: `Delete “${baseName(project.path)}” history?`,
      description: `This permanently removes ${count} session${count === 1 ? "" : "s"} from ~/.claude. This can’t be undone.`,
      confirmLabel: "Delete history",
      onConfirm: () =>
        deleteProject.mutate(project, { onSuccess: () => onProjectHidden?.(project.id) }),
    });
  };

  const sessionActions = (path: string): SessionActions => ({
    clicks: (s) =>
      clicks(
        `session:${s.id}`,
        () => onOpenSession(s, path),
        () => onResumeSession(s, path),
      ),
    onOpen: (s) => onOpenSession(s, path),
    onResume: (s) => onResumeSession(s, path),
    onStartRename: (s) => setRenamingId(s.id),
    onRename: (s, title) =>
      renameSession.mutate(
        { projectId: s.project_id, sessionId: s.id, title },
        { onSuccess: () => onSessionRenamed?.(s, title) },
      ),
    onDelete: (s) =>
      setConfirmation({
        title: "Delete conversation?",
        description: `“${sessionLabel(s)}” will be permanently removed. This can’t be undone.`,
        confirmLabel: "Delete conversation",
        onConfirm: () =>
          deleteSession.mutate(
            { projectId: s.project_id, sessionId: s.id },
            { onSuccess: () => onSessionDeleted?.(s.id) },
          ),
      }),
  });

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
      <InlineError error={failure} className="px-2 py-1" />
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
                <SessionList
                  project={project}
                  activeSessionId={activeSessionId}
                  renamingId={renamingId}
                  onRenameDone={() => setRenamingId(undefined)}
                  actions={sessionActions(w.path)}
                  onNewThread={gone ? undefined : () => onNewThread(w.path)}
                />
              </div>
            )}
          </div>
        );
      })}

      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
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
