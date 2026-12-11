import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Trash2,
  X,
} from "lucide-react";
import type { Project, Session } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { baseName } from "@/shared/lib/paths";
import { cn } from "@/shared/lib/utils";
import { mergeWorkspaces } from "../model";
import {
  useDeleteProject,
  useDeleteSession,
  useMissingFolders,
  useProjects,
} from "../workspaces.queries";
import { removeFolder, toggleHidden, useWorkspaces } from "../workspaces.store";
import { SessionList } from "./SessionList";

/**
 * Every workspace, including ones whose folder is gone (badged, can't be
 * opened, history still deletable). Picked folders can be removed; history
 * projects can be hidden from the panel or have their history, or single
 * sessions, deleted for good. Deleting asks first.
 */
export function WorkspaceManager({
  onOpen,
  onSessionDeleted,
  onProjectHidden,
}: {
  onOpen: (path: string) => void;
  onSessionDeleted?: (sessionId: string) => void;
  /** A project was hidden from the panel, so anything showing it can close it. */
  onProjectHidden?: (projectId: string) => void;
}) {
  const projects = useProjects();
  const { pickedFolders, hiddenProjects } = useWorkspaces();
  const all = useMemo(
    () => mergeWorkspaces(projects.data ?? [], pickedFolders),
    [projects.data, pickedFolders],
  );
  const paths = useMemo(() => all.map((w) => w.path), [all]);
  const missing = useMissingFolders(paths);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const deleteProject = useDeleteProject();
  const deleteSession = useDeleteSession();

  if (projects.isPending) return <LoadingState />;
  if (projects.isError && !projects.data) {
    return <ErrorState title="Couldn't read ~/.claude/projects" error={projects.error} />;
  }
  if (all.length === 0) {
    return (
      <EmptyState
        title="No workspaces yet"
        description="Add a folder, or start Claude Code somewhere to give it history."
      />
    );
  }

  const toggleExpanded = (projectId: string) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (!next.delete(projectId)) next.add(projectId);
      return next;
    });

  const confirmDeleteProject = (p: Project) => {
    const count = p.sessions.length;
    setConfirmation({
      title: `Delete “${baseName(p.path)}” history?`,
      description: `This permanently removes ${count} session${count === 1 ? "" : "s"} from ~/.claude. This can’t be undone.`,
      confirmLabel: "Delete history",
      onConfirm: () => deleteProject.mutate(p),
    });
  };

  const confirmDeleteSession = (p: Project, s: Session) =>
    setConfirmation({
      title: "Delete conversation?",
      description: `“${s.first_message || s.id}” will be permanently removed. This can’t be undone.`,
      confirmLabel: "Delete conversation",
      onConfirm: () =>
        deleteSession.mutate(
          { projectId: p.id, sessionId: s.id },
          { onSuccess: () => onSessionDeleted?.(s.id) },
        ),
    });

  const failure = deleteProject.error ?? deleteSession.error;

  return (
    <div className="space-y-0.5">
      {failure && <p className="px-2 pb-2 text-xs text-destructive">{failure.message}</p>}

      {all.map(({ path, project }) => {
        const isMissing = missing.has(path);
        const hidden = !!project && hiddenProjects.includes(project.id);
        const open = !!project && expanded.has(project.id);
        return (
          <div key={path}>
            <div
              className={cn(
                "group flex items-center gap-2 rounded-md px-2 py-2 hover:bg-accent/50",
                hidden && "opacity-50",
              )}
            >
              {project ? (
                <button
                  onClick={() => toggleExpanded(project.id)}
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                  title={open ? "Collapse" : "Show sessions"}
                >
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>
              ) : (
                <span className="w-3.5 shrink-0" />
              )}
              {open ? (
                <FolderOpen size={15} className="shrink-0 text-muted-foreground" />
              ) : (
                <Folder size={15} className="shrink-0 text-muted-foreground" />
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{baseName(path)}</div>
                <div className="truncate text-[11px] text-muted-foreground">{path}</div>
              </div>
              {project ? (
                <span className="text-[10px] text-muted-foreground">
                  {project.sessions.length} session{project.sessions.length === 1 ? "" : "s"}
                </span>
              ) : (
                <Badge>no history</Badge>
              )}
              {isMissing && (
                <Badge warning title="This folder no longer exists on disk">
                  folder missing
                </Badge>
              )}
              {hidden && <Badge>hidden</Badge>}
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                <RowButton
                  title={isMissing ? "Folder no longer exists" : "Open in Code"}
                  disabled={isMissing}
                  onClick={() => onOpen(path)}
                >
                  <ArrowRight size={14} />
                </RowButton>
                {project ? (
                  <>
                    <RowButton
                      title={hidden ? "Show in the panel" : "Hide from the panel"}
                      onClick={() => {
                        if (!hidden) onProjectHidden?.(project.id);
                        toggleHidden(project.id);
                      }}
                    >
                      {hidden ? <Eye size={14} /> : <EyeOff size={14} />}
                    </RowButton>
                    <RowButton
                      title="Delete history (permanent)"
                      destructive
                      disabled={
                        deleteProject.isPending && deleteProject.variables?.id === project.id
                      }
                      onClick={() => confirmDeleteProject(project)}
                    >
                      <Trash2 size={14} />
                    </RowButton>
                  </>
                ) : (
                  <RowButton
                    title="Remove from the panel"
                    destructive
                    onClick={() => removeFolder(path)}
                  >
                    <X size={14} />
                  </RowButton>
                )}
              </div>
            </div>
            {open && (
              <div className="ml-7 border-l border-border/40 pl-2 mb-1">
                <SessionList
                  project={project}
                  onDelete={(s) => confirmDeleteSession(project, s)}
                  deletingId={
                    deleteSession.isPending ? deleteSession.variables?.sessionId : undefined
                  }
                />
              </div>
            )}
          </div>
        );
      })}

      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </div>
  );
}

function Badge({
  children,
  warning = false,
  title,
}: {
  children: ReactNode;
  warning?: boolean;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "text-[10px] px-1.5 py-0.5 rounded",
        warning ? "text-warning bg-warning/10" : "text-muted-foreground bg-accent/50",
      )}
    >
      {children}
    </span>
  );
}

function RowButton({
  title,
  onClick,
  disabled = false,
  destructive = false,
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        "p-1 rounded hover:bg-accent text-muted-foreground disabled:opacity-30 disabled:pointer-events-none",
        destructive ? "hover:text-destructive" : "hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
