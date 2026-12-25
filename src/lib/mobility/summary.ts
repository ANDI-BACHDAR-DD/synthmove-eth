import { haversine, type LngLat } from "../geo";
import { linkEnergy } from "./energy";
import type { Generator } from "./population";
import { MODES, type Agent, type Mode } from "./types";

export const BIN_MINUTES = 15;

/** Root mean square distance of someone's stops from their centre, in kilometres. Every visit counts once. */
export function radiusOfGyration(stops: readonly (readonly [number, number, ...unknown[]])[]): number {
  if (!stops.length) return 0;
  const centre: LngLat = [stops.reduce((s, p) => s + p[0], 0) / stops.length, stops.reduce((s, p) => s + p[1], 0) / stops.length];
  return Math.sqrt(stops.reduce((s, p) => s + haversine([p[0], p[1]], centre) ** 2, 0) / stops.length) / 1000;
}

export type Summary = {
  trips: number;
  /** Shares of all trips by mode, 0 to 1. */
  split: Record<Mode, number>;
  km: Record<Mode, number>;
  /** People on their way in every quarter of an hour, by mode. */
  moving: Record<Mode, number[]>;
  meanCommuteMinutes: number;
  meanGyrationKm: number;
  co2Kg: number;
  evs: number;
  evKwh: number;
  chargedKwh: number;
  lowBattery: number;
};

const perMode = <T>(value: () => T) => Object.fromEntries(MODES.map((m) => [m, value()])) as Record<Mode, T>;

export function summarize(agents: readonly Agent[], { router, profile }: Generator): Summary {
  const [count, km] = [perMode(() => 0), perMode(() => 0)];
  const moving = perMode(() => new Array<number>(1440 / BIN_MINUTES).fill(0));
  let [trips, commutes, commuteMinutes, evKwh, chargedKwh, lowBattery] = [0, 0, 0, 0, 0, 0];
  for (const agent of agents) {
    for (const t of agent.trips) {
      const mode = t.links.length ? agent.mode : "WALK";
      const [start, end] = [t.times[0]!, t.times.at(-1)!];
      trips++;
      count[mode]++;
      km[mode] += t.links.reduce((s, l) => s + router.link(l).lengthM, 0) / 1000;
      if (agent.mode === "EV") evKwh += t.links.reduce((s, l) => s + linkEnergy(router, l), 0);
      if (t.purpose === "WORK" || t.purpose === "STUDY") { commutes++; commuteMinutes += end - start; }
      // Someone counts in a quarter of an hour when they are on their way in the middle of it.
      for (let bin = Math.max(0, Math.ceil(start / BIN_MINUTES - 0.5)); (bin + 0.5) * BIN_MINUTES < end && bin < 96; bin++) moving[mode][bin]!++;
    }
    if (agent.trips.some((t) => t.soc !== undefined && t.soc < 20)) lowBattery++;
    chargedKwh += agent.charges?.reduce((s, c) => s + c.kwh, 0) ?? 0;
  }
  const co2Kg = MODES.reduce((s, m) => s + (m === "EV" ? evKwh * profile.gridKgPerKwh : (km[m] * profile.gramsPerKm[m]) / 1000), 0);
  const one = (n: number) => Math.round(n * 10) / 10;
  return {
    trips, moving, co2Kg: one(co2Kg), evs: agents.filter((a) => a.ev).length, evKwh: one(evKwh), chargedKwh: one(chargedKwh), lowBattery,
    split: Object.fromEntries(MODES.map((m) => [m, Number((count[m] / trips).toFixed(4))])) as Record<Mode, number>,
    km: Object.fromEntries(MODES.map((m) => [m, one(km[m])])) as Record<Mode, number>,
    meanCommuteMinutes: one(commuteMinutes / Math.max(1, commutes)),
    meanGyrationKm: Number((agents.reduce((s, a) => s + radiusOfGyration(a.stops), 0) / agents.length).toFixed(2)),
  };
}
