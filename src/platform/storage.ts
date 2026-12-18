import type { z } from "zod";
import { ipc, type Value } from "./ipc";

/** noir's keys; anything else in localStorage isn't noir's. */
const PREFIX = "noir:";

/** Whether saves also go to ~/.noir/state.json: once `loadStoredValues` has read it. */
let toFile = false;

function noirKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys;
}

/**
 * Puts noir's saved values back from ~/.noir/state.json, before anything reads
 * them (#33). localStorage keeps a working copy, but WebView2 can wipe it after
 * noir is killed outright, so the file is the one that counts. On a first start
 * there's no file yet, and what localStorage holds moves into it. If the file
 * can't be read, nothing is saved to it, so it's never overwritten with less.
 */
export async function loadStoredValues(): Promise<void> {
  let saved: Partial<Record<string, Value>> | null;
  try {
    saved = await ipc.uiStateLoad();
  } catch (e) {
    console.error("[noir] couldn't read the saved state; using localStorage alone:", e);
    return;
  }
  try {
    if (saved) {
      for (const key of noirKeys()) if (!(key in saved)) localStorage.removeItem(key);
      for (const [key, value] of Object.entries(saved)) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } else {
      for (const key of noirKeys()) {
        const text = localStorage.getItem(key);
        if (text !== null) await ipc.uiStateSave(key, JSON.parse(text) as Value);
      }
    }
  } catch (e) {
    console.error("[noir] couldn't restore the saved state:", e);
    return;
  }
  toFile = true;
}

function saveToFile(key: string, value: unknown) {
  if (!toFile) return;
  ipc
    .uiStateSave(key, (value ?? null) as Value)
    .catch((e: unknown) => console.error(`[noir] couldn't save ${key} to state.json:`, e));
}

/** One value kept in localStorage under its own key (docs/architecture.md D3). */
export interface StoredValue<T> {
  /** The saved value, or the fallback when there's none or it can't be used. */
  load(): T;
  save(value: T): void;
  remove(): void;
}

interface Options<T> {
  key: string;
  /** What a saved value must look like; anything else isn't used. */
  schema: z.ZodType<T, z.ZodTypeDef, unknown>;
  fallback: T;
  /**
   * Converts a value saved in an older shape. The result is checked against
   * `schema` again and saved, so the conversion runs once.
   */
  migrate?: (old: unknown) => unknown;
}

/**
 * A localStorage value that's checked when it's read, and kept in
 * ~/.noir/state.json too (`loadStoredValues`). A value that doesn't fit the
 * schema goes through `migrate`; if it still doesn't fit, the fallback is used,
 * so a bad value never reaches the app.
 */
export function storedValue<T>({ key, schema, fallback, migrate }: Options<T>): StoredValue<T> {
  const save = (value: T) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error(`[noir] couldn't save ${key}:`, e);
    }
    saveToFile(key, value);
  };

  const load = (): T => {
    let saved: unknown;
    try {
      const text = localStorage.getItem(key);
      if (text === null) return fallback;
      saved = JSON.parse(text);
    } catch (e) {
      console.warn(`[noir] couldn't read ${key}:`, e);
      return fallback;
    }
    const current = schema.safeParse(saved);
    if (current.success) return current.data;
    const migrated = migrate && schema.safeParse(migrate(saved));
    if (migrated?.success) {
      save(migrated.data);
      return migrated.data;
    }
    console.warn(`[noir] ignoring a saved ${key} in an unknown format`);
    return fallback;
  };

  const remove = () => {
    try {
      localStorage.removeItem(key);
    } catch (e) {
      console.error(`[noir] couldn't remove ${key}:`, e);
    }
    saveToFile(key, null);
  };

  return { load, save, remove };
}
