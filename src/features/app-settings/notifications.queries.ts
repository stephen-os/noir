import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { ipc } from "@/platform/ipc";
import { storedValue } from "@/platform/storage";
import { logError } from "@/shared/lib/logError";
import {
  DEFAULT_NOTIFICATIONS,
  notificationsWithDefaults,
  type FullNotificationPrefs,
} from "./model";

const KEY = ["notifications"];

/** When noir gets your attention. The defaults stand in until the backend answers. */
export function useNotificationPrefs(): FullNotificationPrefs {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: async () => notificationsWithDefaults(await ipc.notificationsGet()),
    staleTime: Infinity,
  });
  return data ?? DEFAULT_NOTIFICATIONS;
}

export function useSetNotificationPrefs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: KEY,
    mutationFn: (prefs: FullNotificationPrefs) => ipc.notificationsSet(prefs),
    onMutate: (prefs) => {
      queryClient.setQueryData(KEY, prefs);
    },
    onError: (e) => {
      logError("couldn't save the notification settings")(e);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}

/** Where older versions kept these settings, in the browser storage. */
const legacy = storedValue({
  key: "noir:prefs",
  schema: z
    .object({
      cardHighlight: z.boolean(),
      notify: z.boolean(),
      tray: z.boolean(),
      notifyFinish: z.boolean(),
    })
    .partial()
    .nullable(),
  fallback: null,
});

/** Hands settings an older version kept in localStorage to the backend, once. */
export async function migrateLegacyNotificationPrefs(queryClient: QueryClient) {
  const old = legacy.load();
  if (!old) return;
  const current = notificationsWithDefaults(await ipc.notificationsGet());
  await ipc.notificationsSet({
    notify_on_attention: old.notify ?? current.notify_on_attention,
    tray_badge: old.tray ?? current.tray_badge,
    card_highlight: old.cardHighlight ?? current.card_highlight,
    notify_on_finish: old.notifyFinish ?? current.notify_on_finish,
  });
  legacy.remove();
  await queryClient.invalidateQueries({ queryKey: KEY });
}
