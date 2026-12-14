import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

/** One permission list (allow, ask or deny): a rule per row, with add and remove. */
export function RuleList({
  label,
  description,
  placeholder,
  rules,
  onChange,
}: {
  label: string;
  description: string;
  placeholder: string;
  rules: string[];
  onChange: (rules: string[]) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label>{label}</Label>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2 shrink-0"
          onClick={() => onChange([...rules, ""])}
        >
          <Plus className="h-3 w-3" />
          Add rule
        </Button>
      </div>
      {rules.map((rule, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            placeholder={placeholder}
            value={rule}
            onChange={(e) => onChange(rules.map((r, j) => (j === i ? e.target.value : r)))}
            className="flex-1 font-mono text-sm"
          />
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 hover:text-destructive"
            title="Remove"
            onClick={() => onChange(rules.filter((_, j) => j !== i))}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}
