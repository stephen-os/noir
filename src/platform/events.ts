import type { EventCallback, UnlistenFn } from "@tauri-apps/api/event";

export { events } from "./ipc/bindings";

/** A typed backend event from bindings.ts, e.g. `events.statusUpdate`. */
interface BackendEvent<T> {
  listen(handler: EventCallback<T>): Promise<UnlistenFn>;
}

/**
 * Calls `handler` with each payload of `event` until the returned function is
 * called. That function can run before the listener is registered (a React
 * effect cleaning up straight away); the listener is then removed as soon as
 * it is.
 */
export function subscribe<T>(event: BackendEvent<T>, handler: (payload: T) => void): () => void {
  let stopped = false;
  let unlisten: UnlistenFn | undefined;
  event
    .listen((e) => {
      if (!stopped) handler(e.payload);
    })
    .then((un) => {
      if (stopped) un();
      else unlisten = un;
    })
    .catch((e: unknown) => console.error("[noir] subscribe failed:", e));
  return () => {
    stopped = true;
    unlisten?.();
  };
}
