import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";

const KEY = ["status-hooks-installed"];

/** Whether noir's status hooks are in ~/.claude/settings.json. */
export function useStatusHooksInstalled() {
  return useQuery({ queryKey: KEY, queryFn: () => ipc.statusHooksInstalled() });
}

/** Installs (true) or removes (false) noir's status hooks; every other hook stays as it is. */
export function useSetStatusHooks() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (install: boolean) =>
      install ? ipc.statusHooksInstall() : ipc.statusHooksUninstall(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
