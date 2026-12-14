import { useState } from "react";
import { RangePicker, UsageReport, type Range } from "@/features/usage";
import { ViewLayout } from "@/shared/components/ViewLayout";

/** Token use and cost, from Claude Code's transcripts. */
export function UsageView() {
  const [range, setRange] = useState<Range>("7d");
  return (
    <ViewLayout
      title="Usage & cost"
      description="Estimated at API list prices; a subscription doesn't bill per token."
      actions={<RangePicker range={range} onChange={setRange} />}
    >
      <UsageReport range={range} />
    </ViewLayout>
  );
}
