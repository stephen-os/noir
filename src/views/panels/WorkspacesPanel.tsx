import { selectSession, useSessions } from "@/features/sessions";
import { WorkspacePanel, selectWorkspace } from "@/features/workspaces";
import { go } from "@/shared/navigation";
import { openCardIn, resumeInCard } from "../actions";

/** The workspace list beside Code and Threads. */
export function WorkspacesPanel() {
  const activeSessionId = useSessions((s) => s.selected?.id);
  return (
    <WorkspacePanel
      activeSessionId={activeSessionId}
      onOpenSession={(session, path) => {
        selectWorkspace(path);
        selectSession(session);
        go("threads");
      }}
      onOpenCard={openCardIn}
      onResumeSession={resumeInCard}
      onFolderAdded={() => go("code")}
    />
  );
}
