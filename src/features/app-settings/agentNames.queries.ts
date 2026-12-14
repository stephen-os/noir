import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";

const KEY = ["agent-names"];
const NONE: string[] = [];

/** The names you chose for new agent cards; empty means the built-in names. */
export function useAgentNames(): string[] {
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: () => ipc.agentNamesGet(),
    staleTime: Infinity,
  });
  return data ?? NONE;
}

/** Saves the names; the backend trims them and drops blanks and repeats. */
export function useSetAgentNames() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (names: string[]) => ipc.agentNamesSet(names),
    onSuccess: (saved) => queryClient.setQueryData(KEY, saved),
  });
}
