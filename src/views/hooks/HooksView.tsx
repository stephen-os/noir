import { HooksEditor } from "@/components/HooksEditor";
import { StatusHooksSection } from "@/features/hooks";
import { Section } from "@/shared/components/Section";
import { ViewLayout } from "@/shared/components/ViewLayout";

/** Claude Code's hooks: noir's status hooks, and your own hooks with their own Save. */
export function HooksView() {
  return (
    <ViewLayout
      title="Hooks"
      description="Commands Claude Code runs on its events, in ~/.claude/settings.json"
    >
      <StatusHooksSection />
      <Section title="Your hooks" description="Apply to every Claude Code session for your user.">
        <HooksEditor scope="user" className="border-0" />
      </Section>
    </ViewLayout>
  );
}
