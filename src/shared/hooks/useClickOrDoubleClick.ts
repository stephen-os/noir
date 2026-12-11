import { useEffect, useRef } from "react";

/**
 * Tells a click from a double-click on the same item: `single` runs after a
 * short wait unless a double-click lands first, which runs `double` instead.
 * Returns a function giving an item's `onClick` / `onDoubleClick` handlers.
 * Waiting clicks are dropped on unmount.
 */
export function useClickOrDoubleClick(delayMs = 250) {
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return (id: string, single: () => void, double: () => void) => ({
    onClick: () => {
      if (timers.current.has(id)) return;
      timers.current.set(
        id,
        setTimeout(() => {
          timers.current.delete(id);
          single();
        }, delayMs),
      );
    },
    onDoubleClick: () => {
      const timer = timers.current.get(id);
      if (timer) {
        clearTimeout(timer);
        timers.current.delete(id);
      }
      double();
    },
  });
}
