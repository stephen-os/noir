import type { ClaudeSettings } from "@/lib/api";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The settings.json keys the user changed since load, as a patch for
 * `save_claude_settings`: `null` removes a key, and `permissions` only carries
 * the lists that changed so the backend can merge it.
 */
export function buildSettingsPatch(
  loaded: ClaudeSettings,
  edited: ClaudeSettings,
  allow: string[],
  deny: string[],
  env: Record<string, string>,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(loaded), ...Object.keys(edited)])) {
    if (key === "permissions" || key === "env") continue;
    if (!same(loaded[key], edited[key])) patch[key] = edited[key] ?? null;
  }
  const permissions: Record<string, string[]> = {};
  if (!same(loaded.permissions?.allow ?? [], allow)) permissions.allow = allow;
  if (!same(loaded.permissions?.deny ?? [], deny)) permissions.deny = deny;
  if (Object.keys(permissions).length > 0) patch.permissions = permissions;
  if (!same(loaded.env ?? {}, env)) patch.env = env;
  return patch;
}
