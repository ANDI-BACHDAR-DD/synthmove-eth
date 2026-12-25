import type { Agent } from "./types";

/** Trips from one zone to another, by their positions in the city's list. */
export type Flow = { from: number; to: number; trips: number };

/** The origin-destination matrix of every hour, by the time of leaving, largest flows first. Trips within a zone are left out: they have no line. */
export function hourlyFlows(agents: readonly Agent[]): Flow[][] {
  const hours = Array.from({ length: 24 }, () => new Map<string, Flow>());
  for (const { trips, stops } of agents) trips.forEach((trip, i) => {
    const [from, to] = [stops[i]![2], stops[i + 1]![2]];
    if (from === to) return;
    const matrix = hours[Math.min(23, Math.floor(trip.times[0]! / 60))]!;
    const key = `${from}>${to}`;
    const flow = matrix.get(key);
    if (flow) flow.trips++;
    else matrix.set(key, { from, to, trips: 1 });
  });
  return hours.map((m) => [...m.values()].sort((a, b) => b.trips - a.trips || a.from - b.from || a.to - b.to));
}
