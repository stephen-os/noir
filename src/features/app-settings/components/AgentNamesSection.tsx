import { useState } from "react";
import { Loader2, RotateCcw, Save } from "lucide-react";
import { InlineError } from "@/shared/components/InlineError";
import { Section } from "@/shared/components/Section";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";
import { useAgentNames, useSetAgentNames } from "../agentNames.queries";

const toLines = (names: string[]) => names.join("\n");
const fromLines = (text: string) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/**
 * The names new agent cards get, one per line, in order: each card takes the
 * first one no open card uses. `defaults` are the built-in names.
 */
export function AgentNamesSection({ defaults }: { defaults: string[] }) {
  const saved = useAgentNames();
  const current = saved.length > 0 ? saved : defaults;
  // Starts over whenever the saved names change (after a save or a reset).
  return <NamesForm key={toLines(current)} current={current} custom={saved.length > 0} />;
}

function NamesForm({ current, custom }: { current: string[]; custom: boolean }) {
  const [text, setText] = useState(() => toLines(current));
  const save = useSetAgentNames();
  const names = fromLines(text);
  const dirty = toLines(names) !== toLines(current);

  return (
    <Section
      title="Agent names"
      description="New agent cards are named from this list, one name per line, in order."
      actions={
        <>
          {custom && (
            <Button
              variant="ghost"
              size="sm"
              disabled={save.isPending}
              title="Go back to the built-in names"
              onClick={() => save.mutate([])}
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Built-in names
            </Button>
          )}
          <Button
            size="sm"
            variant={dirty ? "default" : "outline"}
            disabled={!dirty || names.length === 0 || save.isPending}
            onClick={() => save.mutate(names)}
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
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="font-mono text-sm min-h-40"
        spellCheck={false}
      />
      <p className="text-xs text-muted-foreground">
        {names.length} name{names.length === 1 ? "" : "s"}. Cards already open keep their names.
      </p>
      <InlineError error={save.error} />
    </Section>
  );
}
