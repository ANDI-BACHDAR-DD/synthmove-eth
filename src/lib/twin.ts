import { and, eq, or, sql } from "drizzle-orm";
import { asUser, type Actor } from "./db/client";
import { activityZones, cities, networkLinks, simulationRuns, trajectoryAnomalies } from "./db/schema";
import type { LngLat } from "./geo";
import type { City } from "./network/types";

const json = (column: string) => sql<{ coordinates: unknown }>`extensions.st_asgeojson(${sql.raw(column)}, 5)::json`;

/** Everything the command view shows of a city but the people, read as the signed-in person: with one of their runs, or else the sample. Null before the first demo login has filled the database. */
export async function loadTwin(actor: Actor, code: City, runId?: string) {
  return asUser(actor, async (tx) => {
    const [city] = await tx.select().from(cities).where(eq(cities.code, code));
    if (!city) return null;
    // Without the trajectories: they are ten times the size of everything else here.
    const runs = await tx.select({
      id: simulationRuns.id, name: simulationRuns.name, agentCount: simulationRuns.agentCount, rho: simulationRuns.rhoParam, gamma: simulationRuns.gammaParam, evSharePct: simulationRuns.evSharePct,
      visitorSharePct: simulationRuns.visitorSharePct, seed: simulationRuns.seed, isSample: simulationRuns.isSample, summary: simulationRuns.summary, metrics: simulationRuns.fidelityMetrics,
    }).from(simulationRuns).where(and(eq(simulationRuns.cityId, city.id), runId ? or(eq(simulationRuns.id, runId), eq(simulationRuns.isSample, true)) : eq(simulationRuns.isSample, true)));
    const run = runs.find((r) => r.id === runId) ?? runs.find((r) => r.isSample);
    if (!run) return null;
    const links = await tx.select({
      code: networkLinks.code, name: networkLinks.name, type: networkLinks.linkType, access: networkLinks.access, capacityPerHour: networkLinks.capacityPerHour, baseSpeedKmh: networkLinks.baseSpeedKmh,
      lengthM: networkLinks.lengthM, isSevered: networkLinks.isSevered, geometry: json("geom"),
    }).from(networkLinks).where(eq(networkLinks.cityId, city.id)).orderBy(networkLinks.seq);
    const zones = await tx.select({
      code: activityZones.code, name: activityZones.name, type: activityZones.zoneType, weight: activityZones.populationWeight, chargersKw: activityZones.existingChargersKw, geometry: json("geom"),
    }).from(activityZones).where(eq(activityZones.cityId, city.id)).orderBy(activityZones.seq);
    const anomalies = await tx.select({
      id: trajectoryAnomalies.id, agentCode: trajectoryAnomalies.agentCode, type: trajectoryAnomalies.anomalyType, severity: trajectoryAnomalies.severity, observed: trajectoryAnomalies.observedValue,
      time: trajectoryAnomalies.detectedAtTime, details: trajectoryAnomalies.details, geometry: json("geom"),
    }).from(trajectoryAnomalies).where(eq(trajectoryAnomalies.runId, run.id)).orderBy(trajectoryAnomalies.detectedAtTime);
    return {
      code, name: city.name, version: city.datasetVersion, center: [city.centerLng, city.centerLat] as LngLat, zoom: city.zoomLevel, run,
      links: links.map(({ geometry, ...l }) => ({ ...l, line: geometry.coordinates as LngLat[] })),
      zones: zones.map(({ geometry, ...z }) => ({ ...z, at: geometry.coordinates as LngLat })),
      anomalies: anomalies.map(({ geometry, ...a }) => ({ ...a, at: geometry.coordinates as LngLat })),
    };
  });
}

export type Twin = NonNullable<Awaited<ReturnType<typeof loadTwin>>>;
export type TwinLink = Twin["links"][number];
export type TwinZone = Twin["zones"][number];
export type TwinAnomaly = Twin["anomalies"][number];
