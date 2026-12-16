import { useMemo, useState } from "react";
import { Markdown } from "@/shared/transcript";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { dismissReleaseNotes, releaseNotesFor } from "../releaseNotes";
import { useAppVersion } from "../updates.queries";

/** What's new, once, on the first start after an update: the notes of the release it installed. */
export function ReleaseNotesDialog() {
  const version = useAppVersion();
  const notes = useMemo(() => (version ? releaseNotesFor(version) : null), [version]);
  const [closed, setClosed] = useState(false);
  if (!notes || closed) return null;

  const close = () => {
    dismissReleaseNotes();
    setClosed(true);
  };
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>What's new in noir {notes.version}</DialogTitle>
        </DialogHeader>
        <Markdown text={notes.notes} />
        <DialogFooter>
          <Button onClick={close}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
