// Wiring shared by several views: each action spans features and navigation.
import { focusAgent, openAgent, resumeCommand } from "@/features/agents";
import { selectWorkspace } from "@/features/workspaces";
import type { Session } from "@/platform/ipc";
import { go } from "@/shared/navigation";

/** Selects a workspace and shows it in Code. */
export function showWorkspace(path: string) {
  selectWorkspace(path);
  go("code");
}

/** Opens a new agent card in a workspace. */
export function openCardIn(path: string) {
  showWorkspace(path);
  openAgent({ cwd: path });
}

/**
 * Shows `session` in a card, with `workspacePath` selected: the card already running
 * it if there is one (two claudes on one session would both write its transcript),
 * otherwise a new card that resumes it.
 */
export function resumeInCard(session: Session, workspacePath = session.project_path) {
  showWorkspace(workspacePath);
  if (focusAgent({ sessionId: session.id })) return;
  openAgent({
    cwd: session.project_path || workspacePath,
    initCommand: resumeCommand(session.id),
    sessionId: session.id,
  });
}
