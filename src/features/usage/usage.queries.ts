import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ipc } from "@/platform/ipc";
import { rangeStart, type Range } from "./model";

/**
 * Usage for a range. Reading every transcript takes a moment, so a result stays
 * fresh for a minute, and the last range stays on screen while the next loads.
 */
export function useUsage(range: Range) {
  return useQuery({
    queryKey: ["usage", range],
    queryFn: () => ipc.usageStats(rangeStart(range), null),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
}
