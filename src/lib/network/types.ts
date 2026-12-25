import type { LngLat } from "../geo";

export const CITIES = ["ZRH", "JOG"] as const;
export type City = (typeof CITIES)[number];

export const LINK_TYPES = ["RAIL", "BRIDGE", "ARTERIAL_ROAD", "BIKE_CORRIDOR"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const ZONE_TYPES = ["RESIDENTIAL", "WORK_EDU", "TRANSIT_HUB", "COMMERCIAL", "LEISURE"] as const;
export type ZoneType = (typeof ZONE_TYPES)[number];

/** What may use a link: motor vehicles, public transport, bicycles, people on foot. */
export const ACCESS = ["MOTOR", "TRANSIT", "BIKE", "WALK"] as const;
export type Access = (typeof ACCESS)[number];

export type NetworkNode = { key: string; name: string; at: LngLat; elevationM: number };

export type NetworkLink = {
  /** Position in the city's list, from 1. Trajectories name links by it, negative when travelled from `to` to `from`. */
  seq: number;
  code: string;
  name: string;
  type: LinkType;
  access: Access[];
  capacityPerHour: number;
  baseSpeedKmh: number;
  from: string;
  to: string;
  lengthM: number;
  line: LngLat[];
};

export type Zone = {
  key: string;
  name: string;
  type: ZoneType;
  node: string;
  weight: number;
  /** Assumed public charging power, in kW. */
  chargersKw: number;
};

export type CityNetwork = { city: City; nodes: NetworkNode[]; links: NetworkLink[]; zones: Zone[] };
