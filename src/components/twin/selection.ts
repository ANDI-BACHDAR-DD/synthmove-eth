import type { LngLat } from "@/lib/geo";

export type Selection = { kind: "link" | "zone" | "anomaly" | "agent"; key: string } | null;
/** An anomaly on the map. The track is what the phone reported on that trip, drawn while it is selected. */
export type Beacon = { id: string; at: LngLat; label: string; track: readonly LngLat[] };
export type Layers = { people: boolean; flows: boolean; links: boolean; zones: boolean; chargers: boolean; anomalies: boolean };
export type ColorBy = "mode" | "battery";
