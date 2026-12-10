import { useCallback, useEffect, useRef, useState } from "react";
import { Save } from "lucide-react";
import CodeMirror from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { javascript } from "@codemirror/lang-javascript";
import { api } from "@/lib/api";

function langExt(path: string) {
  if (path.endsWith(".json")) return [json()];
  if (path.endsWith(".md") || path.endsWith(".mdx")) return [markdown()];
  if (/\.(jsx?|tsx?|mjs|cjs)$/.test(path)) return [javascript({ jsx: true, typescript: true })];
  return [];
}

/** Main-area editor for the file selected in the FileTreePanel. */
export function FileEditorMain({ path }: { path: string | null }) {
  const [content, setContent] = useState("");
  // The file whose contents are in the editor; saving is only allowed for it.
  const [loadedPath, setLoadedPath] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoadedPath(null);
    setLoadError(null);
    setSaveError(null);
    setDirty(false);
    setContent("");
    if (!path) return;
    let cancelled = false;
    api
      .readClaudeMdFile(path)
      .then((t) => {
        if (cancelled) return;
        setContent(t);
        setLoadedPath(path);
      })
      .catch((e) => {
        if (!cancelled) setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [path]);

  const canSave = !!path && loadedPath === path;
  // The file on screen now, so a save that finishes after a switch doesn't touch it.
  const currentPath = useRef(path);
  currentPath.current = path;

  const save = useCallback(async () => {
    if (!path || loadedPath !== path) return;
    setSaving(true);
    setSaveError(null);
    try {
      await api.saveClaudeMdFile(path, content);
      if (currentPath.current === path) setDirty(false);
    } catch (e) {
      if (currentPath.current === path) setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [path, loadedPath, content]);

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

  if (!path) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
        Select a file from the ~/.claude tree to edit.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <span className="text-xs text-muted-foreground truncate flex-1">{path}</span>
        {saveError && (
          <span className="text-xs text-destructive truncate" title={saveError}>
            Save failed: {saveError}
          </span>
        )}
        <button
          onClick={save}
          disabled={saving || !canSave}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50 disabled:opacity-40"
          title="Save (Ctrl+S)"
        >
          <Save size={14} /> {saving ? "Saving…" : dirty ? "Save *" : "Save"}
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
        {loadError ? (
          <div className="h-full flex items-center justify-center p-6 text-sm text-destructive">
            Couldn't open this file: {loadError}
          </div>
        ) : !canSave ? (
          <div className="h-full flex items-center justify-center text-sm text-muted-foreground">
            Loading…
          </div>
        ) : (
          <CodeMirror
            value={content}
            theme="dark"
            height="100%"
            style={{ height: "100%", fontSize: 13 }}
            extensions={langExt(path)}
            onChange={(v) => {
              setContent(v);
              setDirty(true);
            }}
          />
        )}
      </div>
    </div>
  );
}
