import type { LngLat } from "@/lib/geo";

export type Selection = { kind: "link" | "zone" | "anomaly" | "agent"; key: string } | null;
/** An anomaly on the map. The track is what the phone reported on that trip, drawn while it is selected. */
export type Beacon = { id: string; at: LngLat; label: string; track: readonly LngLat[] };
export type Layers = { people: boolean; flows: boolean; links: boolean; zones: boolean; chargers: boolean; anomalies: boolean; buildings: boolean };
export type ColorBy = "mode" | "battery";
/** Where the map is seen from: the whole network, the centre with its buildings, down in the streets, or behind one person. */
export type Camera = "overview" | "city" | "street" | "follow";

/** What an experiment draws on the ground. */
export type Overlay = {
  /** Codes of links that are closed. */
  cut: readonly string[];
  /** Points along links that carry more people than before, 0 to 1. */
  spill: readonly { at: LngLat; weight: number }[];
  /** Proposed chargers, in the order they were chosen, and how far each reaches. */
  sites: readonly { link: string; name: string; at: LngLat }[];
  reachM: number;
};
export const NO_OVERLAY: Overlay = { cut: [], spill: [], sites: [], reachM: 0 };
