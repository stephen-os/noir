import { useQuery } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import { useChange } from "@/shared/hooks/useChange";

const KEY = ["status-hooks-installed"];

/** Whether noir's status hooks are in ~/.claude/settings.json. */
export function useStatusHooksInstalled() {
  return useQuery({ queryKey: KEY, queryFn: () => ipc.statusHooksInstalled() });
}

/** Installs (true) or removes (false) noir's status hooks; every other hook stays as it is. */
export function useSetStatusHooks() {
  return useChange(KEY, (install: boolean) =>
    install ? ipc.statusHooksInstall() : ipc.statusHooksUninstall(),
  );
}
