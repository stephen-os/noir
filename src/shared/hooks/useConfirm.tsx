import { useState, type ReactNode } from "react";
import { ConfirmDialog, type Confirmation } from "@/shared/components/ConfirmDialog";

/**
 * Asks before a destructive action: `confirm({ title, … })` opens the dialog,
 * which the component renders once.
 */
export function useConfirm(): [(confirmation: Confirmation) => void, ReactNode] {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const dialog = (
    <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
  );
  return [setConfirmation, dialog];
}
