import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, FolderOpen, Loader2, Play, Settings2, Square } from "lucide-react";
import type { Agent } from "@/platform/ipc";
import { pickFolder } from "@/platform/window";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { Section } from "@/shared/components/Section";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { TranscriptRows } from "@/shared/transcript";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { AgentIcon } from "../components/AgentIcon";
import { MODELS, STATUS_LABELS, formatDuration, runAsMarkdown } from "../model";
import { useInvalidateRuns } from "../savedAgents.queries";
import { CopyButtons } from "./CopyButtons";
import { useAgentRun } from "./useAgentRun";

/** Seconds since `since`, ticking once a second. */
function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span>{formatDuration(now - since)}</span>;
}

/**
 * Runs a saved agent on a task in a folder (by default the selected workspace)
 * and shows its output as it arrives. A run keeps going if you leave; it's under
 * Recent runs.
 */
export function RunView({
  agent,
  defaultFolder,
  onBack,
  hooksEditor,
}: {
  agent: Agent;
  defaultFolder: string | null;
  onBack: () => void;
  /** Edits the folder's own hooks (the view supplies it). */
  hooksEditor?: (folder: string) => ReactNode;
}) {
  const invalidateRuns = useInvalidateRuns();
  const run = useAgentRun(invalidateRuns);
  const [task, setTask] = useState(agent.default_task ?? "");
  const [model, setModel] = useState(agent.model || "sonnet");
  const [folder, setFolder] = useState(defaultFolder ?? "");
  const [editingHooks, setEditingHooks] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canRun = !!folder && !!task.trim() && !run.running;

  const start = () => {
    void run.start(agent, folder, task.trim(), model).then(invalidateRuns);
  };
  const back = () =>
    run.running
      ? setConfirmation({
          title: "Leave this run?",
          description: "It keeps running. You'll find it under Recent runs.",
          confirmLabel: "Leave",
          onConfirm: onBack,
        })
      : onBack();

  return (
    <ViewLayout
      title={
        <span className="flex items-center gap-2">
          <AgentIcon name={agent.icon} className="h-4 w-4" />
          {agent.name}
        </span>
      }
      description={
        run.phase === "idle" ? (
          (agent.default_task ?? "Give it a task and a folder to work in.")
        ) : (
          <>
            {STATUS_LABELS[run.phase] ?? (run.phase === "starting" ? "Starting" : run.phase)}
            {run.running && run.startedAt !== null && (
              <>
                {" · "}
                <Elapsed since={run.startedAt} />
              </>
            )}
          </>
        )
      }
      scrollRef={scrollRef}
      actions={
        <>
          {run.messages.length > 0 && (
            <CopyButtons
              jsonl={run.jsonl}
              markdown={() => runAsMarkdown(agent.name, task, model, run.messages)}
            />
          )}
          <Button size="sm" variant="ghost" onClick={back}>
            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back
          </Button>
        </>
      }
    >
      <Section title="Run">
        <div className="space-y-2">
          <Label>Folder</Label>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={folder}
              placeholder="Choose the folder the agent works in"
              className="flex-1 font-mono text-sm"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={run.running}
              onClick={() => void pickFolder().then((f) => f && setFolder(f))}
            >
              <FolderOpen className="h-3.5 w-3.5 mr-1.5" /> Choose…
            </Button>
            {hooksEditor && folder && (
              <Button
                variant="ghost"
                size="sm"
                disabled={run.running}
                title="This folder's own hooks"
                onClick={() => setEditingHooks(true)}
              >
                <Settings2 className="h-3.5 w-3.5 mr-1.5" /> Hooks
              </Button>
            )}
          </div>
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-2">
            <Label htmlFor="run-task">Task</Label>
            <Input
              id="run-task"
              placeholder="What should the agent do?"
              value={task}
              disabled={run.running}
              onChange={(e) => setTask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing && canRun) start();
              }}
            />
          </div>
          <div className="w-36 space-y-2">
            <Label>Model</Label>
            <Select value={model} onValueChange={setModel} disabled={run.running}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODELS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {run.running ? (
            <Button
              variant="destructive"
              disabled={run.runId === null}
              onClick={() => void run.stop()}
            >
              <Square className="h-3.5 w-3.5 mr-1.5" /> Stop
            </Button>
          ) : (
            <Button disabled={!canRun} onClick={start}>
              <Play className="h-3.5 w-3.5 mr-1.5" /> Run
            </Button>
          )}
        </div>
      </Section>

      {run.errors.length > 0 && (
        <pre className="p-3 rounded-md bg-destructive/10 text-xs text-destructive whitespace-pre-wrap">
          {run.errors.join("\n")}
        </pre>
      )}
      {run.phase === "starting" && run.visible.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Starting claude…
        </p>
      )}
      <TranscriptRows
        messages={run.visible}
        index={run.index}
        scrollRef={scrollRef}
        follow={run.running}
      />

      {editingHooks && hooksEditor && (
        <Dialog open onOpenChange={(open) => !open && setEditingHooks(false)}>
          <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Hooks for {folder}</DialogTitle>
            </DialogHeader>
            {hooksEditor(folder)}
          </DialogContent>
        </Dialog>
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </ViewLayout>
  );
}
