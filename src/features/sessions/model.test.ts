import { describe, expect, it } from "vitest";
import { sessionTitle, toTranscript } from "./model";

describe("toTranscript", () => {
  it("keeps entries with a type and skips everything else", () => {
    const entry = { type: "user", message: { content: "hi" } };
    expect(toTranscript([entry, null, "text", [1], { message: {} }])).toEqual([entry]);
  });
});

describe("sessionTitle", () => {
  const session = { id: "abc", project_id: "p", project_path: "C:\\p", created_at: 0 };
  it("is the first message, or the id without one", () => {
    expect(sessionTitle({ ...session, first_message: "Fix the build" })).toBe("Fix the build");
    expect(sessionTitle(session)).toBe("abc");
  });
});
