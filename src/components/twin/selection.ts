export type Selection = { kind: "link" | "zone" | "anomaly"; key: string } | null;
export type Layers = { links: boolean; zones: boolean; chargers: boolean; anomalies: boolean };
