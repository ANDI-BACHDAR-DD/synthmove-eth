import type { Mode } from "@/lib/mobility/types";
import type { LinkType, ZoneType } from "@/lib/network/types";

export const MODE_STYLE: Record<Mode, { name: string; color: string }> = {
  TRANSIT: { name: "Rail and transit", color: "#00f0ff" },
  EV: { name: "Electric car", color: "#10b981" },
  CAR: { name: "Car, combustion", color: "#8492ab" },
  MOTORBIKE: { name: "Motorbike", color: "#b794f6" },
  BIKE: { name: "Bike and e-bike", color: "#a3e635" },
  WALK: { name: "On foot", color: "#f1f5f9" },
};

export const LINK_STYLE: Record<LinkType, { name: string; color: string; width: number }> = {
  RAIL: { name: "Rail", color: "#00f0ff", width: 2.4 },
  BRIDGE: { name: "Bridges", color: "#ffffff", width: 4 },
  ARTERIAL_ROAD: { name: "Main roads", color: "#7787a5", width: 2 },
  BIKE_CORRIDOR: { name: "Bike corridors", color: "#10b981", width: 2.2 },
};

export const ZONE_NAMES: Record<ZoneType, string> = { RESIDENTIAL: "Residential", WORK_EDU: "Work and study", TRANSIT_HUB: "Transit hub", COMMERCIAL: "Shops", LEISURE: "Leisure" };
