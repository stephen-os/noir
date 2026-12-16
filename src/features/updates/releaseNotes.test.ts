import { beforeEach, describe, expect, it, vi } from "vitest";
import { dismissReleaseNotes, keepReleaseNotes, releaseNotesFor } from "./releaseNotes";

const memory = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
});

beforeEach(() => memory.clear());

describe("release notes kept across an update", () => {
  it("are shown by the version the update installed, until dismissed", () => {
    keepReleaseNotes({ version: "1.2.0", notes: "## What's new" });
    expect(releaseNotesFor("1.2.0")).toEqual({ version: "1.2.0", notes: "## What's new" });
    // Still there on the next read (React may render twice), until you close them.
    expect(releaseNotesFor("1.2.0")).not.toBeNull();
    dismissReleaseNotes();
    expect(releaseNotesFor("1.2.0")).toBeNull();
  });

  it("are dropped when another version starts (the install didn't happen)", () => {
    keepReleaseNotes({ version: "1.2.0", notes: "notes" });
    expect(releaseNotesFor("1.1.0")).toBeNull();
    expect(releaseNotesFor("1.2.0")).toBeNull();
  });

  it("aren't shown when the release had none", () => {
    keepReleaseNotes({ version: "1.2.0", notes: "  \n" });
    expect(releaseNotesFor("1.2.0")).toBeNull();
  });

  it("are nothing before any update", () => {
    expect(releaseNotesFor("1.2.0")).toBeNull();
  });
});
