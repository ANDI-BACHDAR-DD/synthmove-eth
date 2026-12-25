import { chainage, lerp, pointAlong, type LngLat } from "../geo";
import type { NetworkLink } from "../network/types";
import type { Agent, Mode } from "./types";

type Shape = { line: LngLat[]; along: number[] };

/** A trip as one line with a time at every corner, for drawing it as a moving trail. */
export type TripPath = { agent: number; trip: number; mode: Mode; /** lng, lat, lng, lat, ... */ path: Float64Array; times: Float32Array };

/** Where everyone is at a minute of the day. Lines are measured once and shared by all agents. */
export class Playback {
  readonly #shapes: { forward: Shape; back: Shape }[];
  constructor(links: readonly Pick<NetworkLink, "line">[]) {
    const shape = (line: LngLat[]): Shape => ({ line, along: chainage(line) });
    this.#shapes = links.map((l) => ({ forward: shape(l.line), back: shape([...l.line].reverse()) }));
  }

  #shape(seq: number): Shape {
    const s = this.#shapes[Math.abs(seq) - 1]!;
    return seq > 0 ? s.forward : s.back;
  }

  at(agent: Agent, minute: number): { at: LngLat; moving: boolean; trip: number } {
    const { trips, stops } = agent;
    const next = trips.findIndex((t) => minute < t.times.at(-1)!);
    const trip = trips[next];
    const place = (i: number): LngLat => [stops[i]![0], stops[i]![1]];
    if (!trip) return { at: place(stops.length - 1), moving: false, trip: -1 };
    const { times, links } = trip;
    if (minute < times[0]!) return { at: place(next), moving: false, trip: -1 };
    let i = 0;
    while (minute >= times[i + 1]!) i++;
    const f = (minute - times[i]!) / (times[i + 1]! - times[i]!);
    const first = links.length ? this.#shape(links[0]!).line[0]! : place(next);
    if (i === 0) return { at: lerp(place(next), first, f), moving: true, trip: next };
    if (i <= links.length) {
      const s = this.#shape(links[i - 1]!);
      return { at: pointAlong(s.line, s.along, f * s.along.at(-1)!), moving: true, trip: next };
    }
    const end = links.length ? this.#shape(links.at(-1)!).line.at(-1)! : first;
    return { at: lerp(end, place(next + 1), f), moving: true, trip: next };
  }
  /** Every trip of a population. Between two times of a trip the corners are timed by distance, which is how `at` moves people too. */
  paths(agents: readonly Agent[]): TripPath[] {
    return agents.flatMap((agent, index) => agent.trips.map((trip, t): TripPath => {
      const [from, to] = [agent.stops[t]!, agent.stops[t + 1]!];
      const path = [from[0], from[1]];
      const times = [trip.times[0]!];
      trip.links.forEach((seq, i) => {
        const { line, along } = this.#shape(seq);
        const [start, end] = [trip.times[i + 1]!, trip.times[i + 2]!];
        // A link begins where the one before it ended.
        for (let k = i ? 1 : 0; k < line.length; k++) {
          path.push(line[k]![0], line[k]![1]);
          times.push(start + (along[k]! / along.at(-1)!) * (end - start));
        }
      });
      path.push(to[0], to[1]);
      times.push(trip.times.at(-1)!);
      return { agent: index, trip: t, mode: trip.links.length ? agent.mode : "WALK", path: Float64Array.from(path), times: Float32Array.from(times) };
    }));
  }
}
