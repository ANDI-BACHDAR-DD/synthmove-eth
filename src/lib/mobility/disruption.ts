import { pointAlong, chainage, type LngLat } from "../geo";
import type { CityNetwork } from "../network/types";
import { applyEnergy } from "./energy";
import { ACCESS_OF } from "./graph";
import { createGenerator, travel, type Generator } from "./population";
import { CHOICES, type Choice } from "./profiles";
import { seeded } from "./random";
import { summarize, type Summary } from "./summary";
import { MODES, type Agent, type Mode, type Trip } from "./types";

/** Minutes of travel weigh this much in the choice of a mode, as in `chooseMode`. */
const PER_MINUTE = 0.07;
/** The volume-delay function of the Bureau of Public Roads. */
const BPR = { alpha: 0.15, beta: 4 } as const;
/** Without an errand between them, two trips are at least this far apart. */
const LEAST_STAY = 10;
const DAY = 1439;

export type LinkChange = { code: string; name: string; before: number; after: number };
export type Disruption = {
  /** The same people on an undisturbed day, and with the links closed. */
  baseline: Agent[];
  agents: Agent[];
  before: Summary;
  after: Summary;
  /** People whose usual way used a closed link. */
  affected: number;
  rerouted: number;
  switched: number;
  /** People with nowhere to go: a place of their day cannot be reached by any mode. They are not in `agents`. */
  stranded: number;
  /** Mean extra minutes per day of those who found another way with the same mode. */
  delay: number;
  /** Hours lost by everyone together, for a change of mode the loss it implies, and the part borne by people whose way did not change. */
  hoursLost: number;
  hoursLostOthers: number;
  /** Percentage points of all people who travel, by mode. */
  shift: Record<Mode, number>;
  /** Links that carry more people than before, most extra people first. */
  spill: LinkChange[];
  heat: { at: LngLat; weight: number }[];
};

const choiceOf = (mode: Mode): Choice => (mode === "EV" ? "CAR" : mode);
const minutesOf = (trips: readonly Trip[]) => trips.reduce((s, t) => s + t.times.at(-1)! - t.times[0]!, 0);
const onRoad = (mode: Mode) => mode === "CAR" || mode === "EV" || mode === "MOTORBIKE";

/** Mean minutes per trip of a day by every mode. Infinite where a place cannot be reached. */
function costs({ router, profile, zones }: Generator, agent: Agent): Map<Choice, number> {
  const out = new Map<Choice, number>();
  for (const choice of CHOICES) {
    if (profile.constants[choice] === undefined) continue;
    let total = 0;
    for (let i = 1; i < agent.stops.length; i++) total += (router.route(ACCESS_OF[choice], zones[agent.stops[i - 1]![2]]!.node, zones[agent.stops[i]![2]]!.node)?.minutes ?? Infinity) + (choice === "TRANSIT" ? profile.transitWait : 0);
    out.set(choice, total / (agent.stops.length - 1));
  }
  return out;
}

/**
 * Whether someone changes mode when the times change. The tastes that made them choose what they did are drawn once, given that choice
 * (Gumbel errors, truncated so that the mode in use was the best). Then the new times decide. So nobody switches without a reason, and
 * the same person always decides the same way.
 */
export function reconsider(current: Choice, constants: Partial<Record<Choice, number>>, before: ReadonlyMap<Choice, number>, after: ReadonlyMap<Choice, number>, random: () => number): { choice: Choice; /** What the change costs, in minutes per trip that would be as bad. */ loss: number } | null {
  const value = (c: Choice, minutes: number) => (minutes === Infinity ? -Infinity : constants[c]! - PER_MINUTE * minutes);
  const options = [...before.keys()];
  const logsum = Math.log(options.reduce((s, c) => s + Math.exp(value(c, before.get(c)!)), 0));
  const best = logsum - Math.log(-Math.log(random() || 1e-12));
  let [chosen, top]: [Choice | null, number] = [null, -Infinity];
  for (const c of options) {
    const u = random() || 1e-12;
    const old = value(c, before.get(c)!);
    const now = value(c, after.get(c)!);
    if (now === -Infinity) continue;
    const utility = c === current ? best : old === -Infinity ? -Infinity : -Math.log(Math.exp(-best) - Math.log(u) * Math.exp(-old));
    const updated = utility + now - (old === -Infinity ? 0 : old);
    if (updated > top) [chosen, top] = [c, updated];
  }
  return chosen && { choice: chosen, loss: Math.max(0, best - top) / PER_MINUTE };
}

/** People who enter each link in every hour, by the vehicles that share it. */
function loads(agents: readonly Agent[], links: number) {
  const [people, vehicles] = [new Array<number>(links + 1).fill(0), Array.from({ length: links + 1 }, () => new Array<number>(24).fill(0))];
  for (const agent of agents) for (const t of agent.trips) t.links.forEach((seq, i) => {
    people[Math.abs(seq)]!++;
    if (onRoad(agent.mode)) vehicles[Math.abs(seq)]![Math.min(23, Math.floor(t.times[i + 1]! / 60))]!++;
  });
  return { people, vehicles };
}

/** Pushes later trips back where a longer one runs into them. */
function untangle(trips: Trip[]): Trip[] {
  for (let i = 1; i < trips.length; i++) {
    const wait = trips[i - 1]!.times.at(-1)! + LEAST_STAY - trips[i]!.times[0]!;
    if (wait > 0) trips[i]!.times = trips[i]!.times.map((t) => t + wait);
  }
  const late = trips.at(-1)!.times.at(-1)! - DAY;
  // A day that would run past midnight starts earlier instead.
  if (late > 0) for (const t of trips) t.times = t.times.map((x) => Math.max(0, x - late));
  for (const t of trips) t.times = t.times.map((x) => Math.round(x * 10) / 10);
  return trips;
}

/** The day as it would have been without the jams, detours and false positions that were hidden in it. Otherwise closing a road would look good for removing a jam. */
export function undisturbed({ router, profile, zones }: Generator, agent: Agent): Agent {
  const access = ACCESS_OF[agent.mode];
  const { gps: _, ...calm } = agent;
  const trips = agent.trips.map((t, i): Trip => {
    const [a, b] = [agent.stops[i]!, agent.stops[i + 1]!];
    const way = t.links.length ? router.route(access, zones[a[2]]!.node, zones[b[2]]!.node)!.links : [];
    return { ...t, times: travel(router, profile, agent.mode, t.purpose, way, a, b, t.times[0]!).times, links: way };
  });
  return { ...calm, trips: untangle(trips) };
}

/**
 * Closes links and lets the same people live the same day: same homes, same places, same hours. They find a new way, change the mode if
 * that is better, and slow each other down where they meet. The model has one car for hundreds of real ones, so volumes are scaled:
 * the busiest road runs at its capacity in the peak hour of the undisturbed day.
 */
export function sever(network: CityNetwork, population: readonly Agent[], closed: ReadonlySet<string>, open = createGenerator(network)): Disruption {
  const people = population.map((a) => undisturbed(open, a));
  applyEnergy(people, open);
  const shut = createGenerator(network, open.profile, closed);
  const { router } = open;
  const cut = (t: Trip) => t.links.some((l) => closed.has(router.link(l).code));
  let [affected, rerouted, switched, stranded] = [0, 0, 0, 0];
  const kept: { before: Agent; after: Agent; hit: boolean; switchLoss: number | null }[] = [];

  for (const agent of people) {
    if (!agent.trips.some(cut)) { kept.push({ before: agent, after: { ...agent, trips: agent.trips.map((t) => ({ ...t })) }, hit: false, switchLoss: null }); continue; }
    affected++;
    const [was, now] = [costs(open, agent), costs(shut, agent)];
    const decision = reconsider(choiceOf(agent.mode), open.profile.constants, was, now, seeded(`${agent.id}:sever`));
    if (!decision) { stranded++; continue; }
    const { choice, loss } = decision;
    const mode: Mode = choice === choiceOf(agent.mode) ? agent.mode : choice;
    if (mode === agent.mode) rerouted++;
    else switched++;
    const switchLoss = mode === agent.mode ? null : loss * agent.trips.length;
    const trips = agent.trips.map((t, i): Trip => {
      if (mode === agent.mode && !cut(t)) return { ...t };
      const [a, b] = [agent.stops[i]!, agent.stops[i + 1]!];
      const { links } = shut.router.route(ACCESS_OF[mode], open.zones[a[2]]!.node, open.zones[b[2]]!.node)!;
      return travel(shut.router, open.profile, mode, t.purpose, links, a, b, t.times[0]!);
    });
    const after: Agent = { ...agent, mode, trips: untangle(trips) };
    if (mode !== "EV") { delete after.ev; delete after.charges; }
    kept.push({ before: agent, after, hit: true, switchLoss });
  }

  // Traffic: everyone on a road is slowed by those who are new on it.
  const [old, fresh] = [loads(people, network.links.length), loads(kept.map((k) => k.after), network.links.length)];
  const fullest = Math.max(1e-9, ...network.links.map((l) => Math.max(...old.vehicles[l.seq]!) / l.capacityPerHour));
  const delay = (seq: number, volume: number) => 1 + BPR.alpha * (volume / router.link(seq).capacityPerHour / fullest) ** BPR.beta;
  let [lost, lostOthers, lostRerouted] = [0, 0, 0];
  for (const k of kept) {
    if (onRoad(k.after.mode)) {
      for (const t of k.after.trips) {
        let extra = 0;
        t.times = t.times.map((time, i) => {
          if (i >= 2 && i < t.times.length - 1) {
            const seq = Math.abs(t.links[i - 2]!);
            const hour = Math.min(23, Math.floor(t.times[i - 1]! / 60));
            const factor = delay(seq, fresh.vehicles[seq]![hour]!) / delay(seq, old.vehicles[seq]![hour]!);
            if (factor > 1) extra += (time - t.times[i - 1]!) * (factor - 1);
          }
          return time + extra;
        });
      }
      untangle(k.after.trips);
    }
    // Someone who walked and now rides may be faster, and still worse off. For them counts what their choice says they lost.
    const more = k.switchLoss ?? minutesOf(k.after.trips) - minutesOf(k.before.trips);
    lost += more;
    if (!k.hit) lostOthers += more;
    else if (k.switchLoss === null) lostRerouted += more;
  }

  const agents = kept.map((k) => k.after);
  applyEnergy(agents, open);
  const share = (list: readonly Agent[], mode: Mode) => (100 * list.filter((a) => a.mode === mode).length) / Math.max(1, list.length);
  const spill = network.links.map((l) => ({ code: l.code, name: l.name, before: old.people[l.seq]!, after: fresh.people[l.seq]! })).filter((l) => l.after > l.before).sort((a, b) => b.after - b.before - (a.after - a.before));
  const most = spill[0] ? spill[0].after - spill[0].before : 1;
  return {
    baseline: people, agents, before: summarize(people, open), after: summarize(agents, open), affected, rerouted, switched, stranded,
    delay: lostRerouted / Math.max(1, rerouted), hoursLost: lost / 60, hoursLostOthers: lostOthers / 60,
    shift: Object.fromEntries(MODES.map((m) => [m, share(agents, m) - share(people, m)])) as Record<Mode, number>,
    spill,
    heat: spill.flatMap(({ code, before, after }) => {
      const { line } = network.links.find((l) => l.code === code)!;
      const along = chainage(line);
      const weight = (after - before) / most;
      const parts = Math.max(1, Math.round(along.at(-1)! / 90));
      return weight < 0.08 ? [] : Array.from({ length: parts + 1 }, (_, i) => ({ at: pointAlong(line, along, (i / parts) * along.at(-1)!), weight }));
    }),
  };
}

/** Links worth cutting: those that carry the most people, bridges and rails first. */
export function busiest(network: CityNetwork, people: readonly Agent[]): { code: string; people: number }[] {
  const counts = loads(people, network.links.length).people;
  return network.links.map((l) => ({ code: l.code, people: counts[l.seq]! })).sort((a, b) => b.people - a.people);
}

