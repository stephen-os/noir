import { useCallback, useRef, useState } from "react";
import { Channel } from "@tauri-apps/api/core";
import { ipc, type Agent, type RunEvent } from "@/platform/ipc";
import {
  addToIndex,
  isVisible,
  type ClaudeStreamMessage,
  type TranscriptIndex,
} from "@/shared/transcript";
import { parseOutput } from "../model";

export type RunPhase = "idle" | "starting" | "running" | "completed" | "failed" | "cancelled";

interface RunState {
  phase: RunPhase;
  runId: number | null;
  startedAt: number | null;
  /** Lines claude wrote to stderr. */
  errors: string[];
}

const IDLE: RunState = { phase: "idle", runId: null, startedAt: null, errors: [] };

/**
 * Runs a saved agent and collects its output. The output arrives over a Channel
 * the run is started with, so none is lost before it's being read. Each message
 * is parsed, indexed and checked for a row once, as it arrives, into arrays that
 * grow in place; `version` re-renders.
 */
export function useAgentRun(onFinished?: () => void) {
  const [state, setState] = useState<RunState>(IDLE);
  const [version, setVersion] = useState(0);
  const messages = useRef<ClaudeStreamMessage[]>([]);
  const visible = useRef<ClaudeStreamMessage[]>([]);
  const index = useRef<TranscriptIndex>({ calls: new Map(), results: new Map() });
  const lines = useRef<string[]>([]);

  const start = useCallback(
    async (agent: Agent, projectPath: string, task: string, model: string) => {
      messages.current = [];
      visible.current = [];
      index.current = { calls: new Map(), results: new Map() };
      lines.current = [];
      setVersion((v) => v + 1);
      setState({ phase: "starting", runId: null, startedAt: Date.now(), errors: [] });

      const channel = new Channel<RunEvent>();
      channel.onmessage = (event) => {
        if (event.kind === "output") {
          lines.current.push(event.line);
          for (const message of parseOutput(event.line)) {
            messages.current.push(message);
            addToIndex(index.current, message);
            if (isVisible(message, index.current)) visible.current.push(message);
          }
          setVersion((v) => v + 1);
        } else if (event.kind === "error") {
          setState((s) => ({ ...s, errors: [...s.errors, event.line] }));
        } else {
          const phase = (["completed", "cancelled"] as const).find((p) => p === event.status);
          setState((s) => ({ ...s, phase: phase ?? "failed" }));
          onFinished?.();
        }
      };
      try {
        const runId = await ipc.executeAgent(agent.id ?? 0, projectPath, task, model, channel);
        // The run may already have finished by the time the id comes back.
        setState((s) =>
          s.phase === "starting" ? { ...s, phase: "running", runId } : { ...s, runId },
        );
      } catch (e) {
        setState((s) => ({
          ...s,
          phase: "failed",
          errors: [...s.errors, e instanceof Error ? e.message : String(e)],
        }));
      }
    },
    [onFinished],
  );

  const stop = useCallback(async () => {
    if (state.runId != null) await ipc.killAgentSession(state.runId);
  }, [state.runId]);

  return {
    ...state,
    running: state.phase === "starting" || state.phase === "running",
    version,
    /** Every message, for the summary and copying. */
    messages: messages.current,
    /** The messages that get a row, and the index their widgets look tool calls up in. */
    visible: visible.current,
    index: index.current,
    /** The raw stream-json, to copy. */
    jsonl: () => lines.current.join("\n"),
    start,
    stop,
  };
}
