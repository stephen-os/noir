import { ThreadTranscript, selectSession, useSessions } from "@/features/sessions";
import { EmptyState } from "@/shared/components/EmptyState";
import { resumeInCard } from "../actions";

/** The conversation picked in the workspace panel. */
export function ThreadsView() {
  const session = useSessions((s) => s.selected);
  if (!session) {
    return (
      <EmptyState
        title="No conversation selected"
        description="Pick one in the workspace panel. Double-click it to resume it in a card."
      />
    );
  }
  // Keyed by session, so switching starts at the top with nothing left over.
  return (
    <ThreadTranscript
      key={session.id}
      session={session}
      onResume={() => resumeInCard(session)}
      onClose={() => selectSession(null)}
    />
  );
}
