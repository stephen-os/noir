import { CCAgents } from "@/components/CCAgents";
import { go } from "@/shared/navigation";

/** The saved-agent library and its runs. */
export function SavedAgentsView() {
  return <CCAgents onBack={() => go("code")} />;
}
