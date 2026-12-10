import { useMemo } from "react";
import { WorkspaceSidebar } from "@/components/WorkspaceSidebar";
import { selectSession, useSessions } from "@/features/sessions";
import { removeFolder, selectWorkspace, useWorkspaces } from "@/features/workspaces";
import { go } from "@/shared/navigation";
import { addWorkspace, openCardIn, resumeInCard } from "../actions";

/** The workspace list beside Code and Threads. */
export function WorkspacesPanel() {
  const { selectedPath, pickedFolders, hiddenProjects } = useWorkspaces();
  const selectedSessionId = useSessions((s) => s.selected?.id);
  const hidden = useMemo(() => new Set(hiddenProjects), [hiddenProjects]);

  return (
    <WorkspaceSidebar
      activePath={selectedPath ?? undefined}
      activeSessionId={selectedSessionId}
      extraWorkspaces={pickedFolders}
      hiddenProjects={hidden}
      onSelect={(p) => selectWorkspace(p.path)}
      onAddWorkspace={addWorkspace}
      onRemoveWorkspace={removeFolder}
      onOpenSession={(s, p) => {
        selectWorkspace(p.path);
        selectSession(s);
        go("threads");
      }}
      onOpenTerminal={(p) => openCardIn(p.path)}
      onResumeInTerminal={(s, p) => resumeInCard(s, p.path)}
    />
  );
}
