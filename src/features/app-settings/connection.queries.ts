import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ipc, type ProxySettings } from "@/platform/ipc";
import { useChange } from "@/shared/hooks/useChange";

const BINARY_KEY = ["claude-binary"];
const PROXY_KEY = ["proxy"];

/** The `claude` executable chosen for saved agents and MCP; `null` means auto-detect. */
export function useClaudeBinaryPath() {
  return useQuery({ queryKey: BINARY_KEY, queryFn: () => ipc.getClaudeBinaryPath() });
}

/** The `claude` executables found on this machine, the preferred one first. */
export function useClaudeInstallations() {
  return useQuery({
    queryKey: [...BINARY_KEY, "installations"],
    queryFn: () => ipc.listClaudeInstallations(),
    staleTime: Infinity,
  });
}

export function useSetClaudeBinaryPath() {
  return useChange(BINARY_KEY, (path: string) => ipc.setClaudeBinaryPath(path));
}

export function useProxySettings() {
  return useQuery({ queryKey: PROXY_KEY, queryFn: () => ipc.getProxySettings() });
}

/** Saves the proxy; the backend applies it to noir and every process it starts. */
export function useSaveProxySettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: ProxySettings) => ipc.saveProxySettings(settings),
    onSuccess: (_, settings) => queryClient.setQueryData(PROXY_KEY, settings),
  });
}
