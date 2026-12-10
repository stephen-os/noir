import { DashboardView as Dashboard } from "@/components/DashboardView";
import { focusAgent } from "@/features/agents";
import { go } from "@/shared/navigation";

/** Live status of every Claude session, and noir's notification settings. */
export function DashboardView() {
  return (
    <Dashboard
      onBack={() => go("code")}
      onJump={(sessionId) => {
        go("code");
        focusAgent({ sessionId });
      }}
    />
  );
}
