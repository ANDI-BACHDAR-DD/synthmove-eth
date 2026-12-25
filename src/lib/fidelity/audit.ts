import { buildSample } from "../demo/sample";
import { createGenerator, generatePopulation } from "../mobility/population";
import { PROFILES } from "../mobility/profiles";
import { toParams, type Settings } from "../mobility/settings";
import type { Agent } from "../mobility/types";
import { NETWORKS } from "../network";
import type { City } from "../network/types";
import { gyrations, jumpKm, legsOf, originDestination } from "./measures";
import { comparePublished } from "./published";
import { auditPrivacy } from "./privacy";
import { histogram, jensenShannon, mean, tailScaling, wasserstein, type Scaling } from "./stats";

/** Redraws of the reference that show how much two draws of the same city differ by chance. */
const REDRAWS = 8;
/** Student's t for 99% and 7 degrees of freedom. */
const T99 = 2.998;
/** Kilometres from which a jump counts as part of the tail. Below lies the size of a neighbourhood. */
const TAIL_KM = 1;

export type Measure = {
  id: "gyration" | "jump" | "od";
  name: string;
  jsd: number;
  /** What a redraw stays below in 99 of 100 cases: a prediction bound from the redraws. */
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

function bound(xs: readonly number[]): number {
  const m = mean(xs);
  return m + T99 * Math.sqrt((xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) * (1 + 1 / xs.length));
}

/** Everything the fidelity lab shows about a population. The same code runs in a worker of the browser and on the server. */
export function auditPopulation(city: City, agents: readonly Agent[], settings: Settings, isReference: boolean): Audit {
  const network = NETWORKS[city];
  const generator = createGenerator(network);
  const defaults = { city, ...PROFILES[city].defaults };
  const redraw = (name: string, people: number) => generatePopulation(network, { ...defaults, agents: people, seed: `${defaults.seed}:${name}` }, generator);
  const reference = isReference ? agents : buildSample(city).agents;
  const people = isReference ? generatePopulation(network, { ...toParams(city, settings), seed: `${settings.seed}:second` }, generator) : agents;

  const gyrationEdges = city === "ZRH" ? steps(12, 0.4) : steps(12, 0.6);
  const jumpEdges = Array.from({ length: 15 }, (_, i) => 0.1 * 10 ** (i / 7));
  const zones = network.zones.length;
  const read = (a: readonly Agent[]) => ({ gyration: gyrations(a), jump: legsOf(a).map(jumpKm), od: originDestination(a, zones) });
  const base = read(reference);
  const now = read(people);
  const between = (a: typeof base) => ({
    gyration: [jensenShannon(histogram(base.gyration, gyrationEdges), histogram(a.gyration, gyrationEdges)), wasserstein(base.gyration, a.gyration)] as const,
    jump: [jensenShannon(histogram(base.jump, jumpEdges), histogram(a.jump, jumpEdges)), wasserstein(base.jump, a.jump)] as const,
    od: [jensenShannon(base.od, a.od), null] as const,
  });
  const measured = between(now);
  const chance = Array.from({ length: REDRAWS }, (_, i) => between(read(redraw(`redraw-${i}`, people.length))));
  const measure = (id: Measure["id"], name: string): Measure => {
    const [jsd, w] = measured[id];
    const jsdByChance = bound(chance.map((c) => c[id][0]));
    const byChance = w === null ? null : bound(chance.map((c) => c[id][1] ?? 0));
    return { id, name, jsd, jsdByChance, wasserstein: w, wassersteinByChance: byChance, withinChance: jsd <= jsdByChance && (w === null || w <= byChance!) };
  };
  const density = (xs: readonly number[]) => shares(histogram(xs, jumpEdges)).map((s, i) => s / (jumpEdges[i + 1]! - jumpEdges[i]!));

  const { nearest, control, ...privacy } = auditPrivacy(network, people, reference);
  const privacyEdges = steps(16, 50);
  return {
    standIn: isReference, people: people.length,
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
  const tests = audit.published ? [...audit.published.distributions.filter((d) => !d.fitted), ...audit.published.averages] : [];
  const round = (n: number) => Number(n.toFixed(4));
  return {
    publishedTests: tests.length, publishedPassed: tests.filter((t) => t.passes).length, meanGyrationKm: round(audit.gyration.means[1]),
    ...Object.fromEntries(audit.measures.flatMap((m) => [[`${m.id}Jsd`, round(m.jsd)], ...(m.wasserstein === null ? [] : [[`${m.id}WassersteinKm`, round(m.wasserstein)]])])),
    privacySafety: round(audit.privacy.safety), copies: audit.privacy.copies,
  };
}
