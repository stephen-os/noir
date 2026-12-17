import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { focusAgent } from "@/features/agents";
import { useStatusHooksInstalled } from "@/features/hooks";
import { StatusLegend, StatusList, useSessionStatuses } from "@/features/status";
import { QueryState } from "@/shared/components/QueryState";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { go } from "@/shared/navigation";
import { Button } from "@/shared/ui/button";

/** Live status of every Claude session; a session jumps to the card running it. */
export function DashboardView() {
  const statuses = useSessionStatuses();
  const hooksInstalled = useStatusHooksInstalled();
  const [notice, setNotice] = useState<string | null>(null);

  const jump = (sessionId: string) => {
    if (focusAgent({ sessionId })) {
      setNotice(null);
      go("code");
    } else setNotice("No card is running that session. Resume it from the workspace panel.");
  };

  return (
    <ViewLayout
      title="Dashboard"
      description={<StatusLegend sessions={statuses.data ?? []} />}
      actions={
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          title="Refresh"
          onClick={() => void statuses.refetch()}
        >
          <RefreshCw size={14} />
        </Button>
      }
    >
      {hooksInstalled.data === false && (
        <p className="text-xs text-muted-foreground">
          noir's status hooks aren't installed, so no session shows as needing you and cards
          can't pick their conversation back up after a restart.{" "}
          <button onClick={() => go("hooks")} className="underline hover:text-foreground">
            Install them in Hooks
          </button>
        </p>
      )}
      {notice && <p className="text-xs text-muted-foreground">{notice}</p>}

      <QueryState
        query={statuses}
        errorTitle="Couldn't read the sessions"
        isEmpty={(sessions) => sessions.length === 0}
        empty={{
          title: "No Claude Code sessions yet",
          description: "Sessions show up here as soon as one starts writing to ~/.claude/projects.",
        }}
      >
        {(sessions) => <StatusList sessions={sessions} onJump={(s) => jump(s.session_id)} />}
      </QueryState>
    </ViewLayout>
  );
}
