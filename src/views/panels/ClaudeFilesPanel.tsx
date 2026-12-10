import { FileTreePanel } from "@/components/FileTreePanel";
import { selectFile, useClaudeFiles } from "@/features/claude-files";

/** The ~/.claude file tree beside Files. */
export function ClaudeFilesPanel() {
  const selected = useClaudeFiles((s) => s.selectedFile);
  return <FileTreePanel selected={selected} onSelect={selectFile} />;
}
