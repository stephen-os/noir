import { useEffect, useState, type RefObject } from "react";
import { ArrowDown } from "lucide-react";
import { Button } from "@/shared/ui/button";

/**
 * A button pinned to the bottom of a scrolling transcript while you're scrolled
 * up from the newest message; `onJump` takes you back there.
 */
export function JumpToBottom({
  scrollRef,
  onJump,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  onJump: () => void;
}) {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 200);
    update();
    el.addEventListener("scroll", update, { passive: true });
    return () => el.removeEventListener("scroll", update);
  }, [scrollRef]);

  // Always there, so showing the button doesn't change the scroll height.
  return (
    <div className="sticky bottom-4 h-0 flex justify-end">
      {away && (
        <Button
          size="icon"
          variant="secondary"
          className="h-8 w-8 -translate-y-full rounded-full shadow-md"
          title="Jump to the bottom"
          onClick={onJump}
        >
          <ArrowDown size={16} />
        </Button>
      )}
    </div>
  );
}
