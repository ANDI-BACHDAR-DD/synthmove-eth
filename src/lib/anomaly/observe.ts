import { haversine, shift, type LngLat } from "../geo";
import { Playback } from "../mobility/position";
import { normal, seeded } from "../mobility/random";
import type { Agent } from "../mobility/types";

/** A phone reports every 30 seconds, about 12 m off to the east and to the north. */
export const PING_MINUTES = 0.5;
export const NOISE_M = 12;

/** What a phone reported: minute of the day and position. */
export type Ping = readonly [minute: number, lng: number, lat: number];

/** The reports of one trip. A phone that lies replaces its true positions by the false ones for as long as it lies. */
export function observe(agent: Agent, trip: number, play: Playback): Ping[] {
  const { times } = agent.trips[trip]!;
  const [start, end] = [times[0]!, times.at(-1)!];
  const random = seeded(`${agent.id}:${trip}:${start}`);
  const lie = agent.gps?.filter(([m]) => m >= start && m <= end + 5) ?? [];
  const [from, until] = lie.length ? [lie[0]![0], lie.at(-1)![0]] : [Infinity, -Infinity];
  const pings: Ping[] = [];
  for (let m = start; ; m = Math.min(end, m + PING_MINUTES)) {
    if (m < from || m > until) {
      const p = shift(play.at(agent, Math.min(m, end - 1e-6)).at, normal(random) * NOISE_M, normal(random) * NOISE_M);
      pings.push([m, p[0], p[1]]);
    }
    if (m >= end) break;
  }
  return [...pings, ...lie].sort((a, b) => a[0] - b[0]);
}

export type Step = { minute: number; metres: number; kmh: number };

/** Speeds between consecutive reports. Reports less than ten seconds apart say more about noise than about speed, so they are joined. */
export function stepsOf(pings: readonly Ping[]): Step[] {
  const steps: Step[] = [];
  let last = pings[0];
  for (const ping of pings.slice(1)) {
    const minutes = ping[0] - last![0];
    if (minutes < 1 / 6) continue;
    const metres = haversine([last![1], last![2]] as LngLat, [ping[1], ping[2]] as LngLat);
    steps.push({ minute: (ping[0] + last![0]) / 2, metres, kmh: (metres / 1000 / minutes) * 60 });
    last = ping;
  }
  return steps;
}
