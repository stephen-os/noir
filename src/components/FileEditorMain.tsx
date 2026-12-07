import { useCallback, useEffect, useState } from "react";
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
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!path) {
      setContent("");
      return;
    }
    api
      .readClaudeMdFile(path)
      .then((t) => {
        setContent(t);
        setDirty(false);
      })
      .catch((e) => {
        setContent(`// failed to read file: ${e}`);
        setDirty(false);
      });
  }, [path]);

  const save = useCallback(async () => {
    if (!path) return;
    setSaving(true);
    try {
      await api.saveClaudeMdFile(path, content);
      setDirty(false);
    } catch {
      /* ignore */
    } finally {
      setSaving(false);
    }
  }, [path, content]);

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
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50 disabled:opacity-40"
          title="Save (Ctrl+S)"
        >
          <Save size={14} /> {saving ? "Saving…" : dirty ? "Save *" : "Save"}
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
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
      </div>
    </div>
  );
}
