import { commands } from "./bindings";

export type * from "./bindings";

/** A backend failure as an `Error`: commands reject with the backend's message as a plain string. */
export function toError(e: unknown): Error {
  return e instanceof Error ? e : new Error(String(e));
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
