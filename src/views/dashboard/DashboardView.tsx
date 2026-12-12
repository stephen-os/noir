import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { focusAgent } from "@/features/agents";
import { useStatusHooksInstalled } from "@/features/hooks";
import { StatusLegend, StatusList, useSessionStatuses } from "@/features/status";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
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
          noir's status hooks aren't installed, so no session shows as needing you.{" "}
          <button onClick={() => go("hooks")} className="underline hover:text-foreground">
            Install them in Hooks
          </button>
        </p>
      )}
      {notice && <p className="text-xs text-muted-foreground">{notice}</p>}

      {statuses.isPending ? (
        <LoadingState />
      ) : statuses.isError ? (
        <ErrorState
          title="Couldn't read the sessions"
          error={statuses.error}
          onRetry={() => void statuses.refetch()}
        />
      ) : statuses.data.length === 0 ? (
        <EmptyState
          title="No Claude Code sessions yet"
          description="Sessions show up here as soon as one starts writing to ~/.claude/projects."
        />
      ) : (
        <StatusList sessions={statuses.data} onJump={(s) => jump(s.session_id)} />
      )}
    </ViewLayout>
  );
}
