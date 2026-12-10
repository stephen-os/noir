import { UsageDashboard } from "@/components/UsageDashboard";
import { go } from "@/shared/navigation";

/** Token usage and cost. */
export function UsageView() {
  return <UsageDashboard onBack={() => go("code")} />;
}
