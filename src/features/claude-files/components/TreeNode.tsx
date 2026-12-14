import { ChevronDown, ChevronRight, File as FileIcon, Folder, FolderOpen } from "lucide-react";
import type { FileEntry } from "@/platform/ipc";
import { cn } from "@/shared/lib/utils";
import { useDirectory } from "../files.queries";
import { toggleFolder, useClaudeFiles } from "../files.store";

const indent = (depth: number) => ({ paddingLeft: depth * 12 + 4 });

/** A folder's entries, read when the folder is first opened. */
export function FolderContents({
  dir,
  depth,
  onOpenFile,
}: {
  dir: string;
  depth: number;
  onOpenFile: (path: string) => void;
}) {
  const { data, error } = useDirectory(dir);
  if (error) {
    return (
      <div className="py-0.5 text-xs text-destructive" style={indent(depth)} title={error.message}>
        Couldn't read this folder
      </div>
    );
  }
  if (!data) {
    return (
      <div className="py-0.5 text-xs text-muted-foreground" style={indent(depth)}>
        …
      </div>
    );
  }
  return data.map((entry) => (
    <TreeNode key={entry.path} entry={entry} depth={depth} onOpenFile={onOpenFile} />
  ));
}

function TreeNode({
  entry,
  depth,
  onOpenFile,
}: {
  entry: FileEntry;
  depth: number;
  onOpenFile: (path: string) => void;
}) {
  const open = useClaudeFiles((s) => entry.is_directory && !!s.expanded[entry.path]);
  const selected = useClaudeFiles((s) => s.selectedFile === entry.path);
  const Chevron = open ? ChevronDown : ChevronRight;
  const Icon = entry.is_directory ? (open ? FolderOpen : Folder) : FileIcon;
  return (
    <>
      <button
        onClick={() => (entry.is_directory ? toggleFolder(entry.path) : onOpenFile(entry.path))}
        className={cn(
          "w-full flex items-center gap-1 px-1 py-0.5 rounded text-xs text-left hover:bg-accent/50",
          selected && "bg-accent text-accent-foreground",
        )}
        style={indent(depth)}
        title={entry.path}
      >
        {entry.is_directory ? <Chevron size={12} /> : <span className="w-3 shrink-0" />}
        <Icon size={12} className="shrink-0" />
        <span className="truncate">{entry.name}</span>
      </button>
      {open && <FolderContents dir={entry.path} depth={depth + 1} onOpenFile={onOpenFile} />}
    </>
  );
}
