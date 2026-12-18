import type { Activity } from "@/platform/ipc";
import type { AgentStatus } from "@/shared/components/StatusDot";

/** A card in the Code view: an agent running `claude`, or a plain terminal. */
export interface Card {
  /** Its place in the layout. */
  key: string;
  /** Its PTY, and the `NOIR_AGENT_ID` its hooks report. */
  id: string;
  name: string;
  cwd?: string;
  /**
   * The Claude session it runs, which it resumes after a restart. noir picks it when
   * an agent card opens, then follows its claude through a `/clear` (#31).
   */
  sessionId?: string;
  /** A plain shell that starts without `claude`. */
  kind?: "terminal";
  /** The text size this card was zoomed to (Ctrl+wheel); otherwise the Preferences size. */
  fontSize?: number;
  /** Sessions it ran before, newest first (its history menu): before a `/clear`, say. */
  earlierSessions?: string[];
}

/** How many earlier sessions a card remembers; the backend keeps the same number. */
const MAX_EARLIER = 10;

/** A card's earlier sessions once it moves from session `from` to `to`. */
export function earlierSessions(
  earlier: string[] = [],
  from: string | undefined,
  to: string | undefined,
): string[] {
  const all = from && from !== to ? [from, ...earlier] : earlier;
  return [...new Set(all)].filter((s) => s !== to).slice(0, MAX_EARLIER);
}

export const AGENT_NAMES = [
  "Jak",
  "Daxter",
  "Keira",
  "Samos",
  "Tess",
  "Torn",
  "Ashelin",
  "Sig",
  "Vin",
  "Pecker",
  "Onin",
  "Krew",
];

/** The first of `names` no open card uses; once all are taken they repeat. */
export function nextAgentName(cards: Card[], names: string[] = AGENT_NAMES): string {
  const used = new Set(cards.map((c) => c.name));
  return names.find((n) => !used.has(n)) ?? names[cards.length % names.length];
}

/**
 * What a card pastes for files dropped on it: their paths, quoted when they have
 * spaces, as Windows Terminal pastes a drop. claude takes an image's path as the image.
 */
export function dropText(paths: string[]): string {
  return paths.map((p) => (/\s/.test(p) ? `"${p}"` : p)).join(" ");
}

/** A card's state: blocked on you or your turn (when card highlighting is on), else active. */
export function cardStatus(activity: Activity | undefined, highlight: boolean): AgentStatus {
  if (highlight && activity === "needs-you") return "needs-you";
  if (highlight && activity === "your-turn") return "your-turn";
  return "active";
}
