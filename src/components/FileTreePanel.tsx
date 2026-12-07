import { useEffect, useState } from "react";
import {
  Folder,
  FolderOpen,
  File as FileIcon,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { api, type FileEntry } from "@/lib/api";

interface TreeProps {
  dir: string;
  depth: number;
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

/** Lazily-loaded directory node. */
function FileTree({ dir, depth, selectedPath, onSelect }: TreeProps) {
  const [entries, setEntries] = useState<FileEntry[] | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api
      .listDirectoryContents(dir)
      .then((e) => {
        e.sort((a, b) =>
          a.is_directory === b.is_directory
            ? a.name.localeCompare(b.name)
            : a.is_directory
            ? -1
            : 1
        );
        setEntries(e);
      })
      .catch(() => setEntries([]));
  }, [dir]);

  if (entries === null) {
    return <div className="pl-2 text-xs text-muted-foreground">…</div>;
  }

  return (
    <div>
      {entries.map((entry) => {
        const isSel = entry.path === selectedPath;
        const isOpen = !!expanded[entry.path];
        return (
          <div key={entry.path}>
            <div
              onClick={() => {
                if (entry.is_directory) {
                  setExpanded((p) => ({ ...p, [entry.path]: !p[entry.path] }));
                } else {
                  onSelect(entry.path);
                }
              }}
              className={`flex items-center gap-1 px-1 py-0.5 rounded cursor-pointer text-xs hover:bg-accent/50 ${
                isSel ? "bg-accent text-accent-foreground" : ""
              }`}
              style={{ paddingLeft: depth * 12 + 4 }}
            >
              {entry.is_directory ? (
                <>
                  {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  {isOpen ? <FolderOpen size={12} /> : <Folder size={12} />}
                </>
              ) : (
                <>
                  <span style={{ width: 12, display: "inline-block" }} />
                  <FileIcon size={12} />
                </>
              )}
              <span className="truncate">{entry.name}</span>
            </div>
            {entry.is_directory && isOpen && (
              <FileTree
                dir={entry.path}
                depth={depth + 1}
                selectedPath={selectedPath}
                onSelect={onSelect}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Left-panel file tree rooted at ~/.claude. Selecting a file bubbles up to the shell. */
export function FileTreePanel({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (path: string) => void;
}) {
  const [root, setRoot] = useState<string | null>(null);

  useEffect(() => {
    api
      .getHomeDirectory()
      .then((h) => setRoot(`${h}/.claude`))
      .catch(() => setRoot(".claude"));
  }, []);

  return (
    <div className="w-64 shrink-0 flex flex-col bg-background border-r border-border/60">
      <div className="px-3 py-2 text-xs font-semibold text-muted-foreground tracking-wide">
        ~/.claude
      </div>
      <div className="flex-1 overflow-auto px-1 pb-2">
        {root && <FileTree dir={root} depth={0} selectedPath={selected} onSelect={onSelect} />}
      </div>
    </div>
  );
}
