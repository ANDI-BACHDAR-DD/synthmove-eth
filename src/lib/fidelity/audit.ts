import { buildSample } from "../demo/sample";
import { createGenerator, generatePopulation } from "../mobility/population";
import { toParams, type Settings } from "../mobility/settings";
import type { Agent } from "../mobility/types";
import { NETWORKS } from "../network";
import type { City } from "../network/types";
import { gyrations, jumpKm, legsOf } from "./measures";
import { compareByShuffling } from "./permutation";
import { comparePublished } from "./published";
import { auditPrivacy } from "./privacy";
import { histogram, mean, tailScaling, type Scaling } from "./stats";

/** Kilometres from which a jump counts as part of the tail. Below lies the size of a neighbourhood. */
const TAIL_KM = 1;

/**
 * Mean radius of gyration of 300 populations drawn with the settings of the reference, and its spread between them. The reference is one
 * draw like any other, and its seed was fixed before this was known. Where it is an unusual one, the lab says so.
 */
export const DRAWS: Record<City, { meanKm: number; sdKm: number }> = { ZRH: { meanKm: 1.625, sdKm: 0.0178 }, JOG: { meanKm: 2.702, sdKm: 0.0514 } };

export type Measure = {
  id: "gyration" | "jump" | "od";
  name: string;
  jsd: number;
  /** What two draws of one city stay below, in 99% of cases for all measures together. */
  jsdByChance: number;
  /** Kilometres. Null where there is no order between the classes. */
  wasserstein: number | null;
  wassersteinByChance: number | null;
  withinChance: boolean;
};
export type Shape = { edges: number[]; reference: number[]; population: number[] };

export type Audit = {
  /** The reference cannot be compared with itself. A second draw of the same settings stands in for it. */
  standIn: boolean;
  people: number;
  /** How many standard deviations the mean radius of gyration of the reference lies from that of other draws. */
  referenceLuck: number;
  published: ReturnType<typeof comparePublished>;
  measures: Measure[];
  gyration: Shape & { means: [reference: number, population: number] };
  /** Shares per kilometre in classes that grow by a constant factor. */
  jump: Shape;
  scaling: Scaling | null;
  privacy: Omit<ReturnType<typeof auditPrivacy>, "nearest" | "control"> & Shape;
};

const steps = (n: number, width: number) => Array.from({ length: n + 1 }, (_, i) => i * width);
const shares = (counts: readonly number[]) => { const all = counts.reduce((a, b) => a + b, 0) || 1; return counts.map((c) => c / all); };

const references = new Map<City, readonly Agent[]>();
function referenceOf(city: City): readonly Agent[] {
  let agents = references.get(city);
  if (!agents) references.set(city, (agents = buildSample(city).agents));
  return agents;
}

/** Everything the fidelity lab shows about a population. The same code runs in a worker of the browser and on the server. */
export function auditPopulation(city: City, agents: readonly Agent[], settings: Settings, isReference: boolean): Audit {
  const network = NETWORKS[city];
  const generator = createGenerator(network);
  const reference = isReference ? agents : referenceOf(city);
  const people = isReference ? generatePopulation(network, { ...toParams(city, settings), seed: `${settings.seed}:second` }, generator) : agents;

  const gyrationEdges = city === "ZRH" ? steps(12, 0.4) : steps(12, 0.6);
  const jumpEdges = Array.from({ length: 15 }, (_, i) => 0.1 * 10 ** (i / 7));
  const read = (a: readonly Agent[]) => ({ gyration: gyrations(a), jump: legsOf(a).map(jumpKm) });
  const [base, now] = [read(reference), read(people)];
  const gaps = compareByShuffling(reference, people, { gyration: gyrationEdges, jump: jumpEdges }, network.zones.length);
  const measure = (id: Measure["id"], name: string): Measure => {
    const g = gaps[id];
    return { id, name, ...g, withinChance: g.jsd <= g.jsdByChance && (g.wasserstein === null || g.wasserstein <= g.wassersteinByChance!) };
  };
  const density = (xs: readonly number[]) => shares(histogram(xs, jumpEdges)).map((s, i) => s / (jumpEdges[i + 1]! - jumpEdges[i]!));

  const { nearest, control, ...privacy } = auditPrivacy(network, people, reference);
  const privacyEdges = steps(16, 50);
  return {
    standIn: isReference, people: people.length, referenceLuck: (mean(base.gyration) - DRAWS[city].meanKm) / DRAWS[city].sdKm,
    published: comparePublished(city, agents, generator.router),
    measures: [measure("gyration", "Radius of gyration"), measure("jump", "Jump length"), measure("od", "Origin-destination matrix")],
    gyration: { edges: gyrationEdges, reference: shares(histogram(base.gyration, gyrationEdges)), population: shares(histogram(now.gyration, gyrationEdges)), means: [mean(base.gyration), mean(now.gyration)] },
    jump: { edges: jumpEdges, reference: density(base.jump), population: density(now.jump) },
    scaling: tailScaling(now.jump, TAIL_KM),
    privacy: { ...privacy, edges: privacyEdges, reference: shares(histogram(control, privacyEdges)), population: shares(histogram(nearest, privacyEdges)) },
  };
}

/** The numbers of an audit that are kept with a saved population. */
export function metricsOf(audit: Audit): Record<string, number> {
  const tests = audit.published ? [...audit.published.distributions.filter((d) => d.use === "test"), ...audit.published.averages] : [];
  const round = (n: number) => Number(n.toFixed(4));
  return {
    publishedTests: tests.length, publishedPassed: tests.filter((t) => t.passes).length, meanGyrationKm: round(audit.gyration.means[1]),
    ...Object.fromEntries(audit.measures.flatMap((m) => [[`${m.id}Jsd`, round(m.jsd)], ...(m.wasserstein === null ? [] : [[`${m.id}WassersteinKm`, round(m.wasserstein)]])])),
    privacySafety: round(audit.privacy.safety), copies: audit.privacy.copies,
  };
}
