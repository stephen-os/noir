import { notifyWithButton } from "@/platform/notifications";
import { findUpdate, installAndRestart, type Update } from "@/platform/updater";
import { logError } from "@/shared/lib/logError";
import { keepReleaseNotes } from "./releaseNotes";

/** Installs an update and restarts into it, keeping its notes for the new version's first start. */
export async function installUpdate(update: Update): Promise<void> {
  keepReleaseNotes({ version: update.version, notes: update.body ?? "" });
  await installAndRestart(update);
}

let announced: Promise<void> | undefined;

/**
 * Checks GitHub for a newer release and, if there is one, says so with a
 * Windows notification ("1.0.1 → 1.1.0") whose button installs it. Once per
 * run: noir checks only at startup (and when you ask, in Preferences).
 */
export function announceUpdate(): Promise<void> {
  announced ??= findUpdate().then(async (update) => {
    if (!update) return;
    await notifyWithButton({
      id: "noir-update",
      title: "Noir — update available",
      body: `${update.currentVersion} → ${update.version}`,
      button: "Install and restart",
      onClick: () => void installUpdate(update).catch(logError("install update")),
    });
  });
  return announced;
}
