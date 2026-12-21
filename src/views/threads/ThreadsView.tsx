import { useCardWithSession } from "@/features/agents";
import {
  ThreadTranscript,
  selectSession,
  useDeleteSession,
  useRenameSession,
  useSession,
  useSessions,
} from "@/features/sessions";
import { EmptyState } from "@/shared/components/EmptyState";
import { resumeInCard, switchCardTo } from "../actions";

/** The conversation picked in the workspace panel. */
export function ThreadsView() {
  const { data: session, isLoading } = useSession(useSessions((s) => s.selected));
  const rename = useRenameSession();
  const remove = useDeleteSession();
  const card = useCardWithSession(session?.id);
  if (isLoading) return null;
  if (!session) {
    return (
      <EmptyState
        title="No conversation selected"
        description="Pick one in the workspace panel. Double-click it to resume it in a card."
      />
    );
  }
  const ids = { projectId: session.project_id, sessionId: session.id };
  // The mutations outlive switching sessions: show only this one's failure.
  const ownError = (m: typeof rename | typeof remove) =>
    m.variables?.sessionId === session.id ? m.error : null;
  // Keyed by session, so switching starts fresh with nothing left over.
  return (
    <ThreadTranscript
      key={session.id}
      session={session}
      onResume={() => resumeInCard(session)}
      onClose={() => selectSession(null)}
      onRename={(title) => rename.mutate({ ...ids, title })}
      onDelete={() => remove.mutate(ids, { onSuccess: () => selectSession(null) })}
      error={ownError(rename) ?? ownError(remove)}
      trimActions={{
        cardName: card?.name ?? null,
        switchCard: (copy) => card && switchCardTo(card.key, copy),
        openInCard: (copy) => resumeInCard(copy),
      }}
    />
  );
}
