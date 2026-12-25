import { linkEnergy } from "./energy";
import type { Router } from "./graph";
import type { Agent } from "./types";

/** State of charge through the day: [minute, percent], in order of time. In between it changes evenly. */
export type BatteryTrack = readonly (readonly [minute: number, soc: number])[];

/** Follows a battery over every link and through every charging session. Null for anyone without an electric car. */
export function batteryTrack(agent: Agent, router: Router): BatteryTrack | null {
  if (!agent.ev) return null;
  const { kwh, socStart } = agent.ev;
  const track: [number, number][] = [[0, socStart]];
  let soc = socStart;
  const mark = (minute: number) => track.push([minute, soc]);
  agent.trips.forEach((trip, i) => {
    mark(trip.times[1]!);
    trip.links.forEach((seq, k) => {
      soc = Math.max(0, Math.min(100, soc - (100 * linkEnergy(router, seq)) / kwh));
      mark(trip.times[k + 2]!);
    });
    for (const charge of agent.charges ?? []) {
      if (charge.stop !== i + 1) continue;
      mark(charge.at);
      soc = Math.min(100, soc + (100 * charge.kwh) / kwh);
      mark(charge.at + charge.minutes);
    }
  });
  mark(1440);
  return track;
}

export function socAt(track: BatteryTrack, minute: number): number {
  let i = 0;
  while (i < track.length - 2 && track[i + 1]![0] <= minute) i++;
  const [a, b] = [track[i]!, track[i + 1]!];
  return b[0] <= a[0] ? b[1] : a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (minute - a[0]) / (b[0] - a[0])));
}
