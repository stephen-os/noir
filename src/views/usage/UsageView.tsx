import { useState } from "react";
import { RangePicker, UsageReport, type Range } from "@/features/usage";
import { ViewLayout } from "@/shared/components/ViewLayout";

/** Token use and cost of Claude Code on this computer, from noir's usage record. */
export function UsageView() {
  const [range, setRange] = useState<Range>("7d");
  return (
    <ViewLayout
      title="Usage & cost"
      description="Claude Code on this computer, estimated at API list prices (a subscription doesn't bill per token)."
      actions={<RangePicker range={range} onChange={setRange} />}
    >
      <UsageReport range={range} />
    </ViewLayout>
  );
}
