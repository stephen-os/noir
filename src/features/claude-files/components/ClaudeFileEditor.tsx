import { useEffect, useMemo } from "react";
import { Save } from "lucide-react";
import CodeMirror, { type Extension } from "@uiw/react-codemirror";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { javascript } from "@codemirror/lang-javascript";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { useThemeMode } from "@/shared/theme";
import { useFile, useSaveFile } from "../files.queries";
import { editFile, useClaudeFiles } from "../files.store";

function languageFor(path: string): Extension[] {
  if (path.endsWith(".json")) return [json()];
  if (path.endsWith(".md") || path.endsWith(".mdx")) return [markdown()];
  if (/\.(jsx?|tsx?|mjs|cjs)$/.test(path)) return [javascript({ jsx: true, typescript: true })];
  return [];
}

/** Edits the ~/.claude file picked in the tree. Ctrl+S saves. */
export function ClaudeFileEditor() {
  const path = useClaudeFiles((s) => s.selectedFile);
  if (!path) {
    return <EmptyState title="No file open" description="Pick a file in the ~/.claude tree." />;
  }
  // A fresh editor per file, so nothing from one file can reach another.
  return <FileEditor key={path} path={path} />;
}

function FileEditor({ path }: { path: string }) {
  const file = useFile(path);
  const draft = useClaudeFiles((s) => (s.draft?.path === path ? s.draft.text : null));
  const { mutate: save, isPending: saving, error: saveError } = useSaveFile();
  const extensions = useMemo(() => languageFor(path), [path]);
  const theme = useThemeMode() === "light" ? "light" : "dark";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (draft !== null && !saving) save({ path, text: draft });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [path, draft, saving, save]);

  if (file.error) {
    return (
      <ErrorState title="Couldn't open this file" error={file.error} onRetry={file.refetch} />
    );
  }
  if (file.data === undefined) return <LoadingState />;
  const saved = file.data;

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-3 px-4 py-2 border-b border-border/50">
        <span className="text-xs text-muted-foreground truncate flex-1">{path}</span>
        {saveError && (
          <span className="text-xs text-destructive truncate" title={saveError.message}>
            Save failed: {saveError.message}
          </span>
        )}
        <button
          onClick={() => draft !== null && save({ path, text: draft })}
          disabled={saving || draft === null}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-xs hover:bg-accent/50 disabled:opacity-40"
          title="Save (Ctrl+S)"
        >
          <Save size={14} /> {saving ? "Saving…" : draft !== null ? "Save *" : "Save"}
        </button>
      </div>
      <div className="flex-1 overflow-hidden">
        <CodeMirror
          value={draft ?? saved}
          theme={theme}
          height="100%"
          style={{ height: "100%", fontSize: 13 }}
          extensions={extensions}
          onChange={(text) => editFile(path, text, saved)}
        />
      </div>
    </div>
  );
}
