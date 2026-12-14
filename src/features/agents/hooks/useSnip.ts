import { useCallback, useEffect, useRef, useState } from "react";
import { ipc } from "@/platform/ipc";
import type { Card } from "../model";

const NOTE_MS = 3000;

/**
 * The screenshot flow: Windows' snipping tool, then the saved PNG's path typed
 * into the card. `note` says how it went for a few seconds.
 */
export function useSnip() {
  const [snippingKey, setSnippingKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const snip = useCallback(async (card: Card) => {
    setSnippingKey(card.key);
    setNote(`Snipping for ${card.name}…`);
    try {
      const path = await ipc.captureSnip();
      await ipc.terminalWrite(card.id, `${path} `);
      setNote(`Inserted the screenshot into ${card.name}`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Snip cancelled");
    } finally {
      setSnippingKey(null);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setNote(null), NOTE_MS);
    }
  }, []);

  return { snip, snippingKey, note };
}
