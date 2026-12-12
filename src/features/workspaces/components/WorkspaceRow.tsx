import { ChevronDown, ChevronRight, Folder, FolderOpen, Star } from "lucide-react";
import { baseName } from "@/shared/lib/paths";
import { cn } from "@/shared/lib/utils";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/shared/ui/context-menu";
import type { Workspace } from "../model";

export interface WorkspaceActions {
  onNewThread: () => void;
  onTogglePin: () => void;
  /** Projects only: hide from the panel, or show again. */
  onToggleHidden?: () => void;
  /** Picked folders only: take it off the panel. */
  onRemove?: () => void;
  /** Projects only: delete its history for good (asks first). */
  onDeleteHistory?: () => void;
}

/**
 * One workspace in the panel. History projects expand to their sessions. The
 * star pins it; everything else is in its right-click menu.
 */
export function WorkspaceRow({
  workspace,
  active,
  expanded,
  pinned,
  hidden,
  missing,
  clicks,
  actions,
}: {
  workspace: Workspace;
  active: boolean;
  expanded: boolean;
  pinned: boolean;
  hidden: boolean;
  missing: boolean;
  /** Single click selects (and expands a project); double-click opens a card. */
  clicks: { onClick: () => void; onDoubleClick: () => void };
  actions: WorkspaceActions;
}) {
  const count = workspace.project?.sessions.length ?? 0;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group flex items-center rounded-md hover:bg-accent/50",
            (hidden || missing) && "opacity-60",
          )}
        >
          <button
            {...clicks}
            className={cn(
              "flex-1 min-w-0 flex items-center gap-1 px-2 py-1.5 text-xs text-left",
              active ? "text-foreground" : "text-muted-foreground",
            )}
            title={`${workspace.path}\n(double-click: open a card here; right-click: more)`}
          >
            {workspace.project ? (
              expanded ? (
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
            <span className="truncate">{baseName(workspace.path)}</span>
            {missing && <Badge warning>missing</Badge>}
            {hidden && <Badge>hidden</Badge>}
          </button>
          <div className="flex items-center gap-1 pr-1.5 shrink-0">
            {count > 0 && <span className="text-[10px] text-muted-foreground">{count}</span>}
            <button
              onClick={actions.onTogglePin}
              title={pinned ? "Unpin" : "Pin to top"}
              className={cn(
                "p-0.5 rounded hover:bg-accent hover:text-warning",
                pinned ? "text-warning" : "text-muted-foreground hidden group-hover:block",
              )}
            >
              <Star size={11} className={pinned ? "fill-warning" : ""} />
            </button>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={actions.onNewThread} disabled={missing}>
          New thread here
        </ContextMenuItem>
        <ContextMenuItem onSelect={actions.onTogglePin}>
          {pinned ? "Unpin" : "Pin to top"}
        </ContextMenuItem>
        {actions.onToggleHidden && (
          <ContextMenuItem onSelect={actions.onToggleHidden}>
            {hidden ? "Show in the panel" : "Hide from the panel"}
          </ContextMenuItem>
        )}
        {actions.onRemove && (
          <ContextMenuItem onSelect={actions.onRemove}>Remove from the panel</ContextMenuItem>
        )}
        {actions.onDeleteHistory && (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem destructive onSelect={actions.onDeleteHistory}>
              Delete history…
            </ContextMenuItem>
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

function Badge({ children, warning = false }: { children: string; warning?: boolean }) {
  return (
    <span
      className={cn(
        "shrink-0 text-[9px] px-1 rounded",
        warning ? "text-warning bg-warning/10" : "text-muted-foreground bg-accent/60",
      )}
    >
      {children}
    </span>
  );
}
