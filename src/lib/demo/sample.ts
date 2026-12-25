import { applyEnergy, settleBatteries } from "../mobility/energy";
import { injectAnomalies } from "../mobility/anomalies";
import { createGenerator, generatePopulation } from "../mobility/population";
import { PROFILES } from "../mobility/profiles";
import { summarize, type Summary } from "../mobility/summary";
import type { Agent, Anomaly, PopulationParams } from "../mobility/types";
import { NETWORKS } from "../network";
import type { City } from "../network/types";

/** Raise it whenever the network, the engine or the profiles change what the samples hold. The seeder then replaces them. */
export const DATASET_VERSION = 3;

export type Sample = { params: PopulationParams; agents: Agent[]; anomalies: Anomaly[]; summary: Summary };

/** The built-in population of a city, with six anomalies hidden in it. Takes about a second and always gives the same result. */
export function buildSample(city: City): Sample {
  const params: PopulationParams = { city, ...PROFILES[city].defaults };
  const generator = createGenerator(NETWORKS[city]);
  const agents = generatePopulation(NETWORKS[city], params, generator);
  const anomalies = injectAnomalies(agents, generator, params.seed);
  settleBatteries(agents, generator);
  applyEnergy(agents, generator);
  return { params, agents, anomalies, summary: summarize(agents, generator) };
}
