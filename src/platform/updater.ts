import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";

export type { Update };

/** The version of noir that's running. */
export const appVersion = (): Promise<string> => getVersion();

/** A newer signed release on GitHub (its version, notes, and how to install it), or null. */
export const findUpdate = (): Promise<Update | null> => check();

/**
 * Downloads and installs an update, then restarts into it. noir closes while
 * the installer replaces it, which ends every agent card's terminal.
 */
export async function installAndRestart(update: Update): Promise<void> {
  await update.downloadAndInstall();
  await relaunch();
}
