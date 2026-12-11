import { describe, expect, it } from "vitest";
import type { Activity, SessionStatus } from "@/platform/ipc";
import { countStatuses, statusOf } from "./model";

const session = (state: "active" | "idle", activity?: Activity): SessionStatus => ({
  session_id: `${state}-${activity}`,
  project_id: "C--dev-noir",
  project_path: "C:\\dev\\noir",
  title: "t",
  last_modified_ms: 0,
  message_count: 1,
  state,
  activity,
});

describe("statusOf", () => {
  it("follows what the hooks report", () => {
    expect(statusOf(session("idle", "needs-you"))).toBe("needs-you");
    expect(statusOf(session("active", "your-turn"))).toBe("your-turn");
    expect(statusOf(session("idle", "working"))).toBe("active");
  });

  it("falls back to the transcript's last write without a report", () => {
    expect(statusOf(session("active"))).toBe("active");
    expect(statusOf(session("idle"))).toBe("idle");
  });
});

describe("countStatuses", () => {
  it("counts each state once", () => {
    const sessions = [
      session("active", "needs-you"),
      session("idle", "your-turn"),
      session("active"),
      session("idle"),
    ];
    expect(countStatuses(sessions)).toEqual({ active: 1, needsYou: 1, yourTurn: 1, total: 4 });
  });
});
