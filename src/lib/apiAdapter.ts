import { invoke } from "@tauri-apps/api/core";

/**
 * The single entry point api.ts uses to reach the Rust backend. Errors from
 * the command are passed through unchanged so callers see the real message.
 */
export function apiCall<T>(command: string, params?: Record<string, unknown>): Promise<T> {
  return invoke<T>(command, params);
}
