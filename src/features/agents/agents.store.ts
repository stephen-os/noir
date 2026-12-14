import { create } from "zustand";
import { z } from "zod";
import type { Activity } from "@/platform/ipc";
import { storedValue } from "@/platform/storage";
import { reconcileTree, type Tree } from "./layout";
import { AGENT_NAMES, nextAgentName, resumeCommand, type Card } from "./model";

const cardSchema = z.object({
  key: z.string(),
  id: z.string(),
  name: z.string(),
  cwd: z.string().optional(),
  initCommand: z.string().optional(),
  sessionId: z.string().optional(),
  kind: z.literal("terminal").optional(),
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
}

const keys = (cards: Card[]) => cards.map((c) => c.key);

export const useAgents = create<AgentsState>(() => {
  const cards = savedCards.load();
  return {
    cards,
    layout: reconcileTree(savedLayout.load(), keys(cards)),
    fullscreenKey: null,
    activity: {},
    names: AGENT_NAMES,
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

/** Opens a new card in `cwd`: an agent running `initCommand` (default `claude`), or a terminal. */
export function openAgent(options: {
  cwd?: string;
  initCommand?: string;
  kind?: "terminal";
  sessionId?: string;
}) {
  setCards((cards) => [
    ...cards,
    {
      key: crypto.randomUUID(),
      id: crypto.randomUUID(),
      name:
        options.kind === "terminal" ? "Terminal" : nextAgentName(cards, useAgents.getState().names),
      cwd: options.cwd,
      initCommand: options.initCommand,
      kind: options.kind,
      sessionId: options.sessionId,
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

/** Records the session a card runs, so it resumes it after a restart. */
export function setCardSession(cardId: string, sessionId: string) {
  const card = useAgents.getState().cards.find((c) => c.id === cardId);
  if (!card || card.sessionId === sessionId) return;
  setCards((cards) =>
    cards.map((c) =>
      c.id === cardId ? { ...c, sessionId, initCommand: resumeCommand(sessionId) } : c,
    ),
  );
}

export function setCardActivity(cardId: string, activity: Activity) {
  useAgents.setState((s) => ({ activity: { ...s.activity, [cardId]: activity } }));
}

export function toggleFullscreen(key: string) {
  useAgents.setState((s) => ({ fullscreenKey: s.fullscreenKey === key ? null : key }));
}

/** Brings forward (fullscreens) the card with this PTY id or Claude session id; false when none has it. */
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
