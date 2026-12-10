import { ThreadView } from "@/components/ThreadView";
import { useSessions } from "@/features/sessions";
import { go } from "@/shared/navigation";
import { resumeInCard } from "../actions";

/** The transcript of the session picked in the workspace panel. */
export function ThreadsView() {
  const session = useSessions((s) => s.selected);
  return (
    <ThreadView
      session={session}
      onBack={() => go("code")}
      onResume={session ? () => resumeInCard(session) : undefined}
    />
  );
}
