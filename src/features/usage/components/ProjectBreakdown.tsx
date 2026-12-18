import type { ProjectUsage } from "@/platform/ipc";
import { Section } from "@/shared/components/Section";
import { formatTokens } from "@/shared/lib/format";
import { formatCost, perSession } from "../model";

/** Cost per project folder, most expensive first. */
export function ProjectBreakdown({ projects }: { projects: ProjectUsage[] }) {
  return (
    <Section title="By project">
      <div className="divide-y divide-border">
        {projects.map((p) => (
          <div key={p.project_path} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate" title={p.project_path}>
                {p.project_name}
              </p>
              <p className="text-xs text-muted-foreground">
                {p.session_count} session{p.session_count === 1 ? "" : "s"} ·{" "}
                {formatTokens(p.total_tokens)} tokens · last used{" "}
                {new Date(p.last_used).toLocaleDateString()}
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-semibold">{formatCost(p.total_cost)}</p>
              <p className="text-xs text-muted-foreground">
                {formatCost(perSession(p.total_cost, p.session_count))} per session
              </p>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
