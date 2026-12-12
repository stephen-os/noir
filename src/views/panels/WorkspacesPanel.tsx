import {
  forgetProject,
  forgetSession,
  retitleSession,
  selectSession,
  useSessions,
} from "@/features/sessions";
import { WorkspacePanel, selectWorkspace } from "@/features/workspaces";
import { go } from "@/shared/navigation";
import { openCardIn, resumeInCard } from "../actions";

/** The workspace list beside Code and Threads, where conversations are opened and managed. */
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
      onResumeSession={resumeInCard}
      onNewThread={openCardIn}
      onFolderAdded={() => go("code")}
      onSessionRenamed={(session, title) => retitleSession(session.id, title)}
      onSessionDeleted={forgetSession}
      onProjectHidden={forgetProject}
    />
  );
}
