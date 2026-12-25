import type { Generator } from "./population";
import type { Router } from "./graph";
import { seeded } from "./random";
import type { Agent } from "./types";

/** Kilowatt-hours per kilometre on the flat, and per metre of climb for a car of 1.9 t: m g h at 90% efficiency going up, 60% of it back going down. */
export const KWH_PER_KM = 0.165;
export const KWH_PER_METRE_UP = (1900 * 9.81) / 3.6e6 / 0.9;
export const KWH_PER_METRE_DOWN = ((1900 * 9.81) / 3.6e6) * 0.6;
/** When someone plugs in: below this charge, at a stop longer than this, where there is a charger. At home everyone has a level of their own. */
export const LOW_SOC = 35;
export const LEAST_DWELL = 30;
const PLUG_MINUTES = 3;
const FULL_ENOUGH = 80;
const PUBLIC_KW = 50;
const HOME_KW = 7.4;

export function linkEnergy(router: Router, seq: number): number {
  const { nodes } = router.network;
  const rise = nodes[router.indexOf(router.endOf(seq))]!.elevationM - nodes[router.indexOf(router.startOf(seq))]!.elevationM;
  return (router.link(seq).lengthM / 1000) * KWH_PER_KM + (rise > 0 ? rise * KWH_PER_METRE_UP : rise * KWH_PER_METRE_DOWN);
}

/** Days lived before the day that is kept. A different number for every car: with the same one, all who share a route would charge on the same night. */
const BATTERY_DAYS = [40, 100] as const;
/** Who gets home emptier than this without a charger on their way charges somewhere outside of their usual day. */
const RESERVE = 12;

type Day = { arrivals: number[]; charges: NonNullable<Agent["charges"]>; end: number };

/** Power of the charger a driver finds at a stop, in kW. Zero without one. */
export type Plugs = (agent: Agent, stop: number) => number;
export const stationsOf = (zones: Generator["zones"]): Plugs => (agent, stop) => Math.min(PUBLIC_KW, zones[agent.stops[stop]![2]]!.chargersKw);

/** One day of a battery: what is left on every arrival, and where the driver plugs in. */
export function drive(agent: Agent, ev: NonNullable<Agent["ev"]>, start: number, used: readonly number[], plugs: Plugs): Day {
  const day: Day = { arrivals: [], charges: [], end: start };
  let soc = start;
  agent.trips.forEach((trip, i) => {
    soc = Math.max(0, Math.min(100, soc - (100 * used[i]!) / ev.kwh));
    day.arrivals.push(Math.round(soc * 10) / 10);
    const last = i === agent.trips.length - 1;
    const arrival = trip.times.at(-1)!;
    const dwell = (last ? 1440 : agent.trips[i + 1]!.times[0]!) - arrival;
    const atHome = last && ev.homeCharger && soc < ev.plugBelow;
    const kw = atHome ? HOME_KW : !last && soc < LOW_SOC && dwell > LEAST_DWELL ? plugs(agent, i + 1) : 0;
    if (!kw) return;
    const minutes = Math.min(dwell - PLUG_MINUTES, (((FULL_ENOUGH - soc) / 100) * ev.kwh * 60) / kw);
    if (minutes < 5) return;
    const energy = (kw * minutes) / 60;
    day.charges.push({ stop: i + 1, at: Math.round(arrival + PLUG_MINUTES), minutes: Math.round(minutes), kwh: Math.round(energy * 10) / 10, ...(atHome && { home: true as const }) });
    soc = Math.min(100, soc + (100 * energy) / ev.kwh);
  });
  day.end = soc;
  return day;
}

export const energyOfTrips = (agent: Agent, router: Router) => agent.trips.map((t) => t.links.reduce((sum, seq) => sum + linkEnergy(router, seq), 0));

/** What the next day starts with. Who is nearly empty and found no charger has charged somewhere outside of the usual day. */
export const overnight = (soc: number) => (soc < RESERVE ? FULL_ENOUGH : soc);

/** Lives the same day a number of times, different for every car, and returns the charge it then starts with. */
export function settle(agent: Agent, used: readonly number[], plugs: Plugs, start = agent.ev!.socStart): number {
  const days = BATTERY_DAYS[0] + (BATTERY_DAYS[1] - BATTERY_DAYS[0]) * seeded(`${agent.id}:${start}`)();
  let soc = start;
  for (let d = 0; d < days; d++) soc = overnight(drive(agent, agent.ev!, soc, used, plugs).end);
  return soc;
}

/**
 * Finds the charge every car starts the day with, by living the same day over and over. A battery holds several days of driving, so
 * nobody charges every night, and on any one day a city charges about as much as it drives. Changes the agents in place.
 */
export function settleBatteries(agents: Agent[], { router, zones }: Generator): void {
  const plugs = stationsOf(zones);
  for (const agent of agents) if (agent.ev) agent.ev.socStart = Math.round(settle(agent, energyOfTrips(agent, router), plugs));
}

/** Drives every battery through its day and decides at each stop whether to charge. Changes the agents in place. */
export function applyEnergy(agents: Agent[], { router, zones }: Generator): void {
  const plugs = stationsOf(zones);
  for (const agent of agents) {
    if (!agent.ev) continue;
    const { arrivals, charges } = drive(agent, agent.ev, agent.ev.socStart, energyOfTrips(agent, router), plugs);
    agent.trips.forEach((trip, i) => { trip.soc = arrivals[i]!; });
    if (charges.length) agent.charges = charges;
    else delete agent.charges;
  }
}
