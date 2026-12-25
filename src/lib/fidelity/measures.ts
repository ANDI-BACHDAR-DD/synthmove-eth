import { haversine, type LngLat } from "../geo";
import type { Router } from "../mobility/graph";
import { radiusOfGyration } from "../mobility/summary";
import type { Agent, Stop, Trip } from "../mobility/types";

const point = (s: Stop): LngLat => [s[0], s[1]];
export type Leg = { agent: Agent; trip: Trip; from: Stop; to: Stop };
export const legsOf = (agents: readonly Agent[]): Leg[] => agents.flatMap((agent) => agent.trips.map((trip, i) => ({ agent, trip, from: agent.stops[i]!, to: agent.stops[i + 1]! })));

/** Kilometres between two stops as the crow flies: the jump length of the mobility literature. */
export const jumpKm = ({ from, to }: Leg) => haversine(point(from), point(to)) / 1000;

/** Kilometres travelled, door to door: what a travel survey asks for. */
export function travelledKm({ trip: { links }, from, to }: Leg, router: Router): number {
  if (!links.length) return haversine(point(from), point(to)) / 1000;
  const node = (key: string) => router.network.nodes[router.indexOf(key)]!.at;
  const doors = haversine(point(from), node(router.startOf(links[0]!))) + haversine(node(router.endOf(links.at(-1)!)), point(to));
  return (doors + links.reduce((s, l) => s + router.link(l).lengthM, 0)) / 1000;
}

export const gyrations = (agents: readonly Agent[]) => agents.map((a) => radiusOfGyration(a.stops));

/** Trips from every zone to every other, row by row. */
export function originDestination(agents: readonly Agent[], zones: number): number[] {
  const matrix = new Array<number>(zones * zones).fill(0);
  for (const { from, to } of legsOf(agents)) matrix[from[2] * zones + to[2]]!++;
  return matrix;
}
