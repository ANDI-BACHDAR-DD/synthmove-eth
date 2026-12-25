import { haversine } from "../geo";
import { seeded } from "../mobility/random";
import { radiusOfGyration } from "../mobility/summary";
import type { Agent } from "../mobility/types";
import { histogram, jensenShannon, quantile } from "./stats";

const SHUFFLES = 999;
/** Five numbers are looked at together. For all of them to be right in 99 of 100 cases, each gets a fifth of the error (Bonferroni). */
export const LEVEL = 1 - 0.01 / 5;

export type Gap = { jsd: number; jsdByChance: number; wasserstein: number | null; wassersteinByChance: number | null };
type Edges = { gyration: readonly number[]; jump: readonly number[] };

const classOf = (x: number, edges: readonly number[]) => histogram([x], edges).indexOf(1);

/** Values in order, with the person each belongs to. */
function inOrder(entries: { value: number; person: number }[]): { values: Float64Array; people: Int32Array } {
  entries.sort((a, b) => a.value - b.value);
  return { values: Float64Array.from(entries, (e) => e.value), people: Int32Array.from(entries, (e) => e.person) };
}

/** The area between the cumulative distributions of two groups, in one walk over all values in order. */
function area({ values, people }: ReturnType<typeof inOrder>, first: Uint8Array): number {
  const n = values.length;
  let all = 0;
  for (let i = 0; i < n; i++) all += first[people[i]!]!;
  const rest = n - all;
  let [a, sum] = [0, 0];
  for (let i = 0; i < n - 1; i++) {
    a += first[people[i]!]!;
    sum += Math.abs(a / all - (i + 1 - a) / rest) * (values[i + 1]! - values[i]!);
  }
  return sum;
}

/** Counts by class: one list of entries, each with its class and its person. */
function counter(entries: { class: number; person: number }[], classes: number) {
  const of = Int32Array.from(entries, (e) => e.class);
  const people = Int32Array.from(entries, (e) => e.person);
  const both = new Float64Array(classes);
  for (const c of of) both[c]!++;
  const mine = new Float64Array(classes);
  return (first: Uint8Array): number => {
    mine.fill(0);
    for (let i = 0; i < of.length; i++) mine[of[i]!]! += first[people[i]!]!;
    return jensenShannon(mine, both.map((n, c) => n - mine[c]!));
  };
}

/**
 * How far two populations are apart, and how far two random halves of the same people would be: a permutation test. If both came from
 * one city, it would not matter who belongs to which, so the people are shuffled between them again and again. That needs no assumption
 * about the shape of any distribution, and it accounts for the size of both populations.
 */
export function compareByShuffling(reference: readonly Agent[], population: readonly Agent[], edges: Edges, zones: number): Record<"gyration" | "jump" | "od", Gap> {
  const people = [...reference, ...population];
  const first = new Uint8Array(people.length).fill(1, 0, reference.length);
  const radii = people.map((a, person) => ({ value: radiusOfGyration(a.stops), person }));
  const jumps = people.flatMap((a, person) => a.trips.map((_, i) => {
    const [from, to] = [a.stops[i]!, a.stops[i + 1]!];
    return { value: haversine([from[0], from[1]], [to[0], to[1]]) / 1000, person, flow: from[2] * zones + to[2] };
  }));
  const classed = (entries: typeof radii, by: readonly number[]) => entries.map((e) => ({ class: classOf(e.value, by), person: e.person }));
  const measures = [
    counter(classed(radii, edges.gyration), edges.gyration.length - 1), counter(classed(jumps, edges.jump), edges.jump.length - 1),
    counter(jumps.map((j) => ({ class: j.flow, person: j.person })), zones * zones),
  ] as const;
  const [byRadius, byJump] = [inOrder(radii), inOrder([...jumps])];
  const measure = () => [measures[0](first), area(byRadius, first), measures[1](first), area(byJump, first), measures[2](first)] as const;

  const seen = measure();
  const random = seeded("shuffle");
  const chance: number[][] = seen.map(() => []);
  for (let k = 0; k < SHUFFLES; k++) {
    for (let i = first.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); const t = first[i]!; first[i] = first[j]!; first[j] = t; }
    measure().forEach((v, i) => chance[i]!.push(v));
  }
  const bound = chance.map((c) => quantile(c, LEVEL));
  return {
    gyration: { jsd: seen[0], jsdByChance: bound[0]!, wasserstein: seen[1], wassersteinByChance: bound[1]! },
    jump: { jsd: seen[2], jsdByChance: bound[2]!, wasserstein: seen[3], wassersteinByChance: bound[3]! },
    od: { jsd: seen[4], jsdByChance: bound[4]!, wasserstein: null, wassersteinByChance: null },
  };
}
