import { pickFolder } from "@/platform/window";
import { addFolder } from "./workspaces.store";

/** Asks for a folder and adds it to the panel. Resolves to the folder, or `null` when cancelled. */
export async function addPickedFolder(): Promise<string | null> {
  const path = await pickFolder();
  if (path) addFolder(path);
  return path;
}
