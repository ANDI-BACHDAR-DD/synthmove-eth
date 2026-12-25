import { scan, type Scan } from "@/lib/anomaly/detect";
import { auditPopulation, type Audit } from "@/lib/fidelity/audit";
import { createGenerator } from "@/lib/mobility/population";
import type { Settings } from "@/lib/mobility/settings";
import type { Agent } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import type { City } from "@/lib/network/types";

export type Task = { city: City; agents: readonly Agent[] } & ({ kind: "scan" } | { kind: "audit"; settings: Settings; isReference: boolean });
export type Result = Scan | Audit;

self.onmessage = ({ data }: MessageEvent<Task>) => {
  const result: Result = data.kind === "scan" ? scan(data.agents, createGenerator(NETWORKS[data.city]).router) : auditPopulation(data.city, data.agents, data.settings, data.isReference);
  self.postMessage(result);
};
