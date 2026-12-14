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
  /** Typed into the shell on launch; set to resume the card's session after a restart. */
  initCommand?: string;
  /** The Claude session it last ran, from the hooks. */
  sessionId?: string;
  /** A plain shell that starts without `claude`. */
  kind?: "terminal";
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

/** The command that resumes a Claude session in a card. */
export function resumeCommand(sessionId: string): string {
  return `claude --resume ${sessionId}`;
}

/** What a card types when it starts: its own command, else `claude` (agents) or nothing (terminals). */
export function launchCommand(card: Card): string | undefined {
  return card.initCommand ?? (card.kind === "terminal" ? undefined : "claude");
}

/** A card's state: blocked on you or your turn (when card highlighting is on), else active. */
export function cardStatus(activity: Activity | undefined, highlight: boolean): AgentStatus {
  if (highlight && activity === "needs-you") return "needs-you";
  if (highlight && activity === "your-turn") return "your-turn";
  return "active";
}
