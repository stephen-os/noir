import { useState } from "react";
import { Code, FolderOpen, Globe } from "lucide-react";
import type { SlashCommand } from "@/platform/ipc";
import { Field } from "@/shared/components/Field";
import { InlineError } from "@/shared/components/InlineError";
import { SaveButton } from "@/shared/components/SaveButton";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { useSaveCommand } from "../commands.queries";
import {
  EXAMPLES,
  commandPreview,
  emptyForm,
  formFor,
  toolChoices,
  type CommandForm,
  type Scope,
} from "../model";

/**
 * Creates a command, or edits `command`. Mounted once per open, so the form
 * starts fresh. A failed save keeps the dialog open with the error.
 */
export function CommandEditor({
  command,
  projectPath,
  onClose,
}: {
  command: SlashCommand | null;
  projectPath: string | null;
  onClose: () => void;
}) {
  const [form, setForm] = useState<CommandForm>(() =>
    command ? formFor(command) : emptyForm(projectPath ? "project" : "user"),
  );
  const save = useSaveCommand(projectPath);
  const set = (patch: Partial<CommandForm>) => setForm((f) => ({ ...f, ...patch }));
  const toggleTool = (tool: string) =>
    set({
      allowedTools: form.allowedTools.includes(tool)
        ? form.allowedTools.filter((t) => t !== tool)
        : [...form.allowedTools, tool],
    });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{command ? "Edit command" : "New command"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <Field
            label="Scope"
            hint={form.scope === "user" ? "Available in every project." : `Only in ${projectPath}.`}
          >
            <Select value={form.scope} onValueChange={(scope: Scope) => set({ scope })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="user">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4" />
                    User (all projects)
                  </div>
                </SelectItem>
                <SelectItem value="project" disabled={!projectPath}>
                  <div className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4" />
                    Project
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <div className="grid grid-cols-2 gap-4">
            <Field label="Name">
              <Input
                placeholder="e.g. review, fix-issue"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </Field>
            <Field label="Namespace (optional)">
              <Input
                placeholder="e.g. frontend, git:review"
                value={form.namespace}
                onChange={(e) => set({ namespace: e.target.value })}
              />
            </Field>
          </div>

          <Field label="Description (optional)">
            <Input
              placeholder="What this command does"
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </Field>

          <Field
            label="Prompt"
            hint={
              <>
                Use <code>$ARGUMENTS</code> for your input, <code>@filename</code> for files, and{" "}
                <code>!`command`</code> for shell commands.
              </>
            }
          >
            <Textarea
              placeholder="The prompt Claude receives. Use $ARGUMENTS for what you type after the command."
              value={form.content}
              onChange={(e) => set({ content: e.target.value })}
              className="min-h-[150px] font-mono text-sm"
            />
          </Field>

          <Field label="Allowed tools">
            <div className="flex flex-wrap gap-2">
              {toolChoices(form.allowedTools).map((tool) => (
                <Button
                  key={tool}
                  type="button"
                  size="sm"
                  variant={form.allowedTools.includes(tool) ? "default" : "outline"}
                  onClick={() => toggleTool(tool)}
                >
                  {tool}
                </Button>
              ))}
            </div>
          </Field>

          {!command && (
            <Field label="Examples">
              <div className="grid grid-cols-2 gap-2">
                {EXAMPLES.map((example) => (
                  <Button
                    key={example.name}
                    variant="outline"
                    size="sm"
                    className="justify-start"
                    onClick={() => set(example)}
                  >
                    <Code className="h-4 w-4 mr-2" />
                    {example.name}
                  </Button>
                ))}
              </div>
            </Field>
          )}

          {form.name && (
            <Field label="Preview">
              <div className="p-3 bg-muted rounded-md">
                <code className="text-sm">{commandPreview(form)}</code>
              </div>
            </Field>
          )}

          <InlineError error={save.error} className="text-sm" />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <SaveButton
            onClick={() => save.mutate({ form, previous: command }, { onSuccess: () => onClose() })}
            pending={save.isPending}
            disabled={!form.name.trim() || !form.content}
          >
            {save.isPending ? "Saving…" : "Save"}
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
