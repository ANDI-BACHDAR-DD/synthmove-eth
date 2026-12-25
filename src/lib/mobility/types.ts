import type { City } from "../network/types";

export const MODES = ["TRANSIT", "EV", "CAR", "MOTORBIKE", "BIKE", "WALK"] as const;
export type Mode = (typeof MODES)[number];
export const COHORTS = ["COMMUTER", "STUDENT", "VISITOR"] as const;
export type Cohort = (typeof COHORTS)[number];
export const PURPOSES = ["WORK", "STUDY", "LEISURE", "HOME"] as const;
export type Purpose = (typeof PURPOSES)[number];

/** Where someone stays: position and index of the zone in the city's list. */
export type Stop = [lng: number, lat: number, zone: number];

export type Trip = {
  purpose: Purpose;
  /** Sequence numbers of the links travelled, negative when against the link's direction. Empty for a walk around the corner. */
  links: number[];
  /** Minutes since midnight: leaving, reaching the network, the end of every link, arriving. Always links.length + 3 values. */
  times: number[];
  /** Battery on arrival, in percent. Electric cars only. */
  soc?: number;
};

/** One charging session at a stop: minutes since midnight, minutes, kilowatt-hours, and whether it was at home. */
export type Charge = { stop: number; at: number; minutes: number; kwh: number; home?: true };

/** One synthetic person's day. Trip i leads from stop i to stop i + 1. */
export type Agent = {
  id: string;
  cohort: Cohort;
  mode: Mode;
  stops: Stop[];
  trips: Trip[];
  ev?: { kwh: number; socStart: number; homeCharger: boolean; /** With a charger at home: the charge below which the car is plugged in overnight. */ plugBelow: number };
  charges?: Charge[];
  /** What the phone reported instead of the true position: [minute, lng, lat]. Only for injected spoofing. */
  gps?: [number, number, number][];
};

export type PopulationParams = {
  city: City;
  seed: string;
  agents: number;
  /** Exploration and preferential return: P(new) = rho * S^(-gamma). */
  rho: number;
  gamma: number;
  /** Share of car drivers whose car is electric, 0 to 1. */
  evShare: number;
  /** Share of visitors in the population, 0 to 1. The rest commute or study. */
  visitorShare: number;
};

export const ANOMALY_TYPES = ["GPS_SPOOFING_JUMP", "COLLECTIVE_BOTTLENECK", "ROUTE_DETOUR_ANOMALY"] as const;
export type AnomalyType = (typeof ANOMALY_TYPES)[number];
export const SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM"] as const;
export type Severity = (typeof SEVERITIES)[number];

export type AnomalyDetails =
  | { kind: "jump"; speedKmh: number; jumpKm: number; mode: Mode }
  | { kind: "bottleneck"; link: string; agents: number; dropPct: number; fromMinute: number; toMinute: number }
  | { kind: "detour"; ratio: number; travelledKm: number; shortestKm: number; mode: Mode; trip: number };

export type Anomaly = { agentCode: string; type: AnomalyType; severity: Severity; observedValue: string; minute: number; at: [number, number]; details: AnomalyDetails };

export const clock = (minute: number) => {
  const m = Math.max(0, Math.min(1439, Math.floor(minute)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
