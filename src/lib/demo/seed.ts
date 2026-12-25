import { createHash } from "node:crypto";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { CITY_NAMES } from "../city";
import { asServer, type Tx } from "../db/client";
import { lineString, point } from "../db/geo";
import { cities, simulationRuns } from "../db/schema";
import { auditPopulation, metricsOf } from "../fidelity/audit";
import { defaultSettings } from "../mobility/settings";
import { clock } from "../mobility/types";
import { NETWORKS } from "../network";
import { CITIES, type City } from "../network/types";
import { buildSample, DATASET_VERSION } from "./sample";

export const DEMO_EMAIL = "demo@synthmove.eth";
const DAY = 86_400_000;

const VIEW: Record<City, { timeZone: string; center: [number, number]; zoom: number }> = {
  ZRH: { timeZone: "Europe/Zurich", center: [8.527, 47.384], zoom: 12.6 },
  JOG: { timeZone: "Asia/Jakarta", center: [110.385, -7.775], zoom: 12.4 },
};

/** The same id after every rebuild, so a link to a sample keeps working. Shaped like a version 4 UUID. */
export function stableId(name: string): string {
  const h = createHash("sha256").update(name).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
export const cityId = (city: City) => stableId(`synthmove-city:${city}`);
export const sampleRunId = (city: City) => stableId(`synthmove-sample:${city}`);

/**
 * Puts both cities and their sample populations into the database when they are missing or older than this build, and clears
 * what demo visitors left behind a day ago. The lock makes visitors who arrive together share one build. Returns whether it built.
 */
export async function ensureSamples(now = new Date()): Promise<boolean> {
  return asServer(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('synthmove-samples'))`);
    await tx.delete(simulationRuns).where(and(isNotNull(simulationRuns.sessionKey), lt(simulationRuns.createdAt, new Date(now.getTime() - DAY))));
    const present = await tx.select({ version: cities.datasetVersion }).from(cities);
    if (present.length === CITIES.length && present.every((c) => c.version === DATASET_VERSION)) return false;
    for (const city of CITIES) await buildCity(tx, city);
    return true;
  });
}

async function buildCity(tx: Tx, city: City) {
  const id = cityId(city);
  const network = NETWORKS[city];
  const { timeZone, center, zoom } = VIEW[city];
  const values = { name: CITY_NAMES[city], timeZone, centerLng: center[0], centerLat: center[1], zoomLevel: zoom, datasetVersion: DATASET_VERSION };
  // Updated in place: deleting a city would take the visitors' own runs in it along.
  await tx.insert(cities).values({ id, code: city, ...values }).onConflictDoUpdate({ target: cities.id, set: values });
  await tx.execute(sql`delete from synthmove.network_links where city_id = ${id}`);
  await tx.execute(sql`delete from synthmove.activity_zones where city_id = ${id}`);
  await tx.delete(simulationRuns).where(eq(simulationRuns.id, sampleRunId(city)));

  const join = (rows: ReturnType<typeof sql>[]) => sql.join(rows, sql`, `);
  await tx.execute(sql`insert into synthmove.network_links (city_id, seq, code, name, link_type, access, from_node, to_node, capacity_per_hour, base_speed_kmh, geom) values ${join(network.links.map((l) =>
    sql`(${id}, ${l.seq}, ${l.code}, ${l.name}, ${l.type}, string_to_array(${l.access.join(",")}, ','), ${l.from}, ${l.to}, ${l.capacityPerHour}, ${l.baseSpeedKmh}, ${lineString(l.line)})`))}`);
  const nodes = new Map(network.nodes.map((n) => [n.key, n.at]));
  await tx.execute(sql`insert into synthmove.activity_zones (city_id, seq, code, name, zone_type, node, population_weight, existing_chargers_kw, geom) values ${join(network.zones.map((z, seq) =>
    sql`(${id}, ${seq}, ${z.key}, ${z.name}, ${z.type}, ${z.node}, ${z.weight}, ${z.chargersKw}, ${point(nodes.get(z.node)!)})`))}`);

  const { params, agents, anomalies, summary } = buildSample(city);
  const run = sampleRunId(city);
  await tx.insert(simulationRuns).values({
    id: run, cityId: id, name: `${CITY_NAMES[city]} reference population`, agentCount: agents.length, rhoParam: params.rho, gammaParam: params.gamma, evSharePct: Math.round(params.evShare * 100),
    visitorSharePct: Math.round(params.visitorShare * 100), seed: params.seed, summary, fidelityMetrics: metricsOf(auditPopulation(city, agents, defaultSettings(city), true)), trajectoriesSample: agents, isSample: true,
  });
  await tx.execute(sql`insert into synthmove.trajectory_anomalies (run_id, agent_code, anomaly_type, severity, observed_value, detected_at_time, details, geom) values ${join(anomalies.map((a) =>
    sql`(${run}, ${a.agentCode}, ${a.type}, ${a.severity}, ${a.observedValue}, ${clock(a.minute)}, ${JSON.stringify(a.details)}::jsonb, ${point(a.at)})`))}`);
}
