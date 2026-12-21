// Wiring shared by several views: each action spans features and navigation.
import { focusAgent, openAgent, resumeEarlier } from "@/features/agents";
import { showSessionContext } from "@/features/sessions";
import { selectWorkspace } from "@/features/workspaces";
import type { Session } from "@/platform/ipc";
import { logError } from "@/shared/lib/logError";
import { go } from "@/shared/navigation";

/** Selects a workspace and shows it in Code. */
function showWorkspace(path: string) {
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
  openAgent({ cwd: session.project_path || workspacePath, sessionId: session.id });
}

/**
 * Restarts a card in another session (a trimmed copy of its own) and shows it.
 * The session it ran goes to its history menu.
 */
export function switchCardTo(cardKey: string, session: Session) {
  showWorkspace(session.project_path);
  resumeEarlier(cardKey, session.id);
  focusAgent({ sessionId: session.id });
}

/**
 * Shows a card's conversation in Threads, as Context, to trim it. A card that
 * hasn't sent anything yet has nothing to show, and stays where it is.
 */
export function trimInThreads(sessionId: string) {
  showSessionContext(sessionId)
    .then((found) => found && go("threads"))
    .catch(logError("show a card's context"));
}
