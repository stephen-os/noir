import { describe, expect, it, vi } from "vitest";
import type { EventCallback, UnlistenFn } from "@tauri-apps/api/event";
import { subscribe } from "./events";

/** A stand-in for a generated event: `emit` delivers, `register` finishes listen(). */
function fakeEvent<T>() {
  let callback: EventCallback<T> | undefined;
  let register!: () => void;
  const unlisten = vi.fn<UnlistenFn>();
  const event = {
    listen: (cb: EventCallback<T>) => {
      callback = cb;
      return new Promise<UnlistenFn>((resolve) => {
        register = () => resolve(unlisten);
      });
    },
  };
  const emit = (payload: T) => callback?.({ event: "test", id: 1, payload });
  return { event, emit, register: () => register(), unlisten };
}

const settle = () => new Promise((r) => setTimeout(r));

describe("subscribe", () => {
  it("passes each payload to the handler", async () => {
    const f = fakeEvent<number>();
    const handler = vi.fn();
    subscribe(f.event, handler);
    f.register();
    await settle();
    f.emit(1);
    f.emit(2);
    expect(handler.mock.calls).toEqual([[1], [2]]);
  });

  it("removes the listener when unsubscribed", async () => {
    const f = fakeEvent<number>();
    const handler = vi.fn();
    const stop = subscribe(f.event, handler);
    f.register();
    await settle();
    stop();
    f.emit(1);
    expect(f.unlisten).toHaveBeenCalledOnce();
    expect(handler).not.toHaveBeenCalled();
  });

  it("removes the listener once registered when unsubscribed before that", async () => {
    const f = fakeEvent<number>();
    const handler = vi.fn();
    const stop = subscribe(f.event, handler);
    stop();
    f.emit(1);
    f.register();
    await settle();
    expect(f.unlisten).toHaveBeenCalledOnce();
    expect(handler).not.toHaveBeenCalled();
  });
});
