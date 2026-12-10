import { create } from "zustand";

interface ClaudeFilesState {
  /** The ~/.claude file open in the editor. */
  selectedFile: string | null;
}

export const useClaudeFiles = create<ClaudeFilesState>(() => ({ selectedFile: null }));

export function selectFile(path: string | null) {
  useClaudeFiles.setState({ selectedFile: path });
}
