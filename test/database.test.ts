import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { asServer, asUser, type Actor } from "@/lib/db/client";
import { cities, networkLinks, simulationRuns, trajectoryAnomalies } from "@/lib/db/schema";
import { cityId, ensureSamples, sampleRunId } from "@/lib/demo/seed";
import { buildSample, DATASET_VERSION } from "@/lib/demo/sample";
import { auditPopulation, metricsOf } from "@/lib/fidelity/audit";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";
import { synthesize } from "@/lib/mobility/population";
import { defaultSettings, toParams } from "@/lib/mobility/settings";
import { rateLimit } from "@/lib/rate-limit";
import { agentsOf, createRun, listRuns, MOST_RUNS, removeRun } from "@/lib/runs";
import { loadTwin } from "@/lib/twin";
import { admin, CHECK, DENIED, failsWith, signUp } from "./support/fixtures";

let demo: string;
let anna: string;
let budi: string;
const visit = (session: string): Actor => ({ id: demo, session });
const small = buildSample("ZRH").agents.slice(0, 100);

/** Saves a run the way a signed-in person would. */
const save = (actor: Actor, change: Partial<typeof simulationRuns.$inferInsert> = {}) => {
  const owner = typeof actor === "string" ? actor : actor.id;
  const session = typeof actor === "string" ? null : (actor.session ?? null);
  const id = randomUUID();
  return asUser(actor, async (tx) => {
    const v = { ownerId: owner, agentCount: 100, trajectories: small, sessionKey: session, ...change };
    await tx.execute(sql`insert into synthmove.simulation_runs (id, owner_id, city_id, name, agent_count, rho_param, gamma_param, ev_share_pct, visitor_share_pct, seed, summary, trajectories_sample, session_key)
      values (${id}, ${v.ownerId}, ${cityId("ZRH")}, 'Mine', ${v.agentCount}, 0.6, 0.2, 40, 15, 'x', '{}'::jsonb, ${JSON.stringify(change.trajectoriesSample ?? small)}::jsonb, ${v.sessionKey})`);
    return id;
  });
};
const seen = (actor: Actor) => asUser(actor, async (tx) => (await tx.select({ id: simulationRuns.id }).from(simulationRuns)).map((r) => r.id));

beforeAll(async () => {
  [demo, anna, budi] = [await signUp({ demo: true }), await signUp({ name: "Anna" }), await signUp({ name: "Budi" })];
  await ensureSamples();
});

describe("the seeder", () => {
  it("fills both cities completely", async () => {
    for (const city of CITIES) {
      const twin = (await loadTwin(anna, city))!;
      expect(twin.links).toHaveLength(NETWORKS[city].links.length);
      expect(twin.zones).toHaveLength(NETWORKS[city].zones.length);
      expect(twin.anomalies).toHaveLength(6);
      expect(twin.run.metrics).toMatchObject({ publishedTests: city === "ZRH" ? 5 : 0, copies: 0 });
      expect(twin.run.agentCount).toBe(1500);
      expect(twin.zones.some((z) => z.chargersKw > 0)).toBe(true);
    }
  });

  it("stores the geometry PostGIS measures the same length for", async () => {
    const rows = await admin`select city_id, seq, length_m, extensions.st_srid(geom) srid from synthmove.network_links`;
    for (const city of CITIES) for (const link of NETWORKS[city].links) {
      const row = rows.find((r) => r.city_id === cityId(city) && r.seq === link.seq)!;
      expect(row.srid).toBe(4326);
      expect(Math.abs(row.length_m / link.lengthM - 1)).toBeLessThan(0.006);
    }
  });

  it("builds once, also when visitors arrive together, and again after an update, without touching their runs", async () => {
    expect(await Promise.all([1, 2, 3].map(() => ensureSamples()))).toEqual([false, false, false]);
    const own = await save(anna);
    await admin`update synthmove.cities set dataset_version = 99 where code = 'JOG'`;
    expect(await ensureSamples()).toBe(true);
    const [after] = await admin`select (select count(*)::int from synthmove.simulation_runs where is_sample) samples, (select count(*)::int from synthmove.simulation_runs where id = ${own}) own,
      (select min(dataset_version) from synthmove.cities) version, (select count(*)::int from synthmove.trajectory_anomalies) anomalies`;
    expect(after).toEqual({ samples: 2, own: 1, version: DATASET_VERSION, anomalies: 12 });
  });

  it("clears what demo visitors left a day ago, and nothing of members", async () => {
    const [old, fresh, member] = [await save(visit("old")), await save(visit("fresh")), await save(budi)];
    await admin`update synthmove.simulation_runs set created_at = now() - interval '2 days' where id in (${old}, ${member})`;
    await ensureSamples();
    const left = (await admin`select id from synthmove.simulation_runs where id in (${old}, ${fresh}, ${member})`).map((r) => r.id);
    expect(left.sort()).toEqual([fresh, member].sort());
  });
});

describe("row-level security", () => {
  it("shows the samples to everyone, and a run only to its owner", async () => {
    const mine = await save(anna);
    expect(await seen(anna)).toEqual(expect.arrayContaining([mine, sampleRunId("ZRH"), sampleRunId("JOG")]));
    expect(await seen(budi)).not.toContain(mine);
    expect(await seen(budi)).toContain(sampleRunId("ZRH"));
  });

  it("keeps visitors of the demo account apart", async () => {
    const mine = await save(visit("one"));
    expect(await seen(visit("one"))).toContain(mine);
    expect(await seen(visit("two"))).not.toContain(mine);
  });

  it("refuses runs in somebody else's name, or without this visitor's mark", async () => {
    expect(await failsWith(save(anna, { ownerId: budi }))).toBe(DENIED);
    expect(await failsWith(save(visit("one"), { sessionKey: "two" }))).toBe(DENIED);
    expect(await failsWith(save(anna, { ownerId: null }))).toBeDefined();
  });

  it("lets nobody change the samples or the digital twin", async () => {
    await asUser(anna, (tx) => tx.delete(simulationRuns).where(eq(simulationRuns.id, sampleRunId("ZRH"))));
    await asUser(anna, (tx) => tx.update(simulationRuns).set({ name: "Taken" }).where(eq(simulationRuns.id, sampleRunId("ZRH"))));
    const [sample] = await admin`select name from synthmove.simulation_runs where id = ${sampleRunId("ZRH")}`;
    expect(sample!.name).toBe("Zurich reference population");
    expect(await failsWith(asUser(anna, (tx) => tx.update(networkLinks).set({ isSevered: true })))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.delete(cities)))).toBe(DENIED);
    expect(await failsWith(asUser(anna, (tx) => tx.update(simulationRuns).set({ isSample: true })))).toBe(DENIED);
  });

  it("ties anomalies to the run they belong to", async () => {
    const mine = await save(anna);
    const add = (actor: Actor, run: string) => asUser(actor, (tx) => tx.execute(sql`insert into synthmove.trajectory_anomalies (run_id, agent_code, anomaly_type, severity, observed_value, detected_at_time, details, geom)
      values (${run}, 'A', 'GPS_SPOOFING_JUMP', 'HIGH', '300 km/h', '08:00', '{}'::jsonb, extensions.st_setsrid(extensions.st_makepoint(8.5, 47.4), 4326))`));
    await add(anna, mine);
    expect(await failsWith(add(budi, mine))).toBe(DENIED);
    expect(await failsWith(add(anna, sampleRunId("ZRH")))).toBe(DENIED);
    const of = (actor: Actor) => asUser(actor, (tx) => tx.select().from(trajectoryAnomalies).where(eq(trajectoryAnomalies.runId, mine)));
    expect([(await of(anna)).length, (await of(budi)).length]).toEqual([1, 0]);
  });

  it("gives nothing to someone who is not signed in, nor to Supabase's browser roles", async () => {
    const nobody = await asServer(async (tx) => {
      await tx.execute(sql`set local role synthmove_member`);
      return [await tx.select().from(cities), await tx.select({ id: simulationRuns.id }).from(simulationRuns)].map((r) => r.length);
    });
    expect(nobody).toEqual([0, 0]);
    for (const role of ["anon", "authenticated"]) {
      expect(await failsWith(admin.begin(async (tx) => { await tx.unsafe(`set local role ${role}`); await tx`select * from synthmove.cities`; }))).toBe(DENIED);
    }
  });
});

describe("saved populations", () => {
  const settings = { ...defaultSettings("JOG"), agents: 200, seed: "mine" };

  it("hold exactly the people the browser made from the same settings", async () => {
    const id = await createRun(anna, "JOG", "Fewer people", settings);
    expect(await agentsOf(anna, id)).toEqual(JSON.parse(JSON.stringify(synthesize(NETWORKS.JOG, toParams("JOG", settings)))));
    const twin = (await loadTwin(anna, "JOG", id))!;
    expect(twin.run).toMatchObject({ id, name: "Fewer people", agentCount: 200, isSample: false, seed: "mine" });
    expect(twin.anomalies).toEqual([]);
    expect(twin.run.metrics).toEqual(metricsOf(auditPopulation("JOG", (await agentsOf(anna, id))!, settings, false)));
  });

  it("are seen, opened and deleted by their owner alone", async () => {
    const id = await createRun(visit("owner"), "JOG", "Of a visitor", settings);
    expect((await listRuns(visit("owner"), "JOG")).map((r) => r.id)).toEqual([id]);
    expect(await listRuns(visit("owner"), "ZRH")).toEqual([]);
    for (const other of [visit("two"), budi]) {
      expect(await agentsOf(other, id)).toBeNull();
      expect(await removeRun(other, id)).toBe(false);
      // Someone else's address leads to the sample, not to an error and not to the run.
      expect((await loadTwin(other, "JOG", id))!.run.isSample).toBe(true);
    }
    expect(await removeRun(visit("owner"), id)).toBe(true);
    expect(await removeRun(anna, sampleRunId("JOG"))).toBe(false);
  });

  it("are limited in number", async () => {
    const actor = visit("collector");
    for (let i = 0; i < MOST_RUNS; i++) await createRun(actor, "ZRH", `Run ${i}`, { ...defaultSettings("ZRH"), agents: 100 });
    await expect(createRun(actor, "JOG", "One more", settings)).rejects.toMatchObject({ status: 409 });
  });
});

describe("the database itself", () => {
  it("refuses a run whose count is not that of its agents", async () => {
    expect(await failsWith(save(anna, { agentCount: 101 }))).toBe(CHECK);
  });

  it("protects the login of the demo account, and only that one", async () => {
    expect(await failsWith(admin`update auth.users set encrypted_password = 'x' where id = ${demo}`)).toBe("P0001");
    expect(await failsWith(admin`update auth.users set email = 'x@example.com' where id = ${demo}`)).toBe("P0001");
    expect(await failsWith(admin`update auth.users set encrypted_password = 'x' where id = ${anna}`)).toBeUndefined();
  });

  it("counts requests", async () => {
    const who = randomUUID();
    await rateLimit("test", who, 2, 3600);
    await rateLimit("test", who, 2, 3600);
    await expect(rateLimit("test", who, 2, 3600)).rejects.toMatchObject({ status: 429 });
  });
});
