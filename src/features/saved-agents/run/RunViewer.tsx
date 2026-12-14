import { useMemo, useRef } from "react";
import { ArrowLeft, Square } from "lucide-react";
import { ipc, type AgentRun } from "@/platform/ipc";
import { EmptyState } from "@/shared/components/EmptyState";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { TranscriptRows, indexTranscript, visibleMessages } from "@/shared/transcript";
import { Button } from "@/shared/ui/button";
import { AgentIcon } from "../components/AgentIcon";
import {
  STATUS_LABELS,
  formatDuration,
  modelName,
  parseDbTime,
  parseOutput,
  runAsMarkdown,
  runDuration,
  runSummary,
} from "../model";
import { useInvalidateRuns, useRunOutput } from "../savedAgents.queries";
import { CopyButtons } from "./CopyButtons";

/** A past (or still running) run's output, read from its transcript. */
export function RunViewer({ run, onBack }: { run: AgentRun; onBack: () => void }) {
  const output = useRunOutput(run);
  const invalidateRuns = useInvalidateRuns();
  const scrollRef = useRef<HTMLDivElement>(null);
  const messages = useMemo(() => parseOutput(output.data ?? ""), [output.data]);
  const index = useMemo(() => indexTranscript(messages), [messages]);
  const visible = useMemo(() => visibleMessages(messages, index), [messages, index]);
  const summary = runSummary(messages);
  const duration = summary?.durationMs ?? runDuration(run);
  const facts = [
    STATUS_LABELS[run.status] ?? run.status,
    modelName(run.model),
    parseDbTime(run.created_at).toLocaleString(),
    duration != null && formatDuration(duration),
    summary?.costUsd != null && `$${summary.costUsd.toFixed(4)}`,
    run.project_path,
  ].filter(Boolean);

  return (
    <ViewLayout
      title={
        <span className="flex items-center gap-2">
          <AgentIcon name={run.agent_icon} className="h-4 w-4" />
          {run.agent_name}: {run.task}
        </span>
      }
      description={facts.join(" · ")}
      scrollRef={scrollRef}
      actions={
        <>
          {messages.length > 0 && (
            <CopyButtons
              jsonl={() => output.data ?? ""}
              markdown={() => runAsMarkdown(run.agent_name, run.task, run.model, messages)}
            />
          )}
          {run.status === "running" && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => void ipc.killAgentSession(run.id ?? 0).then(invalidateRuns)}
            >
              <Square className="h-3.5 w-3.5 mr-1.5" /> Stop
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back
          </Button>
        </>
      }
    >
      {output.error ? (
        <ErrorState title="Couldn't read this run" error={output.error} onRetry={output.refetch} />
      ) : output.isPending ? (
        <LoadingState />
      ) : visible.length === 0 ? (
        <EmptyState
          title="No output"
          description={
            run.status === "running" ? "Nothing yet; it appears as the agent works." : undefined
          }
        />
      ) : (
        <TranscriptRows
          messages={visible}
          index={index}
          scrollRef={scrollRef}
          follow={run.status === "running"}
        />
      )}
    </ViewLayout>
  );
}
