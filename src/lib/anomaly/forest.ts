import { seeded } from "../mobility/random";

type Tree = { at: number; below: number; left: Tree; right: Tree } | { size: number };

/** Mean depth of an unsuccessful search in a binary tree of n points: what a normal point is expected to reach. */
const expected = (n: number) => (n <= 1 ? 0 : 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n);

/**
 * Isolation forest (Liu, Ting and Zhou, 2008). Random cuts separate an odd point from the rest after few steps. Returns a score for
 * every row, between 0 and 1: around 0.5 or below is ordinary, towards 1 is odd. The same seed gives the same forest.
 */
export function isolationScores(rows: readonly (readonly number[])[], { trees = 100, sample = 256, seed = "forest" } = {}): number[] {
  if (rows.length < 2) return rows.map(() => 0);
  const random = seeded(seed);
  const size = Math.min(sample, rows.length);
  const deepest = Math.ceil(Math.log2(size));
  const width = rows[0]!.length;
  const grow = (points: (readonly number[])[], depth: number): Tree => {
    if (depth >= deepest || points.length <= 1) return { size: points.length };
    const at = Math.floor(random() * width);
    let [low, high] = [Infinity, -Infinity];
    for (const p of points) { low = Math.min(low, p[at]!); high = Math.max(high, p[at]!); }
    if (low === high) return { size: points.length };
    const below = low + random() * (high - low);
    return { at, below, left: grow(points.filter((p) => p[at]! < below), depth + 1), right: grow(points.filter((p) => p[at]! >= below), depth + 1) };
  };
  const forest = Array.from({ length: trees }, () => {
    const order = rows.map((_, i) => i);
    for (let i = 0; i < size; i++) { const j = i + Math.floor(random() * (order.length - i)); [order[i], order[j]] = [order[j]!, order[i]!]; }
    return grow(order.slice(0, size).map((i) => rows[i]!), 0);
  });
  const depth = (row: readonly number[], tree: Tree): number => {
    let [node, d] = [tree, 0];
    while (!("size" in node)) { node = row[node.at]! < node.below ? node.left : node.right; d++; }
    return d + expected(node.size);
  };
  return rows.map((row) => 2 ** (-(forest.reduce((s, t) => s + depth(row, t), 0) / trees) / expected(size)));
}
