import { useRef, useState, type RefObject } from "react";
import { Check, Minus, Plus } from "lucide-react";
import type { FontWeight, LineSpacing } from "@/platform/ipc";
import { InlineError } from "@/shared/components/InlineError";
import { Section } from "@/shared/components/Section";
import { SettingRow } from "@/shared/components/SettingRow";
import { cn } from "@/shared/lib/utils";
import { DEFAULT_TERMINAL_TEXT, TEXT_SIZE } from "@/shared/theme/terminalTheme";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { useSetTerminalText, useTerminalText } from "../terminalText.queries";
import { TerminalPreview } from "./TerminalPreview";

/** Common monospace fonts on Windows; one that isn't installed falls back to noir's. */
const FONTS = [
  "Cascadia Code",
  "Cascadia Mono",
  "Consolas",
  "JetBrains Mono",
  "Fira Code",
  "Courier New",
  "Lucida Console",
];
const NOIR_FONTS = "noir";
const OTHER_FONT = "other";

const SPACINGS: { id: LineSpacing; label: string }[] = [
  { id: "compact", label: "Compact" },
  { id: "normal", label: "Normal" },
  { id: "relaxed", label: "Relaxed" },
];
const WEIGHTS: { id: FontWeight; label: string }[] = [
  { id: "regular", label: "Regular" },
  { id: "medium", label: "Medium" },
];

/**
 * How agent cards draw their text: font, size, line spacing and weight, with a
 * live preview. Every change is saved as it's made, and open cards follow.
 */
export function TerminalSection() {
  const text = useTerminalText() ?? DEFAULT_TERMINAL_TEXT;
  const { mutate: save, error } = useSetTerminalText();
  const [typing, setTyping] = useState(false);
  const otherFont = typing || (text.font !== "" && !FONTS.includes(text.font));
  // Picking "Another font…" moves the focus to the font box once the menu has
  // closed: while open, the menu keeps the focus to itself.
  const toFontBox = useRef(false);
  const fontBox = useRef<HTMLInputElement>(null);

  return (
    <Section
      title="Terminal"
      description="How agent cards draw their text. Ctrl+mouse wheel over a card zooms that card alone; Ctrl+0 puts it back."
    >
      <SettingRow label="Font">
        <div className="flex items-center gap-2">
          {otherFont && (
            <FontBox
              font={FONTS.includes(text.font) ? "" : text.font}
              onChange={(font) => {
                // Stays open while you type, even through a name the list has.
                setTyping(true);
                save({ ...text, font });
              }}
              inputRef={fontBox}
            />
          )}
          <Select
            value={otherFont ? OTHER_FONT : text.font || NOIR_FONTS}
            onValueChange={(value) => {
              toFontBox.current = value === OTHER_FONT;
              setTyping(value === OTHER_FONT);
              if (value !== OTHER_FONT) save({ ...text, font: value === NOIR_FONTS ? "" : value });
            }}
          >
            <SelectTrigger className="w-44 h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              onCloseAutoFocus={(e) => {
                if (!toFontBox.current) return;
                e.preventDefault();
                fontBox.current?.focus();
              }}
            >
              <SelectItem value={NOIR_FONTS}>noir&apos;s default</SelectItem>
              {FONTS.map((font) => (
                <SelectItem key={font} value={font}>
                  {font}
                </SelectItem>
              ))}
              <SelectItem value={OTHER_FONT}>Another font…</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </SettingRow>

      <SettingRow label="Size" description="The size every card starts at.">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-7 w-7"
            title="Smaller"
            disabled={text.size <= TEXT_SIZE.min}
            onClick={() => save({ ...text, size: text.size - 1 })}
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-12 text-center text-sm tabular-nums">{text.size}px</span>
          <Button
            variant="outline"
            size="icon"
            className="h-7 w-7"
            title="Larger"
            disabled={text.size >= TEXT_SIZE.max}
            onClick={() => save({ ...text, size: text.size + 1 })}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      </SettingRow>

      <SettingRow label="Line spacing">
        <Choices
          options={SPACINGS}
          value={text.spacing}
          onChange={(spacing) => save({ ...text, spacing })}
        />
      </SettingRow>

      <SettingRow label="Weight">
        <Choices
          options={WEIGHTS}
          value={text.weight}
          onChange={(weight) => save({ ...text, weight })}
        />
      </SettingRow>

      <TerminalPreview text={text} />
      <InlineError error={error} prefix="Couldn't save it" />
    </Section>
  );
}

/**
 * A font that isn't in the list, saved as you type. It keeps its own text: the
 * saved value arrives a moment after each key, too late for fast typing.
 */
function FontBox({
  font,
  onChange,
  inputRef,
}: {
  font: string;
  onChange: (font: string) => void;
  inputRef: RefObject<HTMLInputElement>;
}) {
  const [value, setValue] = useState(font);
  return (
    <Input
      ref={inputRef}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        onChange(e.target.value);
      }}
      placeholder="A font's name"
      className="w-44 h-8 text-xs"
    />
  );
}

/** A row of buttons, one of them chosen. */
function Choices<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-1 p-1 bg-muted/30 rounded-lg">
      {options.map(({ id, label }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={cn(
            "flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors",
            value === id ? "bg-background shadow-sm" : "hover:bg-background/50",
          )}
        >
          {value === id && <Check className="h-3 w-3" />}
          {label}
        </button>
      ))}
    </div>
  );
}
