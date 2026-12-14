import { describe, expect, it } from "vitest";
import type { SlashCommand } from "@/platform/ipc";
import { commandPreview, emptyForm, groupCommands, toolChoices, visibleCommands } from "./model";

const command = (over: Partial<SlashCommand>): SlashCommand => ({
  id: over.name ?? "x",
  name: "x",
  full_command: `/${over.namespace ? `${over.namespace}:` : ""}${over.name ?? "x"}`,
  scope: "user",
  namespace: null,
  file_path: "",
  content: "",
  description: null,
  allowed_tools: [],
  has_bash_commands: false,
  has_file_references: false,
  accepts_arguments: false,
  ...over,
});

const builtIn = command({ name: "init", scope: "default" });
const review = command({ name: "review", description: "Review the diff" });
const deploy = command({ name: "deploy", scope: "project" });
const pr = command({ name: "pr", namespace: "git" });

describe("visibleCommands", () => {
  it("leaves out Claude Code's built-ins", () => {
    expect(visibleCommands([builtIn, review], "all", "")).toEqual([review]);
  });

  it("filters by scope and by name, namespace or description", () => {
    const all = [review, deploy, pr];
    expect(visibleCommands(all, "project", "")).toEqual([deploy]);
    expect(visibleCommands(all, "all", "DIFF")).toEqual([review]);
    expect(visibleCommands(all, "all", "git")).toEqual([pr]);
  });
});

describe("groupCommands", () => {
  it("groups by namespace and scope, in first-seen order", () => {
    expect(groupCommands([deploy, review, pr])).toEqual([
      ["Project commands", [deploy]],
      ["User commands", [review]],
      ["git (user)", [pr]],
    ]);
  });
});

describe("the editor form", () => {
  it("previews the command as it's typed", () => {
    const form = { ...emptyForm("user"), name: "pr", namespace: "git", content: "$ARGUMENTS" };
    expect(commandPreview(form)).toBe("/git:pr [arguments]");
  });

  it("offers the command's own tools alongside the usual ones", () => {
    const choices = toolChoices(["Read", "Bash(git status:*)"]);
    expect(choices).toContain("Bash(git status:*)");
    expect(choices.filter((t) => t === "Read")).toHaveLength(1);
  });
});
