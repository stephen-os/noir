import {
  SessionList,
  forgetProject,
  forgetSession,
  selectSession,
  useSessions,
} from "@/features/sessions";
import { WorkspacePanel, selectWorkspace } from "@/features/workspaces";
import { go } from "@/shared/navigation";
import { openCardIn, resumeInCard } from "../actions";

/** The workspace list beside Code and Threads, where conversations are opened and managed. */
export function WorkspacesPanel() {
  const activeSessionId = useSessions((s) => s.selected?.sessionId);
  return (
    <WorkspacePanel
      renderSessions={(project, path, gone) => (
        <SessionList
          project={project}
          activeSessionId={activeSessionId}
          onOpen={(session) => {
            selectWorkspace(path);
            selectSession({ projectId: session.project_id, sessionId: session.id });
            go("threads");
          }}
          onResume={(session) => resumeInCard(session, path)}
          onNewThread={gone ? undefined : () => openCardIn(path)}
          onDeleted={forgetSession}
        />
      )}
      onNewThread={openCardIn}
      onFolderAdded={() => go("code")}
      onProjectHidden={forgetProject}
    />
  );
}
