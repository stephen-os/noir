import { Plus } from "lucide-react";
import { forgetProject, forgetSession } from "@/features/sessions";
import { WorkspaceManager, addPickedFolder } from "@/features/workspaces";
import { ViewLayout } from "@/shared/components/ViewLayout";
import { logError } from "@/shared/lib/logError";
import { go } from "@/shared/navigation";
import { Button } from "@/shared/ui/button";
import { showWorkspace } from "../actions";

/** Every workspace, including ones whose folder is gone, with history clean-up. */
export function WorkspacesView() {
  const addWorkspace = () =>
    addPickedFolder()
      .then((path) => path && go("code"))
      .catch(logError("add folder"));

  return (
    <ViewLayout
      title="Workspaces"
      description="Add folders, hide rows from the panel, or delete history for good."
      actions={
        <Button size="sm" variant="outline" onClick={addWorkspace}>
          <Plus size={14} className="mr-1" /> Add workspace
        </Button>
      }
    >
      <WorkspaceManager
        onOpen={showWorkspace}
        onSessionDeleted={forgetSession}
        onProjectHidden={forgetProject}
      />
    </ViewLayout>
  );
}
