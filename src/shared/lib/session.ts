import type { Session } from "@/platform/ipc";

/**
 * What a session is called, everywhere it's shown: the name you gave it, else its
 * first prompt, else its id. The Dashboard's titles follow the same rule (backend).
 */
export function sessionTitle(session: Session): string {
  return session.title || session.first_message || session.id;
}
