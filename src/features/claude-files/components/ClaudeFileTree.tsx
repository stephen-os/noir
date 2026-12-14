import { useState } from "react";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { ErrorState } from "@/shared/components/ErrorState";
import { PanelLayout } from "@/shared/components/PanelLayout";
import { baseName } from "@/shared/lib/paths";
import { useClaudeDir } from "../files.queries";
import { selectFile, useClaudeFiles } from "../files.store";
import { FolderContents } from "./TreeNode";

/** The ~/.claude tree. Opening another file asks first if the open one has unsaved edits. */
export function ClaudeFileTree() {
  const root = useClaudeDir();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const openFile = (path: string) => {
    const { draft } = useClaudeFiles.getState();
    if (!draft || draft.path === path) {
      selectFile(path);
      return;
    }
    setConfirmation({
      title: "Discard your changes?",
      description: `Your edits to ${baseName(draft.path)} aren't saved.`,
      confirmLabel: "Discard",
      onConfirm: () => selectFile(path),
    });
  };

  return (
    <PanelLayout title="~/.claude">
      {root.error ? (
        <ErrorState title="Couldn't find ~/.claude" error={root.error} />
      ) : (
        root.data && (
          <div className="pb-2">
            <FolderContents dir={root.data} depth={0} onOpenFile={openFile} />
          </div>
        )
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </PanelLayout>
  );
}
