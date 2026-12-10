// Wiring shared by several views: each action spans features and navigation.
import { openAgent, resumeCommand } from "@/features/agents";
import { addFolder, selectWorkspace } from "@/features/workspaces";
import type { Session } from "@/platform/ipc";
import { go } from "@/shared/navigation";

/** Selects a workspace and shows it in Code. */
export function showWorkspace(path: string) {
  selectWorkspace(path);
  go("code");
}

/** Adds a folder to the workspaces and shows it in Code. */
export function addWorkspace(path: string) {
  addFolder(path);
  go("code");
}

/** Opens a new agent card in a workspace. */
export function openCardIn(path: string) {
  showWorkspace(path);
  openAgent({ cwd: path });
}

/** Opens a new agent card that resumes `session`, with `workspacePath` selected. */
export function resumeInCard(session: Session, workspacePath = session.project_path) {
  showWorkspace(workspacePath);
  openAgent({
    cwd: session.project_path || workspacePath,
    initCommand: resumeCommand(session.id),
  });
}
