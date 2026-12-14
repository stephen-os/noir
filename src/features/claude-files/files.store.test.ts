import { beforeEach, describe, expect, it } from "vitest";
import { editFile, fileSaved, selectFile, toggleFolder, useClaudeFiles } from "./files.store";

const state = () => useClaudeFiles.getState();

beforeEach(() => {
  useClaudeFiles.setState({ selectedFile: null, draft: null, expanded: {} });
});

describe("claude files store", () => {
  it("keeps a draft only while it differs from the file on disk", () => {
    selectFile("a.md");
    editFile("a.md", "edited", "saved");
    expect(state().draft).toEqual({ path: "a.md", text: "edited" });
    editFile("a.md", "saved", "saved");
    expect(state().draft).toBeNull();
  });

  it("drops the draft when another file opens, but not on re-selecting the same one", () => {
    selectFile("a.md");
    editFile("a.md", "edited", "saved");
    selectFile("a.md");
    expect(state().draft).not.toBeNull();
    selectFile("b.md");
    expect(state()).toMatchObject({ selectedFile: "b.md", draft: null });
  });

  it("stays dirty when the text changed while a save was running", () => {
    selectFile("a.md");
    editFile("a.md", "first", "saved");
    editFile("a.md", "second", "saved");
    fileSaved("a.md", "first");
    expect(state().draft?.text).toBe("second");
    fileSaved("a.md", "second");
    expect(state().draft).toBeNull();
  });

  it("keeps a nested folder open while its parent is collapsed", () => {
    toggleFolder("root/agents");
    toggleFolder("root/agents/sub");
    toggleFolder("root/agents");
    expect(state().expanded).toEqual({ "root/agents": false, "root/agents/sub": true });
  });
});
