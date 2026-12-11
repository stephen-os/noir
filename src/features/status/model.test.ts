import { describe, expect, it } from "vitest";
import type { SessionStatus } from "@/platform/ipc";
import { countStatuses, statusOf } from "./model";

const session = (state: "active" | "idle", attention: boolean): SessionStatus => ({
  session_id: `${state}-${attention}`,
  project_id: "C--dev-noir",
  project_path: "C:\\dev\\noir",
  title: "t",
  last_modified_ms: 0,
  message_count: 1,
  state,
  attention,
});

describe("statusOf", () => {
  it("puts needing you before active", () => {
    expect(statusOf(session("active", true))).toBe("needs-you");
    expect(statusOf(session("idle", true))).toBe("needs-you");
  });

  it("is active or idle otherwise", () => {
    expect(statusOf(session("active", false))).toBe("active");
    expect(statusOf(session("idle", false))).toBe("idle");
  });
});

describe("countStatuses", () => {
  it("counts active and needing-you sessions independently", () => {
    const sessions = [session("active", true), session("active", false), session("idle", false)];
    expect(countStatuses(sessions)).toEqual({ active: 2, needsYou: 1, total: 3 });
  });
});
