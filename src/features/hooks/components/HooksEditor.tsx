import { useState } from "react";
import { FileText, Loader2, Plus, Save } from "lucide-react";
import { ErrorState } from "@/shared/components/ErrorState";
import { LoadingState } from "@/shared/components/LoadingState";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui/tabs";
import { useHooksConfig, useSaveHooks } from "../hooks.queries";
import {
  EVENTS,
  EVENT_INFO,
  fromEditor,
  isToolEvent,
  newId,
  toEditor,
  validate,
  type EditorState,
  type HookEvent,
  type HookScope,
} from "../model";
import type { HookTemplate } from "../templates";
import { CommandRow } from "./CommandRow";
import { MatcherGroupEditor } from "./MatcherGroupEditor";
import { TemplatesDialog } from "./TemplatesDialog";

const SCOPE_LABELS: Record<HookScope, string> = {
  user: "Every project (~/.claude/settings.json)",
  project: "This project, shared (.claude/settings.json)",
  local: "This project, only you (.claude/settings.local.json)",
};

/**
 * One scope's hooks: per event, its commands (grouped by a tool pattern for
 * tool events), with templates and its own Save. noir's own hook isn't shown,
 * and the backend keeps it and any events this editor doesn't know.
 */
export function HooksEditor({
  scope,
  projectPath = null,
  className,
}: {
  scope: HookScope;
  projectPath?: string | null;
  className?: string;
}) {
  const config = useHooksConfig(scope, projectPath);
  if (scope !== "user" && !projectPath) return null;
  if (config.error) {
    return (
      <ErrorState title="Couldn't read the hooks" error={config.error} onRetry={config.refetch} />
    );
  }
  if (config.data === undefined) return <LoadingState />;
  // Saving re-reads the hooks; a fresh editor starts from what was saved.
  return (
    <HooksForm
      key={JSON.stringify(config.data)}
      initial={config.data}
      scope={scope}
      projectPath={projectPath}
      className={className}
    />
  );
}

function HooksForm({
  initial,
  scope,
  projectPath,
  className,
}: {
  initial: unknown;
  scope: HookScope;
  projectPath: string | null;
  className?: string;
}) {
  const [state, setState] = useState<EditorState>(() => toEditor(initial));
  const [baseline] = useState(() => JSON.stringify(fromEditor(toEditor(initial))));
  const [event, setEvent] = useState<HookEvent>("PreToolUse");
  const [choosingTemplate, setChoosingTemplate] = useState(false);
  const save = useSaveHooks(scope, projectPath);
  const hooks = fromEditor(state);
  const dirty = JSON.stringify(hooks) !== baseline;
  const errors = validate(state);

  const set = <E extends HookEvent>(e: E, value: EditorState[E]) =>
    setState((s) => ({ ...s, [e]: value }));
  const add = (e: HookEvent) => {
    if (isToolEvent(e)) {
      set(e, [
        ...state[e],
        { id: newId(), matcher: "", hooks: [{ id: newId(), type: "command", command: "" }] },
      ]);
    } else {
      set(e, [...state[e], { id: newId(), type: "command", command: "" }]);
    }
  };
  const applyTemplate = (t: HookTemplate) => {
    const commands = t.commands.map((command) => ({ ...command, id: newId() }));
    if (isToolEvent(t.event)) {
      set(t.event, [...state[t.event], { id: newId(), matcher: t.matcher ?? "", hooks: commands }]);
    } else {
      set(t.event, [...state[t.event], ...commands]);
    }
    setEvent(t.event);
  };

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex items-center gap-2">
        <p className="text-xs text-muted-foreground flex-1">{SCOPE_LABELS[scope]}</p>
        {save.error && (
          <span className="text-xs text-destructive truncate max-w-64" title={save.error.message}>
            {save.error.message}
          </span>
        )}
        <Button variant="outline" size="sm" onClick={() => setChoosingTemplate(true)}>
          <FileText className="h-3.5 w-3.5 mr-1.5" /> Templates
        </Button>
        <Button
          size="sm"
          variant={dirty ? "default" : "outline"}
          disabled={!dirty || errors.length > 0 || save.isPending}
          onClick={() => save.mutate(hooks)}
        >
          {save.isPending ? (
            <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
          ) : (
            <Save className="h-3.5 w-3.5 mr-1.5" />
          )}
          Save
        </Button>
      </div>
      {errors.length > 0 && (
        <ul className="p-3 rounded-md bg-destructive/10 text-xs text-destructive space-y-1">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <Tabs value={event} onValueChange={(v) => setEvent(v as HookEvent)}>
        <TabsList className="w-full">
          {EVENTS.map((e) => (
            <TabsTrigger key={e} value={e} className="flex items-center gap-1.5">
              {EVENT_INFO[e].label}
              {state[e].length > 0 && (
                <Badge variant="secondary" className="h-5 px-1">
                  {state[e].length}
                </Badge>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
        {EVENTS.map((e) => (
          <TabsContent key={e} value={e} className="space-y-3">
            <p className="text-sm text-muted-foreground">{EVENT_INFO[e].description}</p>
            {isToolEvent(e)
              ? state[e].map((group) => (
                  <MatcherGroupEditor
                    key={group.id}
                    group={group}
                    onChange={(next) =>
                      set(
                        e,
                        state[e].map((g) => (g.id === group.id ? next : g)),
                      )
                    }
                    onRemove={() =>
                      set(
                        e,
                        state[e].filter((g) => g.id !== group.id),
                      )
                    }
                  />
                ))
              : state[e].map((command) => (
                  <Card key={command.id} className="p-4">
                    <CommandRow
                      command={command}
                      onChange={(patch) =>
                        set(
                          e,
                          state[e].map((c) => (c.id === command.id ? { ...c, ...patch } : c)),
                        )
                      }
                      onRemove={() =>
                        set(
                          e,
                          state[e].filter((c) => c.id !== command.id),
                        )
                      }
                    />
                  </Card>
                ))}
            <Button variant="outline" className="w-full" onClick={() => add(e)}>
              <Plus className="h-4 w-4 mr-2" />
              {isToolEvent(e) ? "Add a tool pattern" : "Add a command"}
            </Button>
          </TabsContent>
        ))}
      </Tabs>

      {choosingTemplate && (
        <TemplatesDialog onPick={applyTemplate} onClose={() => setChoosingTemplate(false)} />
      )}
    </div>
  );
}
