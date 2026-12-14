import { getCurrentWindow } from "@tauri-apps/api/window";
import { open, save } from "@tauri-apps/plugin-dialog";
import { subscribe } from "./events";
import { ipc } from "./ipc";
import { tauriEvents } from "./ipc/bindings";

/** Whether this is the floating status widget's window (it runs the same bundle). */
export function isFloatingWindow(): boolean {
  return getCurrentWindow().label === "floating";
}

/** Minimizes the main window, or hides it to the tray when the tray is on. */
export function minimizeMainWindow(): Promise<void> {
  return ipc.minimizeMainWindow();
}

export async function toggleMaximize(): Promise<void> {
  const win = getCurrentWindow();
  return (await win.isMaximized()) ? win.unmaximize() : win.maximize();
}

export function isMaximized(): Promise<boolean> {
  return getCurrentWindow().isMaximized();
}

/** Calls `handler` after each resize of this window (maximize and restore too); returns the unsubscribe. */
export function onResized(handler: () => void): () => void {
  return subscribe(tauriEvents.windowResized(getCurrentWindow()), handler);
}

/** Closes this window. The main window hides to the tray instead of quitting. */
export function closeWindow(): Promise<void> {
  return getCurrentWindow().close();
}

export function hideWindow(): Promise<void> {
  return getCurrentWindow().hide();
}

export function toggleFloatingWidget(): Promise<null> {
  return ipc.toggleFloating();
}

/** Asks the user for a folder; `null` when they cancel. */
export async function pickFolder(): Promise<string | null> {
  const selected = await open({ directory: true, multiple: false });
  return typeof selected === "string" ? selected : null;
}

/** Asks the user for a JSON file to open; `null` when they cancel. */
export async function pickJsonFile(): Promise<string | null> {
  const selected = await open({
    multiple: false,
    filters: [{ name: "JSON", extensions: ["json"] }],
  });
  return typeof selected === "string" ? selected : null;
}

/** Asks the user where to save a JSON file, suggesting `defaultName`; `null` when they cancel. */
export function pickJsonSavePath(defaultName: string): Promise<string | null> {
  return save({ defaultPath: defaultName, filters: [{ name: "JSON", extensions: ["json"] }] });
}
