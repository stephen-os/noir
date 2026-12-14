import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Card } from "@/shared/ui/card";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { COMMON_TOOL_MATCHERS, newId, type EditableGroup } from "../model";
import { CommandRow } from "./CommandRow";

/** A tool event's matcher group: the tool-name pattern and the commands it runs. */
export function MatcherGroupEditor({
  group,
  onChange,
  onRemove,
}: {
  group: EditableGroup;
  onChange: (group: EditableGroup) => void;
  onRemove: () => void;
}) {
  const setHooks = (hooks: EditableGroup["hooks"]) => onChange({ ...group, hooks });
  return (
    <Card className="p-4 space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`matcher-${group.id}`}>Tools (a pattern; empty matches every tool)</Label>
        <div className="flex items-center gap-2">
          <Input
            id={`matcher-${group.id}`}
            placeholder="e.g. Bash, Edit|Write, mcp__.*"
            value={group.matcher}
            onChange={(e) => onChange({ ...group, matcher: e.target.value })}
            className="flex-1 font-mono text-sm"
          />
          <Select value="" onValueChange={(matcher) => onChange({ ...group, matcher })}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Common" />
            </SelectTrigger>
            <SelectContent>
              {COMMON_TOOL_MATCHERS.map((pattern) => (
                <SelectItem key={pattern} value={pattern}>
                  {pattern}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 hover:text-destructive"
            title="Remove this group"
            onClick={onRemove}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="space-y-3 pl-4 border-l border-border">
        {group.hooks.map((hook) => (
          <CommandRow
            key={hook.id}
            command={hook}
            onChange={(patch) =>
              setHooks(group.hooks.map((h) => (h.id === hook.id ? { ...h, ...patch } : h)))
            }
            onRemove={() => setHooks(group.hooks.filter((h) => h.id !== hook.id))}
          />
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setHooks([...group.hooks, { id: newId(), type: "command", command: "" }])}
        >
          <Plus className="h-3 w-3 mr-1" /> Add command
        </Button>
      </div>
    </Card>
  );
}
