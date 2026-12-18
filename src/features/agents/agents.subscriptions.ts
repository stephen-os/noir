import { events, subscribe } from "@/platform/events";
import { ipc } from "@/platform/ipc";
import { logError } from "@/shared/lib/logError";
import {
  closeCardSession,
  endCardSession,
  setCardActivity,
  setCardSession,
  useAgents,
} from "./agents.store";
import type { Card } from "./model";

/**
 * Keeps the cards in step with the backend: what each agent is doing and when
 * claude exits come in from the hooks, the session it moves to from the hooks or
 * its claude; the cards' names go out for notifications, and their sessions so
 * noir can follow each card's claude. Returns the function that stops it.
 */
export function startAgentSubscriptions(): () => void {
  const register = (cards: Card[]) =>
    ipc
      .cardsRegister(cards.map((c) => ({ id: c.id, name: c.name, session_id: c.sessionId })))
      .catch(logError("register cards"));
  register(useAgents.getState().cards);
  const stops = [
    subscribe(events.agentActivity, (e) => setCardActivity(e.agentId, e.activity)),
    subscribe(events.agentSession, (e) => e.sessionId && setCardSession(e.agentId, e.sessionId)),
    subscribe(events.agentSessionEnded, endCardSession),
    subscribe(events.agentSessionClosed, closeCardSession),
    useAgents.subscribe((now, before) => {
      if (now.cards !== before.cards) register(now.cards);
    }),
  ];
  return () => stops.forEach((stop) => stop());
}
