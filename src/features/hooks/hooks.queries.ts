import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type Value } from "@/platform/ipc";
import type { HookEvent, HookMatcher, HookScope } from "./model";

const key = (scope: HookScope, projectPath: string | null) => ["hooks", scope, projectPath];

/**
 * A scope's hooks (without noir's own). Project and local scopes need a folder.
 * Not re-read on window focus, so a re-read never replaces unsaved edits.
 */
export function useHooksConfig(scope: HookScope, projectPath: string | null) {
  return useQuery({
    queryKey: key(scope, projectPath),
    queryFn: () => ipc.getHooksConfig(scope, projectPath),
    enabled: scope === "user" || !!projectPath,
    refetchOnWindowFocus: false,
  });
}

/** Saves a scope's hooks; the backend merges them per event and keeps noir's own. */
export function useSaveHooks(scope: HookScope, projectPath: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (hooks: Record<HookEvent, HookMatcher[]>) =>
      ipc.updateHooksConfig(scope, hooks as unknown as Record<string, Value>, projectPath),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key(scope, projectPath) }),
  });
}
