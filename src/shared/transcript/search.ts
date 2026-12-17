import {
  classifyStringTurn,
  toolResultText,
  withoutPasteTags,
  type TranscriptIndex,
} from "./model";
import { failureShownUnderWidget, widgetDrawsResult, widgetShowsResult } from "./toolWidgets";
import type { ClaudeStreamMessage } from "./types";

/** One place a search term turns up, with the text around it. */
export interface SearchHit {
  /** The row it's in. */
  row: number;
  /** Which match it is within its row, from 0, in the order the row draws its parts. */
  nth: number;
  /** What it's in: "You", "Claude", "Thinking", a tool's name, or that tool's output. */
  label: string;
  before: string;
  match: string;
  after: string;
}

/** The search stops here, so a one-letter term can't stall a long thread. */
export const MAX_HITS = 1000;

/** Characters of context kept on each side of a match. */
const BEFORE = 40;
const AFTER = 80;

/** Every match of `term` in the rows, ignoring case, in thread order (at most `MAX_HITS`). */
export function searchTranscript(
  rows: ClaudeStreamMessage[],
  index: TranscriptIndex,
  term: string,
): SearchHit[] {
  const needle = term.toLowerCase();
  const hits: SearchHit[] = [];
  if (!needle) return hits;
  for (let row = 0; row < rows.length; row++) {
    let nth = 0;
    for (const { label, text } of rowTexts(rows[row], index)) {
      const haystack = text.toLowerCase();
      for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
        if (hits.length === MAX_HITS) return hits;
        hits.push({ row, nth: nth++, label, ...snippet(text, at, needle.length) });
      }
    }
  }
  return hits;
}

interface LabelledText {
  label: string;
  text: string;
}

/** The text a row shows, part by part, as `StreamMessage` draws it. */
function rowTexts(m: ClaudeStreamMessage, index: TranscriptIndex): LabelledText[] {
  if (m.leafUuid && m.summary && (m as any).type === "summary") {
    return [{ label: "Summary", text: m.summary }];
  }
  if (m.type === "assistant") {
    return (m.message?.content ?? []).flatMap((part) => assistantTexts(part, index));
  }
  if (m.type === "user" && !m.isMeta) {
    const content = (m.message || m).content;
    if (Array.isArray(content)) return content.flatMap((part) => userTexts(part, index));
    return content ? [stringTurnText(String(content))] : [];
  }
  return [];
}

function assistantTexts(part: any, index: TranscriptIndex): LabelledText[] {
  switch (part.type) {
    case "text": {
      const text =
        typeof part.text === "string"
          ? part.text
          : part.text?.text || JSON.stringify(part.text || part);
      return [{ label: "Claude", text }];
    }
    case "thinking":
      return [{ label: "Thinking", text: part.thinking || "" }];
    case "tool_use": {
      const name = part.name ?? "Tool";
      const texts = [{ label: name, text: inputText(part.input) }];
      const result = index.results.get(part.id);
      if (widgetDrawsResult(part) || failureShownUnderWidget(part, result)) {
        texts.push({ label: `${name} output`, text: toolResultText(result) });
      }
      return texts;
    }
    default:
      return [];
  }
}

function userTexts(part: any, index: TranscriptIndex): LabelledText[] {
  if (part.type === "tool_result") {
    // A widget's result is in the call's row (or nowhere), not here.
    const call = index.calls.get(part.tool_use_id);
    if (widgetShowsResult(call)) return [];
    return [{ label: `${call?.name ?? "Tool"} output`, text: toolResultText(part) }];
  }
  if (part.type === "text") {
    const text =
      typeof part.text === "string" ? part.text : part.text?.text || JSON.stringify(part.text);
    return [{ label: "You", text: withoutPasteTags(text) }];
  }
  return [];
}

function stringTurnText(text: string): LabelledText {
  const turn = classifyStringTurn(text);
  if (turn.kind === "command") {
    return { label: "You", text: [turn.name, turn.message, turn.args].join(" ") };
  }
  if (turn.kind === "stdout") return { label: "Command output", text: turn.output };
  return { label: "You", text: turn.text };
}

/** A tool input's string values, one per line (its keys aren't shown, so aren't searched). */
function inputText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(inputText).filter(Boolean).join("\n");
  if (value && typeof value === "object") {
    return Object.values(value).map(inputText).filter(Boolean).join("\n");
  }
  return "";
}

/** The match and the text around it, flattened to one line and cut with "…". */
function snippet(text: string, at: number, length: number) {
  const start = Math.max(0, at - BEFORE);
  const end = Math.min(text.length, at + length + AFTER);
  const flat = (s: string) => s.replace(/\s+/g, " ");
  return {
    before: (start > 0 ? "…" : "") + flat(text.slice(start, at)).trimStart(),
    match: text.slice(at, at + length),
    after: flat(text.slice(at + length, end)).trimEnd() + (end < text.length ? "…" : ""),
  };
}
