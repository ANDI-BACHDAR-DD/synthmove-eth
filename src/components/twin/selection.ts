export type Selection = { kind: "link" | "zone" | "anomaly" | "agent"; key: string } | null;
export type Layers = { people: boolean; flows: boolean; links: boolean; zones: boolean; chargers: boolean; anomalies: boolean };
export type ColorBy = "mode" | "battery";
