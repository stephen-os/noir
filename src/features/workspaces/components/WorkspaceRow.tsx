import { ChevronDown, ChevronRight, Folder, FolderOpen, Star, X } from "lucide-react";
import { baseName } from "@/shared/lib/paths";
import { cn } from "@/shared/lib/utils";
import type { Workspace } from "../model";

/**
 * One workspace in the panel. History projects expand to their sessions;
 * picked folders can be removed. Pin and remove show on hover.
 */
export function WorkspaceRow({
  workspace,
  active,
  expanded,
  pinned,
  clicks,
  onTogglePin,
  onRemove,
}: {
  workspace: Workspace;
  active: boolean;
  expanded: boolean;
  pinned: boolean;
  /** Single click selects (and expands a project); double-click opens a card. */
  clicks: { onClick: () => void; onDoubleClick: () => void };
  onTogglePin: () => void;
  /** Only picked folders can be removed; history projects are hidden from the Workspaces view. */
  onRemove?: () => void;
}) {
  const count = workspace.project?.sessions.length ?? 0;
  return (
    <div className="group flex items-center rounded-md hover:bg-accent/50">
      <button
        {...clicks}
        className={cn(
          "flex-1 min-w-0 flex items-center gap-1 px-2 py-1.5 text-xs text-left",
          active ? "text-foreground" : "text-muted-foreground",
        )}
        title={`${workspace.path}\n(double-click: open a card here)`}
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
      </button>
      <div className="flex items-center gap-0.5 pr-1.5 shrink-0">
        {count > 0 && (
          <span className="text-[10px] text-muted-foreground group-hover:hidden">{count}</span>
        )}
        {pinned && <Star size={11} className="text-warning fill-warning group-hover:hidden" />}
        <div className="hidden group-hover:flex items-center gap-0.5">
          <button
            onClick={onTogglePin}
            title={pinned ? "Unpin" : "Pin to top"}
            className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-warning"
          >
            <Star size={12} className={pinned ? "fill-warning text-warning" : ""} />
          </button>
          {onRemove && (
            <button
              onClick={onRemove}
              title="Remove from the panel"
              className="p-0.5 rounded hover:bg-accent text-muted-foreground hover:text-destructive"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
