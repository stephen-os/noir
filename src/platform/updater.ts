import { ask } from "@tauri-apps/plugin-dialog";
import { relaunch } from "@tauri-apps/plugin-process";
import { check } from "@tauri-apps/plugin-updater";

/**
 * Checks GitHub for a newer release and, if one exists, asks before installing.
 * We prompt rather than auto-install: installing relaunches noir, which closes
 * every running agent terminal, so the user gets to pick the moment.
 */
export async function checkForUpdate(): Promise<void> {
  const update = await check();
  if (!update) return;

  const confirmed = await ask(
    `noir ${update.version} is available — you have ${update.currentVersion}.\n\n` +
      "Install now? noir will restart and any running agents will close.",
    {
      title: "Update available",
      kind: "info",
      okLabel: "Install and restart",
      cancelLabel: "Later",
    },
  );
  if (!confirmed) return;

  await update.downloadAndInstall();
  await relaunch();
}
