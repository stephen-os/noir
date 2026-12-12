import type { Session, Value } from "@/platform/ipc";
import type { ClaudeStreamMessage } from "@/shared/transcript";

/** A session transcript's JSONL entries as messages; anything that isn't an entry is skipped. */
export function toTranscript(history: Value[]): ClaudeStreamMessage[] {
  return history.filter(
    (entry) =>
      typeof entry === "object" &&
      entry !== null &&
      !Array.isArray(entry) &&
      typeof entry.type === "string",
  ) as ClaudeStreamMessage[];
}

/** What a session is called: the name you gave it, else its first message, else its id. */
export function sessionTitle(session: Session): string {
  return session.title || session.first_message || session.id;
}
