import type { z } from "zod";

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
 * A localStorage value that's checked when it's read. A value that doesn't fit
 * the schema goes through `migrate`; if it still doesn't fit, the fallback is
 * used, so a bad value never reaches the app.
 */
export function storedValue<T>({ key, schema, fallback, migrate }: Options<T>): StoredValue<T> {
  const save = (value: T) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error(`[noir] couldn't save ${key}:`, e);
    }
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
  };

  return { load, save, remove };
}
