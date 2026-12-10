import { invoke } from "@tauri-apps/api/core";
import { toError } from "@/platform/ipc";

/**
 * The single entry point api.ts uses to reach the Rust backend. Commands reject
 * with the plain string from `Err(String)`; it's wrapped in an Error so callers'
 * `err.message` shows the backend's message.
 */
export function apiCall<T>(command: string, params?: Record<string, unknown>): Promise<T> {
  return invoke<T>(command, params).catch((e: unknown) => {
    throw toError(e);
  });
}
