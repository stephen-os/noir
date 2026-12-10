import { useMemo } from "react";
import { WorkspacesManager } from "@/components/WorkspacesManager";
import { removeFolder, toggleHidden, useWorkspaces } from "@/features/workspaces";
import { addWorkspace, showWorkspace } from "../actions";

/** Every workspace, including ones whose folder is gone, with history clean-up. */
export function WorkspacesView() {
  const pickedFolders = useWorkspaces((s) => s.pickedFolders);
  const hiddenProjects = useWorkspaces((s) => s.hiddenProjects);
  const hidden = useMemo(() => new Set(hiddenProjects), [hiddenProjects]);

  return (
    <WorkspacesManager
      extraWorkspaces={pickedFolders}
      hiddenProjects={hidden}
      onAddWorkspace={addWorkspace}
      onRemoveWorkspace={removeFolder}
      onToggleHidden={toggleHidden}
      onOpen={(p) => showWorkspace(p.path)}
    />
  );
}
