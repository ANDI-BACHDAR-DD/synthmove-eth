import { haversine, insidePolygon, shift, type LngLat } from "../geo";
import type { CityNetwork, Zone } from "../network/types";
import { applyEnergy, settleBatteries } from "./energy";
import { ACCESS_OF, Router } from "./graph";
import { CHOICES, PROFILES, type Choice, type CityProfile } from "./profiles";
import { normal, seeded } from "./random";
import type { Agent, Cohort, Mode, PopulationParams, Purpose, Stop, Trip } from "./types";

/** Days of life before the day that is kept, in which people collect the places they return to. */
const HISTORY_DAYS = 14;
const DAY_END = 1435;
const tenth = (n: number) => Math.round(n * 10) / 10;

/** Song et al. (2010): the more places someone knows, the less likely the next one is new. */
export const explorationProbability = (rho: number, gamma: number, known: number) => Math.min(1, rho * Math.max(1, known) ** -gamma);

export function pick<T>(random: () => number, items: readonly T[], weight: (item: T) => number): T {
  const weights = items.map(weight);
  let left = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) if ((left -= weights[i]!) <= 0) return items[i]!;
  return items.at(-1)!;
}

/** One step of the model: somewhere new, drawn by its appeal from here, or back to a known place, drawn by how often it was visited. Null when there is neither. */
export function nextPlace(random: () => number, { rho, gamma }: Pick<PopulationParams, "rho" | "gamma">, options: { known: number; fresh: readonly number[]; returns: readonly (readonly [place: number, visits: number])[]; appeal: (place: number) => number }): number | null {
  const { known, fresh, returns, appeal } = options;
  if (!fresh.length && !returns.length) return null;
  const explore = fresh.length > 0 && (!returns.length || random() < explorationProbability(rho, gamma, known));
  return explore ? pick(random, fresh, appeal) : pick(random, returns, ([, visits]) => visits)[0];
}

export type Generator = { router: Router; profile: CityProfile; zones: readonly Zone[] };

export function createGenerator(network: CityNetwork, profile = PROFILES[network.city], closed: ReadonlySet<string> = new Set()): Generator {
  return { router: new Router(network, profile, closed), profile, zones: network.zones };
}

const DISCRETIONARY: Partial<Record<Zone["type"], number>> = { LEISURE: 1.3, COMMERCIAL: 1, TRANSIT_HUB: 0.25 };

/** Topology-coupled EPR: a whole population, one day, the same every time for the same parameters. */
export function generatePopulation(network: CityNetwork, params: PopulationParams, generator = createGenerator(network)): Agent[] {
  const { zones, router } = generator;
  const at = new Map(network.nodes.map((n) => [n.key, n.at]));
  /** The time between two places as people think of it: by the faster of car and public transport. Infinite when neither gets there. */
  const reach = (a: Zone, b: Zone) => Math.min(...(["MOTOR", "TRANSIT"] as const).map((m) => router.route(m, a.node, b.node)?.minutes ?? Infinity));
  const minutes = zones.map((a) => zones.map((b) => reach(a, b)));
  const index = new Map(zones.map((z, i) => [z, i]));
  const gravity = (from: number, to: number, scale: number) => Math.exp(-minutes[from]![to]! / scale);

  const homes = zones.filter((z) => z.type === "RESIDENTIAL");
  const lodgings = zones.filter((z) => z.type === "COMMERCIAL" || z.type === "TRANSIT_HUB" || z.type === "LEISURE").filter((z) => reach(z, homes[0]!) < Infinity);
  const { jobs } = generator.profile;
  const offices = zones.filter((z) => (jobs ? (jobs[z.key] ?? 0) > 0 : z.type === "WORK_EDU" || z.type === "COMMERCIAL"));
  const campuses = zones.filter((z) => z.type === "WORK_EDU");
  const outings = zones.filter((z) => DISCRETIONARY[z.type]);

  return Array.from({ length: params.agents }, (_, n): Agent => {
    const id = `${network.city}-${String(n + 1).padStart(4, "0")}`;
    const random = seeded(`${params.seed}:${id}`);
    const cohort: Cohort = random() < params.visitorShare ? "VISITOR" : random() < generator.profile.studentShare ? "STUDENT" : "COMMUTER";
    const visitor = cohort === "VISITOR";
    const home = index.get(pick(random, visitor ? lodgings : homes, (z) => z.weight))!;
    const pull = (z: Zone) => (cohort === "COMMUTER" && jobs ? jobs[z.key]! : z.weight * (z.type === "COMMERCIAL" ? 0.5 : 1));
    const anchor = visitor ? null : index.get(pick(random, (cohort === "STUDENT" ? campuses : offices).filter((z) => index.get(z) !== home), (z) => pull(z) * gravity(home, index.get(z)!, 20)))!;

    // Exploration and preferential return over the history. Whether a place can be explored at all depends on the network.
    const visits = new Map<number, number>();
    const known = () => new Set([home, ...(anchor === null ? [] : [anchor]), ...visits.keys()]).size;
    const nextOuting = (from: number): number => {
      const returns = [...visits].filter(([z]) => z !== from && minutes[from]![z]! < Infinity);
      const fresh = outings.map((z) => index.get(z)!).filter((z) => z !== from && z !== home && !visits.has(z) && minutes[from]![z]! < Infinity);
      const to = nextPlace(random, params, { known: known(), fresh, returns, appeal: (z) => zones[z]!.weight * DISCRETIONARY[zones[z]!.type]! * gravity(from, z, visitor ? 28 : 16) }) ?? home;
      if (to !== home) visits.set(to, (visits.get(to) ?? 0) + 1);
      return to;
    };
    const outingsToday = () => { const r = random(); return visitor ? (r < 0.25 ? 2 : r < 0.75 ? 3 : 4) : r < 0.48 ? 0 : r < 0.86 ? 1 : 2; };
    const day = (): number[] => {
      const chain = [home];
      if (anchor !== null) chain.push(anchor);
      for (let k = outingsToday(); k > 0; k--) chain.push(nextOuting(chain.at(-1)!));
      return [...chain, home].filter((z, i, all) => i === 0 || z !== all[i - 1]);
    };
    for (let d = 0; d < (visitor ? 2 : HISTORY_DAYS); d++) day();
    let chain = day();
    if (chain.length < 3) chain = [home, anchor ?? nextOuting(home), home];

    const spot = (z: number): Stop => {
      const node = at.get(zones[z]!.node)!;
      for (;;) {
        const [east, north] = [normal(random) * 130, normal(random) * 130];
        const p = shift(node, east, north);
        if (Math.hypot(east, north) < 330 && !insidePolygon(p, generator.profile.water)) return [Number(p[0].toFixed(5)), Number(p[1].toFixed(5)), z];
      }
    };
    const homeSpot = spot(home);
    const stops = chain.map((z, i) => (z === home && (i === 0 || i === chain.length - 1) ? homeSpot : spot(z)));
    const mode = chooseMode(generator, chain, random, params.evShare);
    const trips = schedule(generator, { cohort, mode, chain, stops, anchor, random });
    const agent: Agent = { id, cohort, mode, stops: stops.slice(0, trips.length + 1), trips };
    if (mode === "EV") {
      // Anywhere in its cycle to begin with. The days before the one that is kept settle it.
      const socStart = 20 + 60 * random();
      agent.ev = { kwh: pick(random, [40, 52, 60, 77], (k) => (k === 77 ? 0.8 : 1)), socStart, homeCharger: !visitor && random() < generator.profile.homeChargerShare, plugBelow: Math.round(35 + 35 * random()) };
    }
    return agent;
  });
}

/** One main mode for the whole day: a car that stays at home in the morning is not there in the evening. Multinomial logit on the mean minutes per trip. */
export function chooseMode({ router, profile, zones }: Generator, chain: readonly number[], random: () => number, evShare: number): Mode {
  const options = CHOICES.flatMap((choice) => {
    const constant = profile.constants[choice];
    if (constant === undefined) return [];
    let total = 0;
    for (let i = 1; i < chain.length; i++) {
      const route = router.route(ACCESS_OF[choice], zones[chain[i - 1]!]!.node, zones[chain[i]!]!.node);
      if (!route) return [];
      total += route.minutes + (choice === "TRANSIT" ? profile.transitWait : 0);
    }
    return [{ choice, weight: Math.exp(constant - 0.07 * (total / (chain.length - 1))) }];
  });
  const choice: Choice = options.length ? pick(random, options, (o) => o.weight).choice : "WALK";
  return choice === "CAR" && random() < evShare ? "EV" : choice;
}

const DWELL: Record<Purpose, readonly [mean: number, spread: number, least: number]> = { WORK: [490, 45, 240], STUDY: [330, 90, 100], LEISURE: [85, 35, 25], HOME: [0, 0, 0] };

function schedule({ router, profile, zones }: Generator, day: { cohort: Cohort; mode: Mode; chain: number[]; stops: Stop[]; anchor: number | null; random: () => number }): Trip[] {
  const { cohort, mode, chain, stops, anchor, random } = day;
  const access = ACCESS_OF[mode];
  const [mean, spread] = cohort === "VISITOR" ? [600, 60] : cohort === "STUDENT" ? [515, 65] : random() < 0.05 ? [810, 30] : [452, 36];
  let now = Math.max(290, mean + normal(random) * spread);
  const trips: Trip[] = [];
  for (let i = 1; i < chain.length; i++) {
    const [from, to] = [zones[chain[i - 1]!]!, zones[chain[i]!]!];
    const last = i === chain.length - 1;
    const purpose: Purpose = last ? "HOME" : chain[i] === anchor && i === 1 ? (cohort === "STUDENT" ? "STUDY" : "WORK") : "LEISURE";
    const route = router.route(access, from.node, to.node) ?? { links: [], lengthM: 0, minutes: 0 };
    trips.push(travel(router, profile, mode, purpose, route.links, stops[i - 1]!, stops[i]!, now));
    if (!last) {
      const [mean2, spread2, least] = DWELL[purpose];
      now = trips.at(-1)!.times.at(-1)! + Math.max(least, mean2 + normal(random) * spread2);
    }
  }
  // A day that would run past midnight loses minutes at its stops, never on the road.
  const late = trips.at(-1)!.times.at(-1)! - DAY_END;
  if (late > 0) for (const trip of trips) trip.times = trip.times.map((t) => tenth(t - late));
  return trips;
}

/** A trip with its times. The first and last few hundred metres, between a door and the network, are walked or driven slowly. */
export function travel(router: Router, profile: Pick<CityProfile, "transitWait">, mode: Mode, purpose: Purpose, links: number[], from: Stop, to: Stop, start: number): Trip {
  const access = ACCESS_OF[mode];
  const node = (key: string): LngLat => router.network.nodes[router.indexOf(key)]!.at;
  const slow = links.length && access !== "WALK" && access !== "TRANSIT" ? 220 : 80;
  const a: LngLat = [from[0], from[1]];
  const b: LngLat = [to[0], to[1]];
  const first = links.length ? node(router.startOf(links[0]!)) : a;
  const end = links.length ? node(router.endOf(links.at(-1)!)) : a;
  const times = router.timesAlong(access, links, start + haversine(a, first) / slow, profile.transitWait);
  return { purpose, links, times: [start, ...times, times.at(-1)! + Math.max(0.5, haversine(end, b) / slow)].map(tenth) };
}

/** Population with batteries: what the seeder and the interactive generator call when nothing has to be injected in between. */
export function synthesize(network: CityNetwork, params: PopulationParams, generator = createGenerator(network)): Agent[] {
  const agents = generatePopulation(network, params, generator);
  settleBatteries(agents, generator);
  applyEnergy(agents, generator);
  return agents;
}
