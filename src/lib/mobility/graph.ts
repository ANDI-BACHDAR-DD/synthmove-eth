import type { Access, CityNetwork, NetworkLink } from "../network/types";
import type { CityProfile } from "./profiles";
import type { Mode } from "./types";

export const ACCESS_OF: Record<Mode, Access> = { TRANSIT: "TRANSIT", EV: "MOTOR", CAR: "MOTOR", MOTORBIKE: "MOTOR", BIKE: "BIKE", WALK: "WALK" };
export const WALK_KMH = 4.8;
const BIKE_KMH = 17;
/** Minutes lost when changing between a train and a tram or bus. */
const TRANSFER_MINUTES = 3;

/** How much longer a motor vehicle takes at this hour, from 1 (free) to about 1.7 (evening peak). */
export const congestion = (minute: number) => {
  const hour = minute / 60;
  return 1 + 0.55 * Math.exp(-(((hour - 7.8) / 0.9) ** 2)) + 0.7 * Math.exp(-(((hour - 17.4) / 1.2) ** 2));
};

export type Route = { links: number[]; lengthM: number; /** Without traffic, waiting and the way to the network. */ minutes: number };
type Tree = Map<number, { cost: number; lengthM: number; via: number; before: number }>;

/** Shortest paths by time over the links that are open. Closing a link changes every path that used it, which is what couples behaviour to topology. */
export class Router {
  readonly links: readonly NetworkLink[];
  readonly #index = new Map<string, number>();
  readonly #out: { link: NetworkLink; to: number; seq: number }[][];
  readonly #trees = new Map<string, Tree>();
  readonly #routes = new Map<string, Route | null>();

  constructor(readonly network: CityNetwork, readonly profile: Pick<CityProfile, "transitRoadKmh">, closed: ReadonlySet<string> = new Set()) {
    this.links = network.links;
    network.nodes.forEach((n, i) => this.#index.set(n.key, i));
    this.#out = network.nodes.map(() => []);
    for (const link of network.links) {
      if (closed.has(link.code)) continue;
      const [a, b] = [this.indexOf(link.from), this.indexOf(link.to)];
      this.#out[a]!.push({ link, to: b, seq: link.seq });
      this.#out[b]!.push({ link, to: a, seq: -link.seq });
    }
  }

  indexOf(node: string): number {
    const i = this.#index.get(node);
    if (i === undefined) throw new Error(`Unknown node ${node}`);
    return i;
  }

  link(seq: number): NetworkLink {
    const link = this.links[Math.abs(seq) - 1];
    if (!link) throw new Error(`Unknown link ${seq}`);
    return link;
  }

  startOf = (seq: number) => (seq > 0 ? this.link(seq).from : this.link(seq).to);
  endOf = (seq: number) => (seq > 0 ? this.link(seq).to : this.link(seq).from);

  kmh(link: NetworkLink, access: Access): number {
    if (access === "WALK") return WALK_KMH;
    if (access === "BIKE") return link.type === "BIKE_CORRIDOR" ? link.baseSpeedKmh : BIKE_KMH;
    if (access === "TRANSIT") return link.type === "RAIL" ? link.baseSpeedKmh : Math.min(this.profile.transitRoadKmh, link.baseSpeedKmh);
    return link.baseSpeedKmh;
  }

  /** Minutes on a link when entered at a minute of the day. Trams and buses share part of the traffic, trains none of it. */
  minutesAt(link: NetworkLink, access: Access, minute: number): number {
    const free = (link.lengthM / 1000 / this.kmh(link, access)) * 60;
    if (link.type === "RAIL" || access === "WALK" || access === "BIKE") return free;
    const extra = congestion(minute) - 1;
    return free * (1 + extra * (access === "TRANSIT" ? 0.4 : 1));
  }

  route(access: Access, from: string, to: string): Route | null {
    const key = `${access}|${from}|${to}`;
    const known = this.#routes.get(key);
    if (known !== undefined) return known;
    const tree = this.#tree(access, from);
    const target = this.indexOf(to);
    // Two states per node: arrived by road (even) or by rail (odd).
    const ends = [2 * target, 2 * target + 1].filter((s) => tree.has(s)).sort((a, b) => tree.get(a)!.cost - tree.get(b)!.cost);
    let route: Route | null = null;
    if (ends.length) {
      const links: number[] = [];
      for (let state = ends[0]!; tree.get(state)!.before >= 0; state = tree.get(state)!.before) links.unshift(tree.get(state)!.via);
      route = { links, lengthM: tree.get(ends[0]!)!.lengthM, minutes: tree.get(ends[0]!)!.cost };
    }
    this.#routes.set(key, route);
    return route;
  }

  #tree(access: Access, from: string): Tree {
    const key = `${access}|${from}`;
    const known = this.#trees.get(key);
    if (known) return known;
    const start = 2 * this.indexOf(from);
    const tree: Tree = new Map([[start, { cost: 0, lengthM: 0, via: 0, before: -1 }]]);
    const done = new Set<number>();
    for (;;) {
      let state = -1;
      for (const [s, v] of tree) if (!done.has(s) && (state < 0 || v.cost < tree.get(state)!.cost)) state = s;
      if (state < 0) break;
      done.add(state);
      const here = tree.get(state)!;
      for (const { link, to, seq } of this.#out[state >> 1]!) {
        if (!link.access.includes(access)) continue;
        const rail = link.type === "RAIL" ? 1 : 0;
        const change = access === "TRANSIT" && here.before >= 0 && (state & 1) !== rail ? TRANSFER_MINUTES : 0;
        const cost = here.cost + change + (link.lengthM / 1000 / this.kmh(link, access)) * 60;
        const next = 2 * to + (access === "TRANSIT" ? rail : 0);
        const old = tree.get(next);
        if (!old || cost < old.cost - 1e-9) tree.set(next, { cost, lengthM: here.lengthM + link.lengthM, via: seq, before: state });
      }
    }
    this.#trees.set(key, tree);
    return tree;
  }

  /** Times along a route: reaching the network, then the end of every link, with the traffic of the hour, waiting and changes. */
  timesAlong(access: Access, links: readonly number[], start: number, wait: number): number[] {
    const times = [start];
    let now = start + (access === "TRANSIT" && links.length ? wait : 0);
    let rail: boolean | null = null;
    for (const seq of links) {
      const link = this.link(seq);
      const onRail = link.type === "RAIL";
      if (access === "TRANSIT" && rail !== null && rail !== onRail) now += TRANSFER_MINUTES;
      rail = onRail;
      now += this.minutesAt(link, access, now);
      times.push(now);
    }
    return times;
  }
}
