/**
 * Requests to the agent grid from other views: open a new card, or bring an
 * existing one forward. They replace the `noir:open-agent` / `noir:focus-agent`
 * window events. Once the cards live in an agents store (Phase 3, Code view),
 * these become that store's actions.
 */
export type AgentRequest =
  | { kind: "open"; cwd?: string; initCommand?: string }
  | { kind: "focus"; agentId?: string; sessionId?: string };

type Listener = (request: AgentRequest) => void;

const listeners = new Set<Listener>();

/** Opens a new card in `cwd` that runs `initCommand` (default: `claude`). */
export function openAgent(request: { cwd?: string; initCommand?: string }) {
  listeners.forEach((l) => l({ kind: "open", ...request }));
}

/** Brings forward the card with this PTY id or Claude session id. */
export function focusAgent(target: { agentId?: string; sessionId?: string }) {
  listeners.forEach((l) => l({ kind: "focus", ...target }));
}

/** The command that resumes a Claude session in a card. */
export function resumeCommand(sessionId: string): string {
  return `claude --resume ${sessionId}`;
}

/** For the agent grid: receives every request until the returned function is called. */
export function onAgentRequest(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
