import { useQuery } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";

/** Those of a card's earlier sessions still on disk, read while `enabled` (its history menu is open). */
export function useEarlierSessions(ids: string[], enabled: boolean) {
  return useQuery({
    queryKey: ["earlier-sessions", ids],
    queryFn: () => ipc.sessionsDescribe(ids),
    enabled,
  });
}

/** Your home folder: where a card opens when no workspace is selected. */
export function useHomeDirectory(): string | undefined {
  return useQuery({
    queryKey: ["home-directory"],
    queryFn: () => ipc.homeDirectoryGet(),
    staleTime: Infinity,
  }).data;
}
