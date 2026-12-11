import { useQuery, type QueryClient } from "@tanstack/react-query";
import { ipc, type SessionStatus } from "@/platform/ipc";

const KEY = ["statuses"];

/** Every Claude session's status, newest first. Kept live by `receiveStatuses`. */
export function useSessionStatuses() {
  return useQuery({
    queryKey: KEY,
    queryFn: () => ipc.statusList(),
    staleTime: Infinity,
  });
}

/** Takes the snapshot the backend broadcasts (`status:update`) on every change and scan. */
export function receiveStatuses(queryClient: QueryClient, statuses: SessionStatus[]) {
  queryClient.setQueryData(KEY, statuses);
}
