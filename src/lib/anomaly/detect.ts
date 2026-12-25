import type { LngLat } from "../geo";
import { ACCESS_OF, type Router } from "../mobility/graph";
import { Playback } from "../mobility/position";
import type { Agent, Anomaly, AnomalyDetails, AnomalyType, Mode, Severity } from "../mobility/types";
import { isolationScores } from "./forest";
import { observe, stepsOf, type Ping, type Step } from "./observe";

/** The three rules of the brief. */
export const TOO_FAST_KMH = 140;
export const CLUSTER = 15;
export const SLOW_DROP = 0.6;
export const DETOUR = 2.5;
/** Minutes within which slow passages belong to one bottleneck. */
const WINDOW = 30;
/** Metres below which a trip is too short to be called a detour: noise alone would do it. */
const LEAST_WAY_M = 800;

export type Finding = {
  id: string;
  type: AnomalyType;
  severity: Severity;
  /** Agent for a trip, link code for a bottleneck. */
  subject: string;
  minute: number;
  at: LngLat;
  observed: string;
  details: AnomalyDetails;
  /** How odd the trip is among all trips, 0 to 1, and its place in that order. Null for a bottleneck, which is not one trip. */
  oddness: { score: number; rank: number } | null;
  /** For the telemetry card. Along a trip, km/h. For a bottleneck, everyone who passes the link through the day, in percent of the free speed of their vehicle: a tram is not slow for being slower than a car. */
  speeds: { minute: number; value: number }[];
  /** The positions behind it. */
  pings: Ping[];
};
export type Scan = { trips: number; pings: number; findings: Finding[] };

type Seen = { agent: Agent; trip: number; mode: Mode; pings: Ping[]; steps: Step[]; topKmh: number; meanKmh: number; ratio: number | null; travelledM: number; shortestM: number; slowest: number };

const severityOf = (value: number, high: number, critical: number): Severity => (value >= critical ? "CRITICAL" : value >= high ? "HIGH" : "MEDIUM");

/** Slow passages. Waiting for a train or a tram is part of its first link and of every change, so those links are left out. */
function passages(agents: readonly Agent[], router: Router) {
  const all: { link: number; agent: Agent; minute: number; kmh: number; drop: number }[] = [];
  for (const agent of agents) {
    if (agent.mode === "WALK" || agent.mode === "BIKE") continue;
    const access = ACCESS_OF[agent.mode];
    for (const { links, times } of agent.trips) links.forEach((seq, i) => {
      const link = router.link(seq);
      if (access === "TRANSIT" && (i === 0 || (router.link(links[i - 1]!).type === "RAIL") !== (link.type === "RAIL"))) return;
      const minutes = times[i + 2]! - times[i + 1]!;
      if (minutes <= 0) return;
      const kmh = (link.lengthM / 1000 / minutes) * 60;
      all.push({ link: seq, agent, minute: times[i + 1]!, kmh, drop: 1 - kmh / router.kmh(link, access) });
    });
  }
  return all;
}

function bottlenecks(agents: readonly Agent[], router: Router): Finding[] {
  const all = passages(agents, router);
  const slow = new Map<number, typeof all>();
  for (const p of all) if (p.drop > SLOW_DROP) slow.set(p.link, [...(slow.get(p.link) ?? []), p]);
  return [...slow].flatMap(([seq, found]): Finding[] => {
    let left = found.sort((a, b) => a.minute - b.minute);
    const out: Finding[] = [];
    // The densest half hour first, then whatever remains apart from it.
    for (;;) {
      const best = left.reduce<typeof found>((most, first) => { const inside = left.filter((p) => p.minute >= first.minute && p.minute < first.minute + WINDOW); return inside.length > most.length ? inside : most; }, []);
      const people = new Set(best.map((p) => p.agent.id)).size;
      if (people < CLUSTER) return out;
      const link = router.link(seq);
      const [from, to] = [best[0]!.minute, best.at(-1)!.minute];
      const dropPct = Math.round((100 * best.reduce((s, p) => s + p.drop, 0)) / best.length);
      const minute = (from + to) / 2;
      out.push({
        id: `bottleneck:${link.code}:${Math.round(from)}`, type: "COLLECTIVE_BOTTLENECK", severity: severityOf(people, CLUSTER, 25), subject: link.code, minute, at: link.line[Math.floor(link.line.length / 2)]!,
        observed: `${people} people, ${dropPct}% below free speed on ${link.name}`, details: { kind: "bottleneck", link: link.code, agents: people, dropPct, fromMinute: Math.floor(from), toMinute: Math.ceil(to) },
        oddness: null, speeds: all.filter((p) => p.link === seq).sort((a, b) => a.minute - b.minute).map((p) => ({ minute: p.minute, value: 100 * (1 - p.drop) })), pings: [],
      });
      left = left.filter((p) => p.minute < from - WINDOW || p.minute > to + WINDOW);
    }
  });
}

/** Looks at every trip through the reports of its phone. Knows the network, but not what was hidden in the data. */
export function scan(agents: readonly Agent[], router: Router): Scan {
  const play = new Playback(router.links);
  const seen = agents.flatMap((agent) => agent.trips.map((t, trip): Seen => {
    const pings = observe(agent, trip, play);
    const steps = stepsOf(pings);
    const travelledM = steps.reduce((s, x) => s + x.metres, 0);
    const mode = t.links.length ? agent.mode : "WALK";
    const [from, to] = [agent.stops[trip]![2], agent.stops[trip + 1]![2]].map((z) => router.network.zones[z]!.node);
    const shortestM = router.route(ACCESS_OF[mode], from!, to!)?.lengthM ?? 0;
    return {
      agent, trip, mode, pings, steps, travelledM, shortestM, ratio: shortestM >= LEAST_WAY_M ? travelledM / shortestM : null, topKmh: Math.max(0, ...steps.map((s) => s.kmh)),
      meanKmh: (travelledM / 1000 / Math.max(0.5, t.times.at(-1)! - t.times[0]!)) * 60, slowest: steps.length ? steps.filter((s) => s.kmh < 4).length / steps.length : 0,
    };
  }));

  // Speeds are compared with others who travel the same way: a train is not odd for being faster than a pedestrian.
  const typical = new Map<Mode, { top: number; mean: number }>();
  for (const mode of new Set(seen.map((s) => s.mode))) {
    const same = seen.filter((s) => s.mode === mode);
    const middle = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]! || 1;
    typical.set(mode, { top: middle(same.map((s) => s.topKmh)), mean: middle(same.map((s) => s.meanKmh)) });
  }
  const scores = isolationScores(seen.map((s) => { const usual = typical.get(s.mode)!; return [Math.log(s.topKmh / usual.top + 0.05), Math.log(s.meanKmh / usual.mean + 0.05), Math.log(s.ratio ?? 1), s.slowest]; }));
  const order = scores.map((_, i) => i).sort((a, b) => scores[b]! - scores[a]!);
  const rank = new Map(order.map((i, r) => [i, r + 1]));

  const single = seen.flatMap((s, i): Finding[] => {
    const common = { subject: s.agent.id, oddness: { score: scores[i]!, rank: rank.get(i)! }, speeds: s.steps.map(({ minute, kmh }) => ({ minute, value: kmh })), pings: s.pings };
    const jump = s.steps.reduce((a, b) => (b.kmh > a.kmh ? b : a), { minute: 0, metres: 0, kmh: 0 });
    if (jump.kmh > TOO_FAST_KMH) {
      const speed = Math.round(jump.kmh);
      const after = s.pings.find(([m]) => m > jump.minute)!;
      return [{ ...common, id: `jump:${s.agent.id}:${s.trip}`, type: "GPS_SPOOFING_JUMP", severity: severityOf(speed, TOO_FAST_KMH, 400), minute: jump.minute, at: [after[1], after[2]], observed: `${speed} km/h over ${(jump.metres / 1000).toFixed(1)} km`,
        details: { kind: "jump", speedKmh: speed, jumpKm: Number((jump.metres / 1000).toFixed(2)), mode: s.mode } }];
    }
    if (s.ratio !== null && s.ratio > DETOUR) {
      const middle = s.pings[Math.floor(s.pings.length / 2)]!;
      return [{ ...common, id: `detour:${s.agent.id}:${s.trip}`, type: "ROUTE_DETOUR_ANOMALY", severity: severityOf(s.ratio, 3.2, 4.5), minute: middle[0], at: [middle[1], middle[2]], observed: `${s.ratio.toFixed(1)} times the shortest path`,
        details: { kind: "detour", ratio: Number(s.ratio.toFixed(2)), travelledKm: Number((s.travelledM / 1000).toFixed(1)), shortestKm: Number((s.shortestM / 1000).toFixed(1)), mode: s.mode, trip: s.trip } }];
    }
    return [];
  });
  return { trips: seen.length, pings: seen.reduce((n, s) => n + s.pings.length, 0), findings: [...single, ...bottlenecks(agents, router)].sort((a, b) => a.minute - b.minute) };
}

export type Truth = Pick<Anomaly, "type" | "agentCode" | "details">;
/** Whether a finding is one of the anomalies that were hidden on purpose. */
export const isTruth = (f: Finding, t: Truth) =>
  f.type === t.type && (t.details.kind === "bottleneck" && f.details.kind === "bottleneck" ? f.details.link === t.details.link && f.details.fromMinute < t.details.toMinute + WINDOW && f.details.toMinute > t.details.fromMinute - WINDOW : f.subject === t.agentCode);

/** How well the scan did, when it is known what was hidden. */
export function score(findings: readonly Finding[], truths: readonly Truth[]) {
  const found = truths.filter((t) => findings.some((f) => isTruth(f, t))).length;
  return { hidden: truths.length, found, missed: truths.length - found, falseAlarms: findings.filter((f) => !truths.some((t) => isTruth(f, t))).length };
}
