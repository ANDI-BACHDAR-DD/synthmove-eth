import { toPlane, type LngLat } from "../geo";
import type { CityNetwork } from "../network/types";
import type { Agent } from "../mobility/types";
import { quantile } from "./stats";

type Xy = readonly [number, number];
type Track = { stops: Xy[]; route: number };

const STEP_M = 100;
/** Share of the reference that is allowed to be "too close" to one another. It sets the threshold. */
export const CONTROL_SHARE = 0.05;
/** Positions are kept to about a metre, so closer than this is the same day. */
const COPY_M = 2;

function toSegment([x, y]: Xy, [ax, ay]: Xy, [bx, by]: Xy): number {
  const [dx, dy] = [bx - ax, by - ay];
  const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - f * dx, y - ay - f * dy);
}

/** The Hausdorff distance between two sets of points: how far one has to go, at worst, from a point of either to the other. */
export function hausdorff(a: readonly Xy[], b: readonly Xy[], giveUp = Infinity): number {
  let worst = 0;
  for (const [from, to] of [[a, b], [b, a]] as const) for (const [x, y] of from) {
    let near = Infinity;
    for (const [u, v] of to) near = Math.min(near, (x - u) ** 2 + (y - v) ** 2);
    if (near > worst) { worst = near; if (worst >= giveUp * giveUp) return Infinity; }
  }
  return Math.sqrt(worst);
}

/**
 * How alike two days are: the larger of two Hausdorff distances, between the places where people stayed and between the routes they
 * took. Many share a route, and few pairs of routes exist, so each pair is measured once.
 */
export class Days {
  readonly #plane: (p: LngLat) => Xy;
  /** Points every 100 m along each link, with the distance from each to every link. */
  readonly #samples: Float64Array[][];
  readonly #routes: number[][] = [];
  readonly #known = new Map<string, number>();
  readonly #between = new Map<number, number>();

  constructor(network: CityNetwork) {
    this.#plane = toPlane(network.nodes[0]!.at);
    const lines = network.links.map((l) => l.line.map(this.#plane));
    this.#samples = lines.map((line) => {
      const points: Xy[] = [line[0]!];
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP_M);
        for (let k = 1; k <= parts; k++) points.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
      }
      return points.map((p) => Float64Array.from(lines, (other) => { let d = Infinity; for (let i = 1; i < other.length; i++) d = Math.min(d, toSegment(p, other[i - 1]!, other[i]!)); return d; }));
    });
  }

  track(agent: Agent): Track {
    const links = [...new Set(agent.trips.flatMap((t) => t.links.map((l) => Math.abs(l) - 1)))].sort((a, b) => a - b);
    const key = links.join();
    let route = this.#known.get(key);
    if (route === undefined) this.#known.set(key, (route = this.#routes.push(links) - 1));
    return { stops: agent.stops.slice(0, -1).map((s) => this.#plane([s[0], s[1]])), route };
  }

  #oneWay(a: readonly number[], b: readonly number[]): number {
    let worst = 0;
    for (const link of a) {
      if (b.includes(link)) continue;
      for (const distances of this.#samples[link]!) { let near = Infinity; for (const other of b) near = Math.min(near, distances[other]!); worst = Math.max(worst, near); }
    }
    return worst;
  }

  #routeDistance(i: number, j: number): number {
    if (i === j) return 0;
    const key = Math.min(i, j) * 65536 + Math.max(i, j);
    let d = this.#between.get(key);
    if (d === undefined) this.#between.set(key, (d = Math.max(this.#oneWay(this.#routes[i]!, this.#routes[j]!), this.#oneWay(this.#routes[j]!, this.#routes[i]!))));
    return d;
  }

  /** Metres from one day to the most similar of many. `skip` leaves one out: a person is not their own neighbour. */
  nearest(day: Track, among: readonly Track[], skip = -1): number {
    let best = Infinity;
    for (let i = 0; i < among.length; i++) {
      if (i === skip) continue;
      const other = among[i]!;
      const stops = hausdorff(day.stops, other.stops, best);
      if (stops < best) best = Math.min(best, Math.max(stops, this.#routeDistance(day.route, other.route)));
    }
    return best;
  }
}

export type Privacy = {
  /** Metres from everyone to the most similar person of the reference. */
  nearest: number[];
  /** The same within the reference: how alike two unrelated people are. */
  control: number[];
  /** Closer than this is too close. Within the reference, 5% are. */
  threshold: number;
  tooClose: number;
  copies: number;
  /** 1 minus the excess risk over the control, 0 to 1. */
  safety: number;
  passes: boolean;
};

/** What the reference looks like from within. It is the same for every population held against it, so it is worked out once. */
const within = new WeakMap<readonly Agent[], { days: Days; known: Track[]; control: number[] }>();
function lookWithin(network: CityNetwork, reference: readonly Agent[]) {
  let seen = within.get(reference);
  if (!seen) {
    const days = new Days(network);
    const known = reference.map((a) => days.track(a));
    within.set(reference, (seen = { days, known, control: known.map((d, i) => days.nearest(d, known, i)) }));
  }
  return seen;
}

/**
 * Nearest-neighbour audit. Unrelated people resemble each other too, because everyone shares one network. So what counts is not that
 * someone has a near twin, but whether that is more common than within the reference itself. The excess is scaled as in the
 * Anonymeter framework (Giomi et al., 2023): (attack - control) / (1 - control).
 */
export function auditPrivacy(network: CityNetwork, people: readonly Agent[], reference: readonly Agent[]): Privacy {
  const { days, known, control } = lookWithin(network, reference);
  const nearest = people.map((a) => days.nearest(days.track(a), known));
  const threshold = quantile(control, CONTROL_SHARE);
  const share = (xs: readonly number[]) => xs.filter((d) => d < threshold).length / xs.length;
  const [tooClose, base] = [share(nearest), share(control)];
  const copies = nearest.filter((d) => d < COPY_M).length;
  // Two standard errors of the difference: less than that is chance.
  const chance = 2 * Math.sqrt(base * (1 - base) * (1 / people.length + 1 / reference.length));
  return { nearest, control, threshold, tooClose, copies, safety: 1 - Math.max(0, (tooClose - base) / (1 - base)), passes: copies === 0 && tooClose <= base + chance };
}
