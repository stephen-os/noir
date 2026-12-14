import { events, subscribe } from "@/platform/events";
import { ipc } from "@/platform/ipc";
import { logError } from "@/shared/lib/logError";
import { endCardSession, setCardActivity, setCardSession, useAgents } from "./agents.store";
import type { Card } from "./model";

/**
 * Keeps the cards in step with the backend: what each agent is doing, which
 * session it runs and when claude exits come in from the hooks; the cards' names
 * go out, for notifications. Returns the function that stops it.
 */
export function startAgentSubscriptions(): () => void {
  const register = (cards: Card[]) =>
    ipc
      .registerAgents(cards.map((c) => ({ id: c.id, name: c.name })))
      .catch(logError("register agents"));
  register(useAgents.getState().cards);
  const stops = [
    subscribe(events.agentActivity, (e) => setCardActivity(e.agentId, e.activity)),
    subscribe(events.agentSession, (e) => e.sessionId && setCardSession(e.agentId, e.sessionId)),
    subscribe(events.agentSessionEnded, endCardSession),
    useAgents.subscribe((now, before) => {
      if (now.cards !== before.cards) register(now.cards);
    }),
  ];
  return () => stops.forEach((stop) => stop());
}
