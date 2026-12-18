import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import { logError } from "@/shared/lib/logError";
import { DEFAULT_TERMINAL_TEXT, type FullTerminalText } from "@/shared/theme/terminalTheme";
import { terminalTextWithDefaults } from "./model";

const KEY = ["terminal-text"];

/**
 * How agent cards draw their text: undefined until the backend answers, so cards
 * can wait and start at their final size; the defaults if it can't.
 */
export function useTerminalText(): FullTerminalText | undefined {
  const { data, isError } = useQuery({
    queryKey: KEY,
    queryFn: async () => terminalTextWithDefaults(await ipc.terminalTextGet()),
    staleTime: Infinity,
  });
  return data ?? (isError ? DEFAULT_TERMINAL_TEXT : undefined);
}

/** Saves it; the cards and the preview change at once. */
export function useSetTerminalText() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: KEY,
    mutationFn: (text: FullTerminalText) => ipc.terminalTextSet(text),
    onMutate: (text) => {
      queryClient.setQueryData(KEY, text);
    },
    onError: (e) => {
      logError("couldn't save the terminal text settings")(e);
      void queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
}
