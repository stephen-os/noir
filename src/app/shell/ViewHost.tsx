import { Suspense } from "react";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { LoadingState } from "@/shared/components/LoadingState";
import { useNav } from "@/shared/navigation";
import { PANELS, VIEWS, viewById, type ViewDef } from "../navigation";
import { SidePanel } from "./SidePanel";

/**
 * The current view and its left panel (`SidePanel`). Keep-alive views (Code) stay mounted and
 * are hidden while you're elsewhere. Every view and panel has its own error
 * boundary: an error that reached the root one would unmount the agent grid and
 * kill every agent's PTY.
 */
export function ViewHost() {
  const current = useNav((s) => s.current);
  const view = viewById(current);
  const Panel = view.panel ? PANELS[view.panel] : null;

  return (
    <div className="flex-1 flex min-h-0">
      {Panel && (
        <SidePanel>
          <ErrorBoundary key={view.panel}>
            <Panel />
          </ErrorBoundary>
        </SidePanel>
      )}
      <div className="flex-1 min-w-0 min-h-0">
        {VIEWS.filter((v) => v.keepAlive).map((v) => (
          <div key={v.id} className={v.id === current ? "h-full" : "hidden"}>
            <ViewSlot view={v} />
          </div>
        ))}
        {!view.keepAlive && <ViewSlot key={view.id} view={view} />}
      </div>
    </div>
  );
}

function ViewSlot({ view }: { view: ViewDef }) {
  const View = view.component;
  return (
    <ErrorBoundary>
      <Suspense fallback={<LoadingState />}>
        <View />
      </Suspense>
    </ErrorBoundary>
  );
}
