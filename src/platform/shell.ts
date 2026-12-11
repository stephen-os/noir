import { open } from "@tauri-apps/plugin-shell";

/** Opens a URL in the default browser. */
export function openUrl(url: string): Promise<void> {
  return open(url);
}
