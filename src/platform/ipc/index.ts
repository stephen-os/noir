import { Channel } from "@tauri-apps/api/core";
import { commands, type AppError } from "./bindings";

export type * from "./bindings";

/** A channel for a command that streams back to the caller; each message goes to `onMessage`. */
export function createChannel<T>(onMessage: (message: T) => void): Channel<T> {
  return new Channel<T>(onMessage);
}

/** A failed command: the backend's `AppError` message, with its `kind` kept. */
export type BackendError = Error & { kind?: AppError["kind"] };

function isAppError(e: unknown): e is AppError {
  return typeof e === "object" && e !== null && "kind" in e && "message" in e;
}

/** A backend failure as an `Error`: commands reject with an `AppError` (`{ kind, message }`). */
export function toError(e: unknown): BackendError {
  if (e instanceof Error) return e;
  if (isAppError(e)) return Object.assign(new Error(e.message), { kind: e.kind });
  return new Error(String(e));
}

type AsyncFns = Record<string, (...args: never[]) => Promise<unknown>>;

/** The same functions, each rejecting with an `Error` instead of whatever it threw. */
export function withErrors<T extends AsyncFns>(fns: T): T {
  return Object.fromEntries(
    Object.entries(fns).map(([name, fn]) => [
      name,
      (...args: never[]) =>
        fn(...args).catch((e: unknown) => {
          throw toError(e);
        }),
    ]),
  ) as T;
}

/** The backend's commands, generated from Rust (docs/architecture.md D5). */
export const ipc = withErrors(commands);
