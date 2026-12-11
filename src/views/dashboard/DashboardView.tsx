import { DashboardView as Dashboard } from "@/components/DashboardView";
import { focusAgent } from "@/features/agents";
import { useStatusHooksInstalled } from "@/features/hooks";
import { go } from "@/shared/navigation";

/** Live status of every Claude session; a session jumps to its card. */
export function DashboardView() {
  const hooksInstalled = useStatusHooksInstalled();
  return (
    <Dashboard
      onBack={() => go("code")}
      onJump={(sessionId) => {
        go("code");
        focusAgent({ sessionId });
      }}
      detectionOff={hooksInstalled.data === false}
      onOpenHooks={() => go("hooks")}
    />
  );
}
