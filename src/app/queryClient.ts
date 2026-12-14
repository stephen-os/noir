import { QueryClient } from "@tanstack/react-query";

/**
 * The backend-data cache for this window (docs/architecture.md D4). Queries are
 * local IPC, so a failure is retried once (a file caught mid-write), not three
 * times with backoff, which only kept the error hidden for about 7 s.
 */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1 } },
});
