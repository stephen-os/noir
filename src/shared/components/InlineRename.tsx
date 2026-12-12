import { useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";

/**
 * Text that becomes an input while `editing`: Enter or leaving it saves (a
 * changed, non-empty name), Escape cancels. Either way `onDone` ends editing.
 */
export function InlineRename({
  value,
  editing,
  onSave,
  onDone,
  className,
}: {
  value: string;
  editing: boolean;
  onSave: (name: string) => void;
  onDone: () => void;
  className?: string;
}) {
  if (!editing) return <span className={cn("truncate", className)}>{value}</span>;
  return <RenameInput value={value} onSave={onSave} onDone={onDone} className={className} />;
}

/** Mounted fresh each time editing starts, so the draft starts from the current name. */
function RenameInput({
  value,
  onSave,
  onDone,
  className,
}: {
  value: string;
  onSave: (name: string) => void;
  onDone: () => void;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const finished = useRef(false);
  const finish = (save: boolean) => {
    if (finished.current) return; // Enter, then the blur as the input goes away
    finished.current = true;
    const name = draft.trim();
    if (save && name && name !== value) onSave(name);
    onDone();
  };
  return (
    <input
      autoFocus
      value={draft}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      className={cn(
        "min-w-0 flex-1 bg-transparent border-b border-primary/50 outline-none",
        className,
      )}
    />
  );
}
