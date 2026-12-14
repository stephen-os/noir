import { useState } from "react";
import { Code, FolderOpen, Globe, Loader2, Save } from "lucide-react";
import type { SlashCommand } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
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
          <div className="space-y-2">
            <Label>Scope</Label>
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
            <p className="text-xs text-muted-foreground">
              {form.scope === "user" ? "Available in every project." : `Only in ${projectPath}.`}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Name</Label>
              <Input
                placeholder="e.g. review, fix-issue"
                value={form.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Namespace (optional)</Label>
              <Input
                placeholder="e.g. frontend, git:review"
                value={form.namespace}
                onChange={(e) => set({ namespace: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Description (optional)</Label>
            <Input
              placeholder="What this command does"
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>

          <div className="space-y-2">
            <Label>Prompt</Label>
            <Textarea
              placeholder="The prompt Claude receives. Use $ARGUMENTS for what you type after the command."
              value={form.content}
              onChange={(e) => set({ content: e.target.value })}
              className="min-h-[150px] font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              Use <code>$ARGUMENTS</code> for your input, <code>@filename</code> for files, and{" "}
              <code>!`command`</code> for shell commands.
            </p>
          </div>

          <div className="space-y-2">
            <Label>Allowed tools</Label>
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
          </div>

          {!command && (
            <div className="space-y-2">
              <Label>Examples</Label>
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
            </div>
          )}

          {form.name && (
            <div className="space-y-2">
              <Label>Preview</Label>
              <div className="p-3 bg-muted rounded-md">
                <code className="text-sm">{commandPreview(form)}</code>
              </div>
            </div>
          )}

          <InlineError error={save.error} className="text-sm" />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate({ form, previous: command }, { onSuccess: () => onClose() })}
            disabled={!form.name.trim() || !form.content || save.isPending}
          >
            {save.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
