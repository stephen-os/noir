import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import { asSettings, type Patch } from "./model";

const SETTINGS = ["claude-settings"];

/**
 * ~/.claude/settings.json. Read when the view opens, not on window focus, so a
 * re-read never replaces a section's unsaved edits.
 */
export function useClaudeSettings() {
  return useQuery({
    queryKey: SETTINGS,
    queryFn: async () => asSettings(await ipc.claudeSettingsGet()),
    refetchOnWindowFocus: false,
  });
}

/** Merges a section's patch into settings.json; the result is the file as written. */
export function useSaveClaudeSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: Patch) => ipc.claudeSettingsSave(patch),
    onSuccess: (written) => queryClient.setQueryData(SETTINGS, asSettings(written)),
  });
}
