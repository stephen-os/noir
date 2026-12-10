import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ipc, type Appearance, type Theme } from "@/platform/ipc";
import { storedValue } from "@/platform/storage";
import { applyTheme, type CustomColors } from "@/shared/theme";
import { withDefaults, type FullAppearance } from "./model";

const KEY = ["appearance"];

/**
 * The appearance last applied, kept for the first paint of the next start so
 * the theme and intro don't flicker while the backend answers. The backend's
 * prefs.json stays the source of truth.
 */
const lastApplied = storedValue({
  key: "noir:appearance",
  schema: z
    .object({
      theme: z.enum(["dark", "gray", "light", "custom"]),
      customColors: z.record(z.string()),
      startupIntro: z.boolean(),
    })
    .transform(withDefaults),
  fallback: withDefaults({}),
});

let firstPaint: FullAppearance | undefined;
/** The appearance to show before the backend answers. */
export function cachedAppearance(): FullAppearance {
  return (firstPaint ??= lastApplied.load());
}

export function useAppearance(): FullAppearance {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => withDefaults(await ipc.appearanceGet()),
    placeholderData: cachedAppearance,
    // Changes arrive through `receiveAppearance`, so it never needs refetching.
    staleTime: Infinity,
  });
  return data ?? cachedAppearance();
}

/** Applies the appearance to this window whenever it changes. */
export function useApplyAppearance() {
  const appearance = useAppearance();
  useEffect(() => {
    applyTheme(appearance.theme, appearance.customColors);
    lastApplied.save(appearance);
  }, [appearance]);
}

/** Saves an appearance; this window shows it at once. */
export function useSetAppearance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: KEY,
    mutationFn: (appearance: FullAppearance) => ipc.appearanceSet(appearance),
    onMutate: (appearance) => {
      queryClient.setQueryData(KEY, appearance);
    },
    onError: (e) => {
      console.error("[noir] couldn't save the appearance:", e);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

/**
 * Takes an appearance the backend broadcast. While this window is saving one,
 * the echoes of its own earlier saves are ignored, so typing a colour doesn't
 * jump back a keystroke.
 */
export function receiveAppearance(queryClient: QueryClient, appearance: Appearance) {
  if (queryClient.isMutating({ mutationKey: KEY }) > 0) return;
  queryClient.setQueryData(KEY, withDefaults(appearance));
}

/** The theme and its setters (Settings, and the transcript's syntax colours). */
export function useTheme() {
  const appearance = useAppearance();
  const { mutate } = useSetAppearance();
  return {
    theme: appearance.theme,
    customColors: appearance.customColors,
    setTheme: (theme: Theme) => mutate({ ...appearance, theme }),
    setCustomColors: (colors: Partial<CustomColors>) =>
      mutate({ ...appearance, customColors: { ...appearance.customColors, ...colors } }),
  };
}
