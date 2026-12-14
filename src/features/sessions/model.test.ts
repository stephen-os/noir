import { describe, expect, it } from "vitest";
import { toTranscript } from "./model";

describe("toTranscript", () => {
  it("keeps entries with a type and skips everything else", () => {
    const entry = { type: "user", message: { content: "hi" } };
    expect(toTranscript([entry, null, "text", [1], { message: {} }])).toEqual([entry]);
  });
});
