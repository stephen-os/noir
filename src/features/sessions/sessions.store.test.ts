import { beforeEach, describe, expect, it } from "vitest";
import type { Session } from "@/platform/ipc";
import {
  forgetProject,
  forgetSession,
  retitleSession,
  selectSession,
  useSessions,
} from "./sessions.store";

const session = (id: string, projectId: string): Session => ({
  id,
  project_id: projectId,
  project_path: `C:\\${projectId}`,
  created_at: 0,
});
const selected = () => useSessions.getState().selected;

describe("sessions store", () => {
  beforeEach(() => selectSession(session("s1", "p1")));

  it("closes the thread when its session is deleted, and only then", () => {
    forgetSession("other");
    expect(selected()?.id).toBe("s1");
    forgetSession("s1");
    expect(selected()).toBeNull();
  });

  it("follows a rename of the open thread, and only that one", () => {
    retitleSession("other", "Nope");
    expect(selected()?.title).toBeUndefined();
    retitleSession("s1", "Renamed");
    expect(selected()?.title).toBe("Renamed");
  });

  it("closes the thread when its project is hidden, and only then", () => {
    forgetProject("p2");
    expect(selected()?.id).toBe("s1");
    forgetProject("p1");
    expect(selected()).toBeNull();
  });
});
