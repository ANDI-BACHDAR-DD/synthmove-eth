import { chainage, lerp, pointAlong, type LngLat } from "../geo";
import type { NetworkLink } from "../network/types";
import type { Agent } from "./types";

type Shape = { line: LngLat[]; along: number[] };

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
}
