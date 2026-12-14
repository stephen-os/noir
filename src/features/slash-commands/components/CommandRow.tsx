import { createElement, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Command,
  Edit,
  FileCode,
  FolderOpen,
  Globe,
  Terminal,
  Trash2,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { SlashCommand } from "@/platform/ipc";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";

function iconFor(command: SlashCommand): LucideIcon {
  if (command.has_bash_commands) return Terminal;
  if (command.has_file_references) return FileCode;
  if (command.accepts_arguments) return Zap;
  if (command.scope === "project") return FolderOpen;
  if (command.scope === "user") return Globe;
  return Command;
}

/** One command: how it's typed, what it uses, its prompt on demand, edit and delete. */
export function CommandRow({
  command,
  onEdit,
  onDelete,
}: {
  command: SlashCommand;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const tools = command.allowed_tools.length;
  return (
    <div className="p-4">
      <div className="flex items-start gap-4">
        {createElement(iconFor(command), {
          className: "h-5 w-5 mt-0.5 text-muted-foreground shrink-0",
        })}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <code className="text-sm font-mono text-primary">{command.full_command}</code>
            {command.accepts_arguments && (
              <Badge variant="secondary" className="text-xs">
                Arguments
              </Badge>
            )}
          </div>
          {command.description && (
            <p className="text-sm text-muted-foreground mb-2">{command.description}</p>
          )}
          <div className="flex items-center gap-4 text-xs">
            {tools > 0 && (
              <span className="text-muted-foreground">
                {tools} tool{tools === 1 ? "" : "s"}
              </span>
            )}
            {command.has_bash_commands && (
              <Badge variant="outline" className="text-xs">
                Bash
              </Badge>
            )}
            {command.has_file_references && (
              <Badge variant="outline" className="text-xs">
                Files
              </Badge>
            )}
            <button
              onClick={() => setExpanded((e) => !e)}
              className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
            >
              {expanded ? (
                <ChevronDown className="h-3 w-3" />
              ) : (
                <ChevronRight className="h-3 w-3" />
              )}
              {expanded ? "Hide prompt" : "Show prompt"}
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit" onClick={onEdit}>
            <Edit className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-destructive hover:text-destructive"
            title="Delete"
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {expanded && (
        <div className="mt-4 p-3 bg-muted/50 rounded-md">
          <pre className="text-xs font-mono whitespace-pre-wrap">{command.content}</pre>
        </div>
      )}
    </div>
  );
}
