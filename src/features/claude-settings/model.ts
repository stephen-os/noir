import type { Value } from "@/platform/ipc";
import { toRecord, type KeyValue } from "@/shared/components/KeyValueEditor";

/** settings.json's top level. */
export type Settings = { [key: string]: Value };
/** What a section saves: top-level keys to set, `null` to remove one. `permissions` merges per list. */
export type Patch = { [key: string]: Value };

const isObject = (v: Value | undefined): v is Settings =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** settings.json as an object; anything else reads as empty. */
export function asSettings(v: Value | undefined): Settings {
  return isObject(v) ? v : {};
}

/** The `keys` whose value in `draft` differs from `loaded`; a key missing from `draft` is removed. */
export function keysPatch(loaded: Settings, draft: Settings, keys: string[]): Patch {
  const patch: Patch = {};
  for (const key of keys) {
    if (!same(loaded[key], draft[key])) patch[key] = draft[key] ?? null;
  }
  return patch;
}

export type RuleKind = "allow" | "ask" | "deny";
export const RULE_KINDS: RuleKind[] = ["allow", "ask", "deny"];

/** One of the permission lists, as strings. */
export function rulesOf(settings: Settings, kind: RuleKind): string[] {
  const list = asSettings(settings.permissions)[kind];
  return Array.isArray(list) ? list.filter((r): r is string => typeof r === "string") : [];
}

/** The permission lists that changed (blank rules dropped), so the backend keeps the rest. */
export function permissionsPatch(loaded: Settings, lists: Record<RuleKind, string[]>): Patch {
  const changed: Settings = {};
  for (const kind of RULE_KINDS) {
    const rules = lists[kind].map((r) => r.trim()).filter(Boolean);
    if (!same(rulesOf(loaded, kind), rules)) changed[kind] = rules;
  }
  return Object.keys(changed).length > 0 ? { permissions: changed } : {};
}

/** The `env` map as editor rows. */
export function envRows(settings: Settings): KeyValue[] {
  return Object.entries(asSettings(settings.env)).map(([key, value]) => ({
    key,
    value: typeof value === "string" ? value : JSON.stringify(value),
  }));
}

/** `env` when it changed. Rows without a key are dropped; empty values are kept. */
export function envPatch(loaded: Settings, rows: KeyValue[]): Patch {
  const env = toRecord(rows);
  return same(asSettings(loaded.env), env) ? {} : { env };
}
