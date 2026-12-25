import { chainage, haversine, pointAlong, type LngLat } from "../geo";
import type { CityNetwork } from "../network/types";
import { drive, energyOfTrips, LEAST_DWELL, LOW_SOC, overnight, settle, stationsOf, type Plugs } from "./energy";
import type { Generator } from "./population";
import type { Agent } from "./types";

/** A new fast charger, and what a car takes from it on average between 20 and 80%. */
export const NEW_KW = 150;
const TAKEN_KW = 100;
export const MOST_SITES = 10;
export const REACHES = [400, 600, 800] as const;
/** Below this a driver worries. The measure of range anxiety is the share of days on which a battery gets there. */
export const ANXIOUS_SOC = 20;
/** Days that are averaged, after the batteries have settled. One day alone has too few sessions for a load curve. */
const DAYS = 60;
export const LOAD_BINS = 96;
/** When home charging starts if it is put off to the night. */
const NIGHT = 23 * 60;

/** Where parked cars run low and find no charger. The weight is how often that happens per day. */
export type Need = { at: LngLat; weight: number };
export type Charging = {
  cars: number;
  /** Mean power in every quarter of an hour, in kW per 1,000 electric cars. */
  home: number[]; public: number[]; added: number[];
  /** Share of all days on which a battery falls below 20%. */
  anxiousDays: number;
  /** Stops of more than 30 minutes on a low battery per day, and how many of them find a charger. */
  needs: number;
  served: number;
  unmet: Need[];
};

const place = (agent: Agent, stop: number): LngLat => [agent.stops[stop]![0], agent.stops[stop]![1]];

/** Lives through many days of every electric car, with chargers added at some places, and averages them. */
export function simulateCharging(agents: readonly Agent[], { router, zones }: Generator, sites: readonly LngLat[] = [], reachM = 0, night = false): Charging {
  const cars = agents.filter((a) => a.ev);
  const curves = { home: new Array<number>(LOAD_BINS).fill(0), public: new Array<number>(LOAD_BINS).fill(0), added: new Array<number>(LOAD_BINS).fill(0) };
  const existing = stationsOf(zones);
  let [anxious, needs, served] = [0, 0, 0];
  const unmet: Need[] = [];
  for (const agent of cars) {
    const near = agent.stops.map((_, i) => sites.some((s) => haversine(s, place(agent, i)) <= reachM));
    const plugs: Plugs = (a, stop) => (near[stop] ? TAKEN_KW : existing(a, stop));
    const used = energyOfTrips(agent, router);
    const missing = agent.stops.map(() => 0);
    let soc = settle(agent, used, plugs);
    for (let d = 0; d < DAYS; d++) {
      const day = drive(agent, agent.ev!, soc, used, plugs);
      if (Math.min(...day.arrivals) < ANXIOUS_SOC) anxious++;
      agent.trips.forEach((t, i) => {
        const next = agent.trips[i + 1];
        if (!next || day.arrivals[i]! >= LOW_SOC || next.times[0]! - t.times.at(-1)! <= LEAST_DWELL) return;
        needs++;
        if (plugs(agent, i + 1)) served++;
        else missing[i + 1]!++;
      });
      for (const c of day.charges) {
        const kind = c.home ? "home" : near[c.stop] ? "added" : "public";
        const start = c.home && night ? Math.max(c.at, NIGHT) : c.at;
        spread(curves[kind], start, c.minutes, c.kwh);
      }
      soc = overnight(day.end);
    }
    missing.forEach((n, i) => { if (n) unmet.push({ at: place(agent, i), weight: n / DAYS }); });
  }
  // From kilowatt-hours per bin to kilowatts, per day and per thousand cars.
  const scale = (1000 / Math.max(1, cars.length) / DAYS) * (LOAD_BINS / 24);
  const kw = (xs: number[]) => xs.map((x) => x * scale);
  return { cars: cars.length, home: kw(curves.home), public: kw(curves.public), added: kw(curves.added), anxiousDays: anxious / Math.max(1, cars.length * DAYS), needs: needs / DAYS, served: served / DAYS, unmet };
}

/** Puts the energy of a session into the quarters of an hour it lasts. The night goes on into the next morning. */
function spread(curve: number[], start: number, minutes: number, kwh: number) {
  const width = 1440 / LOAD_BINS;
  for (let m = start; m < start + minutes; ) {
    const next = Math.min(start + minutes, (Math.floor(m / width) + 1) * width);
    curve[Math.floor(m / width) % LOAD_BINS]! += (kwh * (next - m)) / minutes;
    m = next;
  }
}

export type Candidate = { name: string; at: LngLat; link: string };

/** Places a charger can stand: along every road that cars may use, about every 250 m, and at the crossings. */
export function candidates(network: CityNetwork): Candidate[] {
  const out: Candidate[] = [];
  const names = new Map(network.nodes.map((n) => [n.key, n]));
  const taken = new Set<string>();
  for (const l of network.links) {
    if (!l.access.includes("MOTOR") || l.type === "BRIDGE") continue;
    for (const key of [l.from, l.to]) if (!taken.has(key)) { taken.add(key); out.push({ name: names.get(key)!.name, at: names.get(key)!.at, link: l.code }); }
    const along = chainage(l.line);
    const length = along.at(-1)!;
    const parts = Math.round(length / 250);
    for (let i = 1; i < parts; i++) {
      const at = pointAlong(l.line, along, (i / parts) * length);
      const closest = network.nodes.reduce((a, b) => (haversine(b.at, at) < haversine(a.at, at) ? b : a));
      out.push({ name: `Near ${closest.name}`, at, link: l.code });
    }
  }
  return out;
}

export type Site = Candidate & { /** Needs per day that no earlier site covers. */ gain: number };

/**
 * The maximal covering location problem (Church and ReVelle, 1974): choose k places so that as much need as possible lies within reach.
 * Greedy, always the place that adds the most. That never gives less than 63% of the best possible cover (Nemhauser et al., 1978).
 */
export function cover(places: readonly Candidate[], needs: readonly Need[], k: number, reachM: number): { sites: Site[]; covered: number; total: number } {
  const within = places.map((p) => needs.flatMap((n, i) => (haversine(p.at, n.at) <= reachM ? [i] : [])));
  const open = needs.map((n) => n.weight);
  const total = open.reduce((a, b) => a + b, 0);
  const sites: Site[] = [];
  let covered = 0;
  while (sites.length < k) {
    let [best, gain] = [-1, 1e-9];
    within.forEach((list, i) => { const g = list.reduce((s, n) => s + open[n]!, 0); if (g > gain + 1e-9) [best, gain] = [i, g]; });
    if (best < 0) break;
    for (const n of within[best]!) open[n] = 0;
    covered += gain;
    sites.push({ ...places[best]!, gain });
  }
  return { sites, covered, total };
}

export type SitingPlan = { sites: Site[]; covered: number; total: number; before: Charging; after: Charging };

export function planChargers(network: CityNetwork, agents: readonly Agent[], generator: Generator, k: number, reachM: number, night: boolean): SitingPlan {
  const before = simulateCharging(agents, generator);
  const { sites, covered, total } = cover(candidates(network), before.unmet, k, reachM);
  return { sites, covered, total, before, after: simulateCharging(agents, generator, sites.map((s) => s.at), reachM, night) };
}
