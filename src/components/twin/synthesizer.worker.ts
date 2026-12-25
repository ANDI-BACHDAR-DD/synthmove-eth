import { createGenerator, synthesize } from "@/lib/mobility/population";
import { toParams, type Settings } from "@/lib/mobility/settings";
import { summarize, type Summary } from "@/lib/mobility/summary";
import type { Agent } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import type { City } from "@/lib/network/types";

export type Order = { city: City; settings: Settings };
export type Made = { agents: Agent[]; summary: Summary; milliseconds: number };

self.onmessage = ({ data: { city, settings } }: MessageEvent<Order>) => {
  const start = performance.now();
  const generator = createGenerator(NETWORKS[city]);
  const agents = synthesize(NETWORKS[city], toParams(city, settings), generator);
  const made: Made = { agents, summary: summarize(agents, generator), milliseconds: performance.now() - start };
  self.postMessage(made);
};
