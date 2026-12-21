import { create } from "zustand";
import { z } from "zod";
import type { Activity } from "@/platform/ipc";
import { storedValue } from "@/platform/storage";
import { reconcileTree, type Tree } from "./layout";
import { AGENT_NAMES, earlierSessions, nextAgentName, type Card } from "./model";

const cardSchema = z.object({
  key: z.string(),
  id: z.string(),
  name: z.string(),
  cwd: z.string().optional(),
  sessionId: z.string().optional(),
  kind: z.literal("terminal").optional(),
  fontSize: z.number().optional(),
  earlierSessions: z.array(z.string()).optional(),
});

const treeSchema: z.ZodType<Tree> = z.lazy(() =>
  z.union([
    z.string(),
    z.object({
      type: z.literal("split"),
      direction: z.enum(["row", "column"]),
      children: z.array(treeSchema),
      splitPercentages: z.array(z.number()).optional(),
    }),
    z.object({
      type: z.literal("tabs"),
      tabs: z.array(z.string()),
      activeTabIndex: z.number(),
    }),
  ]),
);

const savedCards = storedValue({ key: "noir:agents", schema: z.array(cardSchema), fallback: [] });
// Older versions saved "" for an empty layout; it reads as no layout.
const savedLayout = storedValue({
  key: "noir:mosaic",
  schema: treeSchema.nullable(),
  fallback: null,
});

interface AgentsState {
  cards: Card[];
  /** How the cards are tiled; its leaves are the cards' keys. */
  layout: Tree | null;
  fullscreenKey: string | null;
  /** What each card's agent is doing, by card id, from the hooks. */
  activity: Record<string, Activity>;
  /** The names new agent cards get (Preferences), in order. */
  names: string[];
  /** How often each card's terminal was restarted, by card key: its terminal's React key. */
  relaunches: Record<string, number>;
}

const keys = (cards: Card[]) => cards.map((c) => c.key);

/**
 * Agent cards saved before noir picked their session (#31) get one now. It's saved
 * at once, so the card starts under the same session next time too.
 */
function withSessions(cards: Card[]): Card[] {
  const given = cards.map((c) =>
    c.kind === "terminal" || c.sessionId ? c : { ...c, sessionId: crypto.randomUUID() },
  );
  if (given.some((c, i) => c !== cards[i])) savedCards.save(given);
  return given;
}

export const useAgents = create<AgentsState>(() => {
  const cards = withSessions(savedCards.load());
  return {
    cards,
    layout: reconcileTree(savedLayout.load(), keys(cards)),
    fullscreenKey: null,
    activity: {},
    names: AGENT_NAMES,
    relaunches: {},
  };
});

/** Sets the names new agent cards get; an empty list means the built-in names. */
export function setAgentNames(names: string[]) {
  useAgents.setState({ names: names.length > 0 ? names : AGENT_NAMES });
}

useAgents.subscribe((now, before) => {
  if (now.cards !== before.cards) savedCards.save(now.cards);
});

/** Replaces the layout; `persist` is false while a card is being dragged. */
export function setLayout(layout: Tree | null, persist: boolean) {
  useAgents.setState({ layout });
  if (persist) savedLayout.save(layout);
}

function setCards(update: (cards: Card[]) => Card[]) {
  const { cards, layout } = useAgents.getState();
  const next = update(cards);
  useAgents.setState({ cards: next });
  const tiled = reconcileTree(layout, keys(next));
  if (tiled !== layout) setLayout(tiled, true);
}

/** Opens a new card in `cwd`: an agent in `sessionId` (by default a new session), or a terminal. */
export function openAgent(options: { cwd?: string; kind?: "terminal"; sessionId?: string }) {
  setCards((cards) => [
    ...cards,
    {
      key: crypto.randomUUID(),
      id: crypto.randomUUID(),
      name:
        options.kind === "terminal" ? "Terminal" : nextAgentName(cards, useAgents.getState().names),
      cwd: options.cwd,
      kind: options.kind,
      sessionId:
        options.kind === "terminal" ? undefined : (options.sessionId ?? crypto.randomUUID()),
    },
  ]);
}

/** Closes a card: it leaves the layout, fullscreen and the activity map. */
export function closeCard(key: string) {
  const card = useAgents.getState().cards.find((c) => c.key === key);
  setCards((cards) => cards.filter((c) => c.key !== key));
  useAgents.setState((s) => {
    const activity = { ...s.activity };
    if (card) delete activity[card.id];
    return { activity, fullscreenKey: s.fullscreenKey === key ? null : s.fullscreenKey };
  });
}

export function renameCard(key: string, name: string) {
  setCards((cards) => cards.map((c) => (c.key === key ? { ...c, name } : c)));
}

/** Zooms one card's text to `fontSize`, kept across restarts; undefined goes back to the Preferences size. */
export function zoomCard(key: string, fontSize: number | undefined) {
  setCards((cards) => cards.map((c) => (c.key === key ? { ...c, fontSize } : c)));
}

/**
 * Records the session a card runs (after a `/clear`, claude started in a terminal,
 * or as the hooks report it), so it resumes it after a restart. A terminal running
 * claude becomes an agent card, and the session it had joins its earlier ones.
 */
export function setCardSession(cardId: string, sessionId: string) {
  const card = useAgents.getState().cards.find((c) => c.id === cardId);
  if (!card || (card.sessionId === sessionId && card.kind !== "terminal")) return;
  const { names } = useAgents.getState();
  setCards((cards) =>
    cards.map((c) => {
      if (c.id !== cardId) return c;
      const name =
        c.kind === "terminal" && c.name === "Terminal" ? nextAgentName(cards, names) : c.name;
      const earlier = earlierSessions(c.earlierSessions, c.sessionId, sessionId);
      return { ...c, name, kind: undefined, sessionId, earlierSessions: earlier };
    }),
  );
}

/** claude exited in a card: it's a plain terminal again, and reopens as one. */
export function endCardSession(cardId: string) {
  if (!useAgents.getState().cards.some((c) => c.id === cardId)) return;
  setCards((cards) =>
    cards.map((c) =>
      c.id === cardId
        ? {
            ...c,
            kind: "terminal" as const,
            sessionId: undefined,
            earlierSessions: earlierSessions(c.earlierSessions, c.sessionId, undefined),
          }
        : c,
    ),
  );
  closeCardSession(cardId);
}

/**
 * Restarts a card in one of its earlier sessions (its history menu). The session
 * it leaves joins the earlier ones, so it can come back the same way.
 */
export function resumeEarlier(key: string, sessionId: string) {
  setCards((cards) =>
    cards.map((c) =>
      c.key === key
        ? {
            ...c,
            kind: undefined,
            sessionId,
            earlierSessions: earlierSessions(c.earlierSessions, c.sessionId, sessionId),
          }
        : c,
    ),
  );
  useAgents.setState((s) => ({
    relaunches: { ...s.relaunches, [key]: (s.relaunches[key] ?? 0) + 1 },
  }));
}

/**
 * claude in a card was closed from outside (noir quitting, Windows shutting
 * down, a crash): what it was doing is over, but the card keeps its session and
 * resumes it next time (#28).
 */
export function closeCardSession(cardId: string) {
  useAgents.setState((s) => {
    const activity = { ...s.activity };
    delete activity[cardId];
    return { activity };
  });
}

export function setCardActivity(cardId: string, activity: Activity) {
  useAgents.setState((s) => ({ activity: { ...s.activity, [cardId]: activity } }));
}

export function toggleFullscreen(key: string) {
  useAgents.setState((s) => ({ fullscreenKey: s.fullscreenKey === key ? null : key }));
}

/** Brings forward (fullscreens) the card with this PTY id or Claude session id; false when none has it. */
/** The card running `sessionId`, if any. */
export function useCardWithSession(sessionId: string | undefined): Card | null {
  return useAgents((s) => (sessionId && s.cards.find((c) => c.sessionId === sessionId)) || null);
}

export function focusAgent(target: { agentId?: string; sessionId?: string }): boolean {
  const card = useAgents
    .getState()
    .cards.find(
      (c) =>
        (target.agentId && c.id === target.agentId) ||
        (target.sessionId && c.sessionId === target.sessionId),
    );
  if (card) useAgents.setState({ fullscreenKey: card.key });
  return !!card;
}
