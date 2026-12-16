import { useQuery } from "@tanstack/react-query";
import { appVersion } from "@/platform/updater";

/** The version of noir that's running (undefined while it's read). */
export function useAppVersion(): string | undefined {
  return useQuery({ queryKey: ["app-version"], queryFn: appVersion, staleTime: Infinity }).data;
}
