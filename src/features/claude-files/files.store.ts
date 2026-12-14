import { create } from "zustand";

/** Edits to a file that aren't saved yet. */
export interface Draft {
  path: string;
  text: string;
}

interface ClaudeFilesState {
  /** The ~/.claude file open in the editor. */
  selectedFile: string | null;
  /** Unsaved edits to the selected file. Kept while you're in other views. */
  draft: Draft | null;
  /** Folders open in the tree. A folder keeps its own state while its parent is collapsed. */
  expanded: Record<string, boolean>;
}

export const useClaudeFiles = create<ClaudeFilesState>(() => ({
  selectedFile: null,
  draft: null,
  expanded: {},
}));

/** Opens a file, dropping unsaved edits to another one (the tree asks first). */
export function selectFile(path: string | null) {
  if (path === useClaudeFiles.getState().selectedFile) return;
  useClaudeFiles.setState({ selectedFile: path, draft: null });
}

/** Records an edit. Editing back to what's on disk leaves nothing to save. */
export function editFile(path: string, text: string, saved: string) {
  useClaudeFiles.setState({ draft: text === saved ? null : { path, text } });
}

/** A save finished: the draft is clean unless it changed while saving. */
export function fileSaved(path: string, text: string) {
  const { draft } = useClaudeFiles.getState();
  if (draft?.path === path && draft.text === text) useClaudeFiles.setState({ draft: null });
}

export function toggleFolder(path: string) {
  useClaudeFiles.setState((s) => ({ expanded: { ...s.expanded, [path]: !s.expanded[path] } }));
}
