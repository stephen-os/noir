import { describe, expect, it } from "vitest";
import { getLeaves } from "react-mosaic-component";
import { addLeaf, reconcileTree, removeLeaf, type Tree } from "./layout";

const leaves = (t: Tree | null) => (t == null ? [] : getLeaves(t));

describe("addLeaf", () => {
  it("starts a tree from a single leaf", () => {
    expect(addLeaf(null, "a")).toBe("a");
  });

  it("extends a root row split instead of nesting", () => {
    const t = addLeaf(addLeaf(addLeaf(null, "a"), "b"), "c");
    expect(t).toEqual({
      type: "split",
      direction: "row",
      children: ["a", "b", "c"],
      splitPercentages: undefined,
    });
  });

  it("wraps a column split in a new row", () => {
    const col: Tree = { type: "split", direction: "column", children: ["a", "b"] };
    expect(addLeaf(col, "c")).toEqual({ type: "split", direction: "row", children: [col, "c"] });
  });
});

describe("removeLeaf", () => {
  it("collapses a split left with one child", () => {
    const t: Tree = { type: "split", direction: "row", children: ["a", "b"] };
    expect(removeLeaf(t, "a")).toBe("b");
  });

  it("removes nested leaves and drops empty splits", () => {
    const t: Tree = {
      type: "split",
      direction: "row",
      children: ["a", { type: "split", direction: "column", children: ["b"] }],
    };
    expect(removeLeaf(t, "b")).toBe("a");
  });

  it("returns null when the last leaf goes", () => {
    expect(removeLeaf("a", "a")).toBeNull();
  });

  it("keeps the sizes of splits that didn't lose a child", () => {
    const sized: Tree = {
      type: "split",
      direction: "column",
      children: ["b", "c"],
      splitPercentages: [70, 30],
    };
    const t: Tree = {
      type: "split",
      direction: "row",
      children: ["a", sized, "d"],
      splitPercentages: [20, 50, 30],
    };
    expect(removeLeaf(t, "a")).toEqual({
      ...t,
      children: [sized, "d"],
      splitPercentages: undefined,
    });
  });

  it("returns the same tree when the leaf isn't in it", () => {
    const t: Tree = {
      type: "split",
      direction: "row",
      children: ["a", "b"],
      splitPercentages: [60, 40],
    };
    expect(removeLeaf(t, "x")).toBe(t);
  });
});

describe("reconcileTree", () => {
  it("makes the leaves exactly the agent keys", () => {
    const t: Tree = { type: "split", direction: "column", children: ["a", "stale"] };
    const next = reconcileTree(t, ["a", "b", "c"]);
    expect(new Set(leaves(next))).toEqual(new Set(["a", "b", "c"]));
  });

  it("keeps the existing structure for cards that stay", () => {
    const t: Tree = { type: "split", direction: "column", children: ["a", "b"] };
    expect(reconcileTree(t, ["a", "b"])).toBe(t);
  });

  it("builds a tree from nothing", () => {
    expect(leaves(reconcileTree(null, ["a", "b"]))).toEqual(["a", "b"]);
  });
});
