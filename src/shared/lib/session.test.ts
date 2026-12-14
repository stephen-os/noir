import { describe, expect, it } from "vitest";
import { sessionTitle } from "./session";

describe("sessionTitle", () => {
  const session = { id: "abc", project_id: "p", project_path: "C:\\p", created_at: 0 };
  it("is the name you gave it, else the first prompt, else the id", () => {
    expect(sessionTitle({ ...session, title: "Mine", first_message: "Fix the build" })).toBe(
      "Mine",
    );
    expect(sessionTitle({ ...session, first_message: "Fix the build" })).toBe("Fix the build");
    expect(sessionTitle(session)).toBe("abc");
  });
});
