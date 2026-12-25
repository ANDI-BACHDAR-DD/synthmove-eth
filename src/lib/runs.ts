import { randomUUID } from "node:crypto";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { asUser, idOf, sessionOf, type Actor } from "./db/client";
import { cities, simulationRuns } from "./db/schema";
import { cityId } from "./demo/seed";
import { AppError } from "./errors";
import { auditPopulation, metricsOf } from "./fidelity/audit";
import { createGenerator, synthesize } from "./mobility/population";
import { toParams, type Settings } from "./mobility/settings";
import { summarize } from "./mobility/summary";
import type { Agent } from "./mobility/types";
import { NETWORKS } from "./network";
import type { City } from "./network/types";

export const MOST_RUNS = 12;

/** Saves a population. The browser sends the settings, never the people: the server makes them again, so a saved run is always what its settings give. */
export async function createRun(actor: Actor, city: City, name: string, settings: Settings): Promise<string> {
  const network = NETWORKS[city];
  const generator = createGenerator(network);
  const agents = synthesize(network, toParams(city, settings), generator);
  const metrics = metricsOf(auditPopulation(city, agents, settings, false));
  const id = randomUUID();
  await asUser(actor, async (tx) => {
    const [own] = await tx.select({ n: count() }).from(simulationRuns).where(eq(simulationRuns.isSample, false));
    if (own!.n >= MOST_RUNS) throw new AppError(409, "TOO_MANY_RUNS", `You can keep ${MOST_RUNS} populations. Delete one first.`);
    // Named columns: a member may not write is_sample, not even its default.
    await tx.execute(sql`insert into synthmove.simulation_runs (id, owner_id, city_id, name, agent_count, rho_param, gamma_param, ev_share_pct, visitor_share_pct, seed, summary, fidelity_metrics, trajectories_sample, session_key)
      values (${id}, ${idOf(actor)}, ${cityId(city)}, ${name}, ${settings.agents}, ${settings.rho}, ${settings.gamma}, ${settings.evSharePct}, ${settings.visitorSharePct}, ${settings.seed},
        ${JSON.stringify(summarize(agents, generator))}::jsonb, ${JSON.stringify(metrics)}::jsonb, ${JSON.stringify(agents)}::jsonb, ${sessionOf(actor)})`);
  });
  return id;
}

/** Returns whether there was something to delete. Row-level security keeps the samples and other people's runs out of reach. */
export const removeRun = (actor: Actor, id: string) =>
  asUser(actor, async (tx) => (await tx.delete(simulationRuns).where(eq(simulationRuns.id, id)).returning({ id: simulationRuns.id })).length > 0);

export const listRuns = (actor: Actor, city: City) =>
  asUser(actor, (tx) => tx.select({ id: simulationRuns.id, name: simulationRuns.name, agentCount: simulationRuns.agentCount }).from(simulationRuns)
    .innerJoin(cities, eq(cities.id, simulationRuns.cityId)).where(and(eq(cities.code, city), eq(simulationRuns.isSample, false))).orderBy(desc(simulationRuns.createdAt)));
export type SavedRun = Awaited<ReturnType<typeof listRuns>>[number];

export const agentsOf = (actor: Actor, id: string): Promise<Agent[] | null> =>
  asUser(actor, async (tx) => (await tx.select({ agents: simulationRuns.trajectoriesSample }).from(simulationRuns).where(eq(simulationRuns.id, id)))[0]?.agents ?? null);
