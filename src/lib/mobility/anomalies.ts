import { haversine, shift, type LngLat } from "../geo";
import type { Router } from "./graph";
import { travel, type Generator } from "./population";
import { Playback } from "./position";
import { seeded } from "./random";
import type { Agent, Anomaly, Mode } from "./types";

const ON_WHEELS: readonly Mode[] = ["CAR", "EV", "MOTORBIKE"];
const kmh = (metres: number, minutes: number) => metres / 1000 / (minutes / 60);
const lengthOf = (router: Router, links: readonly number[]) => links.reduce((s, l) => s + router.link(l).lengthM, 0);

/** Moves everything after an event later. Stops get shorter, and only when nothing is left of them do later trips move. False when the day would not fit. */
function delay(agent: Agent, trip: number, from: number, minutes: number): boolean {
  const moved = agent.trips.map((t) => [...t.times]);
  for (let i = from; i < moved[trip]!.length; i++) moved[trip]![i]! += minutes;
  for (let k = trip + 1; k < moved.length; k++) {
    const short = moved[k - 1]!.at(-1)! + 10 - moved[k]![0]!;
    if (short > 0) moved[k] = moved[k]!.map((t) => t + short);
  }
  if (moved.at(-1)!.at(-1)! > 1439) return false;
  agent.trips.forEach((t, k) => { t.times = moved[k]!.map((x) => Math.round(x * 10) / 10); });
  return true;
}

export const LEAST_CLUSTER = 15;

/** A stretch of road where traffic nearly stops for half an hour. */
function bottleneck(agents: Agent[], router: Router, code: string, window: readonly [number, number], drop: number, taken: Set<number>): Anomaly {
  const best = { seq: 0, from: 0, hits: [] as { agent: Agent; trip: number; step: number }[] };
  for (const link of router.links) {
    if (link.type === "RAIL" || link.type === "BIKE_CORRIDOR" || taken.has(link.seq)) continue;
    for (const seq of [link.seq, -link.seq]) for (let from = window[0]; from <= window[1]; from += 10) {
      const hits = agents.flatMap((agent) => (ON_WHEELS.includes(agent.mode) || agent.mode === "TRANSIT" ? agent.trips.flatMap((t, trip) => {
        const i = t.links.indexOf(seq);
        return i >= 0 && t.times[i + 1]! >= from && t.times[i + 1]! < from + 30 ? [{ agent, trip, step: i + 1 }] : [];
      }) : []));
      if (hits.length > best.hits.length) Object.assign(best, { seq, from, hits });
    }
  }
  const slowed = best.hits.filter(({ agent, trip, step }) => {
    const { times } = agent.trips[trip]!;
    return delay(agent, trip, step + 1, (times[step + 1]! - times[step]!) * (1 / (1 - drop) - 1));
  });
  if (slowed.length < LEAST_CLUSTER) throw new Error(`Only ${slowed.length} agents share the busiest link`);
  const link = router.link(best.seq);
  taken.add(link.seq);
  const at = link.line[Math.floor(link.line.length / 2)]!;
  const dropPct = Math.round(drop * 100);
  return {
    agentCode: code, type: "COLLECTIVE_BOTTLENECK", severity: slowed.length >= 25 ? "CRITICAL" : "HIGH", observedValue: `${slowed.length} agents, ${dropPct}% slower on ${link.name}`,
    minute: best.from + 10, at: [at[0], at[1]], details: { kind: "bottleneck", link: link.code, agents: slowed.length, dropPct, fromMinute: best.from, toMinute: best.from + 30 },
  };
}

/** A drive that takes far more than the shortest way, with every link open. */
function detour(agents: Agent[], { router, profile }: Generator, random: () => number, used: Set<string>): Anomaly {
  const nodes = router.network.nodes;
  for (;;) {
    const agent = agents[Math.floor(random() * agents.length)]!;
    if (!ON_WHEELS.includes(agent.mode) || used.has(agent.id)) continue;
    const trip = Math.floor(random() * agent.trips.length);
    const { links, times, purpose } = agent.trips[trip]!;
    const shortest = lengthOf(router, links);
    if (!links.length || shortest < 1800 || shortest > 6000) continue;
    const [a, b] = [router.startOf(links[0]!), router.endOf(links.at(-1)!)];
    const ways = nodes.flatMap(({ key }) => {
      const [out, back] = [router.route("MOTOR", a, key), router.route("MOTOR", key, b)];
      if (!out || !back) return [];
      const way = [...out.links, ...back.links];
      const ratio = lengthOf(router, way) / shortest;
      return ratio >= 2.6 && ratio <= 3.9 && new Set(way.map(Math.abs)).size === way.length ? [{ way, ratio }] : [];
    });
    if (!ways.length) continue;
    const { way, ratio } = ways[Math.floor(random() * ways.length)]!;
    const longer = travel(router, profile, agent.mode, purpose, way, agent.stops[trip]!, agent.stops[trip + 1]!, times[0]!);
    const extra = longer.times.at(-1)! - times.at(-1)!;
    if (!delay(agent, trip, times.length - 1, extra)) continue;
    agent.trips[trip] = longer;
    used.add(agent.id);
    const minute = (longer.times[0]! + longer.times.at(-1)!) / 2;
    const { at } = new Playback(router.links).at(agent, minute);
    return {
      agentCode: agent.id, type: "ROUTE_DETOUR_ANOMALY", severity: ratio > 3.2 ? "HIGH" : "MEDIUM", observedValue: `${ratio.toFixed(1)} times the shortest path`,
      minute, at: [at[0], at[1]], details: { kind: "detour", ratio: Number(ratio.toFixed(2)), travelledKm: Number((ratio * shortest / 1000).toFixed(1)), shortestKm: Number((shortest / 1000).toFixed(1)), mode: agent.mode, trip },
    };
  }
}

/** A phone that claims to be kilometres away for two minutes. The true path stays as it was, only what was reported changes. */
function spoof(agents: Agent[], router: Router, random: () => number, used: Set<string>): Anomaly {
  const play = new Playback(router.links);
  for (;;) {
    const agent = agents[Math.floor(random() * agents.length)]!;
    const trip = agent.trips[Math.floor(random() * agent.trips.length)]!;
    if (used.has(agent.id) || !trip.links.length || trip.times.at(-1)! - trip.times[0]! < 10) continue;
    used.add(agent.id);
    const minute = Math.round((trip.times[0]! + 4) * 10) / 10;
    const from = play.at(agent, minute).at;
    const [bearing, distance] = [random() * 2 * Math.PI, 2200 + random() * 3000];
    const far = shift(from, Math.sin(bearing) * distance, Math.cos(bearing) * distance);
    const report = (m: number, p: LngLat): [number, number, number] => [m, Number(p[0].toFixed(5)), Number(p[1].toFixed(5))];
    agent.gps = [report(minute, from), report(minute + 0.5, far), report(minute + 2.5, shift(far, 40, 25)), report(minute + 3, play.at(agent, minute + 3).at)];
    const jump = haversine([agent.gps[0]![1], agent.gps[0]![2]], [agent.gps[1]![1], agent.gps[1]![2]]);
    const speed = Math.round(kmh(jump, 0.5));
    return {
      agentCode: agent.id, type: "GPS_SPOOFING_JUMP", severity: speed > 400 ? "CRITICAL" : "HIGH", observedValue: `${speed} km/h over ${(jump / 1000).toFixed(1)} km`,
      minute, at: [agent.gps[1]![1], agent.gps[1]![2]], details: { kind: "jump", speedKmh: speed, jumpKm: Number((jump / 1000).toFixed(2)), mode: agent.mode },
    };
  }
}

/** Two of each kind, hidden in the population they are described by. Call before the batteries are simulated: detours cost energy too. */
export function injectAnomalies(agents: Agent[], generator: Generator, seed: string): Anomaly[] {
  const random = seeded(`${seed}:anomalies`);
  const { router } = generator;
  const city = router.network.city;
  const taken = new Set<number>();
  const used = new Set<string>();
  const found = [
    bottleneck(agents, router, `${city}-C01`, [430, 510], 0.72, taken),
    bottleneck(agents, router, `${city}-C02`, [980, 1090], 0.66, taken),
    detour(agents, generator, random, used), detour(agents, generator, random, used),
    spoof(agents, router, random, used), spoof(agents, router, random, used),
  ];
  return found.sort((a, b) => a.minute - b.minute);
}
