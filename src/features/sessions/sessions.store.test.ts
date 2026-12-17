import { beforeEach, describe, expect, it } from "vitest";
import { forgetProject, forgetSession, selectSession, useSessions } from "./sessions.store";

const selected = () => useSessions.getState().selected;

describe("sessions store", () => {
  beforeEach(() => selectSession({ projectId: "p1", sessionId: "s1" }));

  it("closes the thread when its session is deleted, and only then", () => {
    forgetSession("other");
    expect(selected()?.sessionId).toBe("s1");
    forgetSession("s1");
    expect(selected()).toBeNull();
  });

  it("closes the thread when its project is hidden, and only then", () => {
    forgetProject("p2");
    expect(selected()?.sessionId).toBe("s1");
    forgetProject("p1");
    expect(selected()).toBeNull();
  });
});
