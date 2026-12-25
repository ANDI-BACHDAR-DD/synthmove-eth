import { boolean, doublePrecision, integer, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Agent, AnomalyDetails, AnomalyType, Severity } from "../mobility/types";
import type { Summary } from "../mobility/summary";
import type { Access, City, LinkType, ZoneType } from "../network/types";

// Mirrors supabase/migrations, which is the source of truth. Geometry never travels through Drizzle: it is written and read
// with the PostGIS functions in src/lib/db/geo.ts.
export const synthmove = pgSchema("synthmove");
const at = (name: string) => timestamp(name, { withTimezone: true });

export const profiles = synthmove.table("profiles", {
  id: uuid("id").primaryKey(), email: text("email").notNull(), fullName: text("full_name").notNull(), createdAt: at("created_at").notNull().defaultNow(),
});

export const cities = synthmove.table("cities", {
  id: uuid("id").primaryKey().defaultRandom(), code: text("code").$type<City>().notNull(), name: text("name").notNull(), timeZone: text("time_zone").notNull(),
  centerLat: doublePrecision("center_lat").notNull(), centerLng: doublePrecision("center_lng").notNull(), zoomLevel: doublePrecision("zoom_level").notNull(), datasetVersion: integer("dataset_version").notNull(),
});

export const networkLinks = synthmove.table("network_links", {
  id: uuid("id").primaryKey().defaultRandom(), cityId: uuid("city_id").notNull(), seq: integer("seq").notNull(), code: text("code").notNull(), name: text("name").notNull(),
  linkType: text("link_type").$type<LinkType>().notNull(), access: text("access").array().$type<Access[]>().notNull(), fromNode: text("from_node").notNull(), toNode: text("to_node").notNull(),
  capacityPerHour: integer("capacity_per_hour").notNull(), baseSpeedKmh: doublePrecision("base_speed_kmh").notNull(), isSevered: boolean("is_severed").notNull().default(false), lengthM: doublePrecision("length_m").notNull(),
});

export const activityZones = synthmove.table("activity_zones", {
  id: uuid("id").primaryKey().defaultRandom(), cityId: uuid("city_id").notNull(), seq: integer("seq").notNull(), code: text("code").notNull(), name: text("name").notNull(),
  zoneType: text("zone_type").$type<ZoneType>().notNull(), node: text("node").notNull(), populationWeight: doublePrecision("population_weight").notNull(), existingChargersKw: integer("existing_chargers_kw").notNull(),
});

export const simulationRuns = synthmove.table("simulation_runs", {
  id: uuid("id").primaryKey().defaultRandom(), ownerId: uuid("owner_id"), cityId: uuid("city_id").notNull(), name: text("name").notNull(), agentCount: integer("agent_count").notNull(),
  rhoParam: doublePrecision("rho_param").notNull(), gammaParam: doublePrecision("gamma_param").notNull(), evSharePct: integer("ev_share_pct").notNull(), visitorSharePct: integer("visitor_share_pct").notNull(),
  seed: text("seed").notNull(), summary: jsonb("summary").$type<Summary>().notNull(), fidelityMetrics: jsonb("fidelity_metrics").$type<Record<string, number>>(),
  trajectoriesSample: jsonb("trajectories_sample").$type<Agent[]>().notNull(), isSample: boolean("is_sample").notNull().default(false), sessionKey: text("session_key"), createdAt: at("created_at").notNull().defaultNow(),
});

export const trajectoryAnomalies = synthmove.table("trajectory_anomalies", {
  id: uuid("id").primaryKey().defaultRandom(), runId: uuid("run_id").notNull(), agentCode: text("agent_code").notNull(), anomalyType: text("anomaly_type").$type<AnomalyType>().notNull(),
  severity: text("severity").$type<Severity>().notNull(), observedValue: text("observed_value").notNull(), detectedAtTime: text("detected_at_time").notNull(), details: jsonb("details").$type<AnomalyDetails>().notNull(),
});
