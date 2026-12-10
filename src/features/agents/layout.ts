import { getLeaves, isSplitNode, type MosaicNode } from "react-mosaic-component";

// Layout tree for the agent grid (react-mosaic v7 n-ary nodes; leaves are agent keys).

export type Tree = MosaicNode<string>;

/** Append a new leaf, extending a root row-split in place or wrapping the tree. */
export function addLeaf(tree: Tree | null, key: string): Tree {
  if (tree == null) return key;
  if (isSplitNode(tree) && tree.direction === "row") {
    return { ...tree, children: [...tree.children, key], splitPercentages: undefined };
  }
  return { type: "split", direction: "row", children: [tree, key] };
}

/** Remove a leaf, collapsing single-child splits and redistributing sizes. */
export function removeLeaf(tree: Tree | null, key: string): Tree | null {
  if (tree == null) return null;
  if (!isSplitNode(tree)) return tree === key ? null : tree;
  const children = tree.children
    .map((c) => removeLeaf(c, key))
    .filter((c): c is Tree => c != null);
  if (children.length === 0) return null;
  if (children.length === 1) return children[0];
  return { ...tree, children, splitPercentages: undefined };
}

/** Make the tree's leaves exactly the agent keys, preserving existing structure. */
export function reconcileTree(tree: Tree | null, keys: string[]): Tree | null {
  let t = tree;
  const want = new Set(keys);
  if (t != null) {
    for (const leaf of getLeaves(t)) {
      if (!want.has(leaf)) t = removeLeaf(t, leaf);
    }
  }
  const present = new Set(t == null ? [] : getLeaves(t));
  for (const k of keys) {
    if (!present.has(k)) {
      t = addLeaf(t, k);
      present.add(k);
    }
  }
  return t;
}
