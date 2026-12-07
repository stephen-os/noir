import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Save,
  Folder,
  FolderOpen,
  File as FileIcon,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import CodeMirror from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { javascript } from "@codemirror/lang-javascript";
import { api, type FileEntry } from "@/lib/api";
import { PanelGroup, Panel, PanelResizeHandle } from "react-resizable-panels";

function langExt(path: string) {
  if (path.endsWith(".json")) return [json()];
  if (path.endsWith(".md") || path.endsWith(".mdx")) return [markdown()];
  if (/\.(jsx?|tsx?|mjs|cjs)$/.test(path)) return [javascript({ jsx: true, typescript: true })];
  return [];
}

interface TreeProps {
  dir: string;
  depth: number;
  selectedPath: string | null;
  onSelect: (path: string) => void;
}

/** Lazily-loaded directory node. Children are listed when a folder is expanded. */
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

/**
 * `.claude` editor — a file tree rooted at ~/.claude plus a CodeMirror editor for
 * editing skills / harnesses / markdown / settings directly. Save writes via the
 * existing fs command (only when you click Save / Ctrl+S).
 */
export function FilesEditorView({ onBack }: { onBack: () => void }) {
  const [root, setRoot] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [content, setContent] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .getHomeDirectory()
      .then((h) => setRoot(`${h}/.claude`))
      .catch(() => setRoot(".claude"));
  }, []);

  const openFile = useCallback(async (path: string) => {
    setSelected(path);
    try {
      const text = await api.readClaudeMdFile(path);
      setContent(text);
    } catch (e) {
      setContent(`// failed to read file: ${e}`);
    }
    setDirty(false);
  }, []);

  const save = useCallback(async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await api.saveClaudeMdFile(selected, content);
      setDirty(false);
    } catch {
      /* ignore */
    } finally {
      setSaving(false);
    }
  }, [selected, content]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <button onClick={onBack} className="p-1 rounded hover:bg-accent/50" title="Back">
          <ArrowLeft size={16} />
        </button>
        <h2 className="text-sm font-semibold">.claude editor</h2>
        <span className="text-xs text-muted-foreground truncate max-w-md">
          {selected ?? "select a file"}
        </span>
        <div className="flex-1" />
        <button
          onClick={save}
          disabled={!selected || saving}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50 disabled:opacity-40"
          title="Save (Ctrl+S)"
        >
          <Save size={14} /> {saving ? "Saving…" : dirty ? "Save *" : "Save"}
        </button>
      </div>

      <PanelGroup direction="horizontal" className="flex-1 overflow-hidden">
        <Panel defaultSize={24} minSize={12} className="overflow-auto py-1 border-r border-border/50">
          {root && (
            <FileTree dir={root} depth={0} selectedPath={selected} onSelect={openFile} />
          )}
        </Panel>
        <PanelResizeHandle className="w-1.5 bg-border/30 hover:bg-primary/60 transition-colors" />
        <Panel minSize={30} className="overflow-hidden">
          {selected ? (
            <CodeMirror
              value={content}
              theme="dark"
              height="100%"
              style={{ height: "100%", fontSize: 13 }}
              extensions={langExt(selected)}
              onChange={(v) => {
                setContent(v);
                setDirty(true);
              }}
            />
          ) : (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
              Select a file from ~/.claude to edit.
            </div>
          )}
        </Panel>
      </PanelGroup>
    </div>
  );
}
