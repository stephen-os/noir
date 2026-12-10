import { FileEditorMain } from "@/components/FileEditorMain";
import { useClaudeFiles } from "@/features/claude-files";

/** The editor for the ~/.claude file picked in the panel. */
export function FilesView() {
  const path = useClaudeFiles((s) => s.selectedFile);
  return <FileEditorMain path={path} />;
}
