import { useQuery } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";

/** Your home folder: where a card opens when no workspace is selected. */
export function useHomeDirectory(): string | undefined {
  return useQuery({
    queryKey: ["home-directory"],
    queryFn: () => ipc.homeDirectoryGet(),
    staleTime: Infinity,
  }).data;
}
