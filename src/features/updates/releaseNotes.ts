import { z } from "zod";
import { storedValue } from "@/platform/storage";

export interface ReleaseNotes {
  version: string;
  notes: string;
}

/** The notes of the update being installed, kept for the first start of the version it installs. */
const pending = storedValue<ReleaseNotes | null>({
  key: "noir:releaseNotes",
  schema: z.object({ version: z.string(), notes: z.string() }).nullable(),
  fallback: null,
});

/** Kept just before an update installs, since the restart loses everything else. */
export function keepReleaseNotes(notes: ReleaseNotes): void {
  pending.save(notes);
}

/**
 * The notes of the update that installed `version`, until they're dismissed.
 * Notes for another version (an install that didn't happen) or empty ones are dropped.
 */
export function releaseNotesFor(version: string): ReleaseNotes | null {
  const notes = pending.load();
  if (notes?.version === version && notes.notes.trim() !== "") return notes;
  if (notes) pending.remove();
  return null;
}

export function dismissReleaseNotes(): void {
  pending.remove();
}
