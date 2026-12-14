import { useState } from "react";
import { Loader2, Save } from "lucide-react";
import MDEditor from "@uiw/react-md-editor";
import type { Agent } from "@/platform/ipc";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";
import { Section } from "@/shared/components/Section";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { useThemeMode } from "@/shared/theme";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { MODELS } from "../model";
import { useSaveAgent, type AgentDraft } from "../savedAgents.queries";
import { AgentIcon } from "./AgentIcon";
import { IconPicker } from "./IconPicker";

const draftOf = (agent: Agent | null): AgentDraft => ({
  name: agent?.name ?? "",
  icon: agent?.icon ?? "bot",
  systemPrompt: agent?.system_prompt ?? "",
  defaultTask: agent?.default_task ?? "",
  model: agent?.model ?? "sonnet",
});

/** Creates a saved agent, or edits `agent`. Leaving with unsaved changes asks first. */
export function AgentEditor({ agent, onDone }: { agent: Agent | null; onDone: () => void }) {
  const [draft, setDraft] = useState(() => draftOf(agent));
  const [picking, setPicking] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const save = useSaveAgent();
  const colorMode = useThemeMode() === "light" ? "light" : "dark";
  const set = (patch: Partial<AgentDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(agent));
  const valid = !!draft.name.trim() && !!draft.systemPrompt.trim();

  const leave = () =>
    dirty
      ? setConfirmation({
          title: "Discard your changes?",
          description: "This agent's edits aren't saved.",
          confirmLabel: "Discard",
          onConfirm: onDone,
        })
      : onDone();

  return (
    <ViewLayout
      title={agent ? `Edit ${agent.name}` : "New agent"}
      description="An agent is a system prompt and a model that runs a task with `claude -p`."
      actions={
        <>
          {save.error && (
            <span className="text-xs text-destructive truncate max-w-64" title={save.error.message}>
              {save.error.message}
            </span>
          )}
          <Button size="sm" variant="outline" onClick={leave}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!valid || save.isPending}
            onClick={() => save.mutate({ draft, existing: agent }, { onSuccess: onDone })}
          >
            {save.isPending ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5 mr-1.5" />
            )}
            Save
          </Button>
        </>
      }
    >
      <Section title="Agent">
        <div className="flex items-end gap-3">
          <div className="space-y-2">
            <Label>Icon</Label>
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9"
              title="Choose an icon"
              onClick={() => setPicking(true)}
            >
              <AgentIcon name={draft.icon} className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex-1 space-y-2">
            <Label htmlFor="agent-name">Name</Label>
            <Input
              id="agent-name"
              placeholder="e.g. Code reviewer"
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          </div>
          <div className="w-48 space-y-2">
            <Label>Model</Label>
            <Select value={draft.model} onValueChange={(model) => set({ model })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODELS.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label} · {m.description}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="agent-task">Default task (optional)</Label>
          <Input
            id="agent-task"
            placeholder="e.g. Review the latest changes"
            value={draft.defaultTask}
            onChange={(e) => set({ defaultTask: e.target.value })}
          />
        </div>
      </Section>
      <Section title="System prompt" description="How the agent behaves and what it's for.">
        <div
          className="rounded-md border border-border overflow-hidden"
          data-color-mode={colorMode}
        >
          <MDEditor
            value={draft.systemPrompt}
            onChange={(value) => set({ systemPrompt: value ?? "" })}
            preview="edit"
            height={350}
            visibleDragbar={false}
          />
        </div>
      </Section>
      {picking && (
        <IconPicker
          value={draft.icon}
          onSelect={(icon) => set({ icon })}
          onClose={() => setPicking(false)}
        />
      )}
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </ViewLayout>
  );
}
