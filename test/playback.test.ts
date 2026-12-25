import { describe, expect, it } from "vitest";
import { buildSample } from "@/lib/demo/sample";
import { haversine } from "@/lib/geo";
import { batteryTrack, socAt } from "@/lib/mobility/battery";
import { hourlyFlows } from "@/lib/mobility/flows";
import { Router } from "@/lib/mobility/graph";
import { createGenerator, synthesize } from "@/lib/mobility/population";
import { Playback } from "@/lib/mobility/position";
import { PROFILES } from "@/lib/mobility/profiles";
import { defaultSettings, settingsSchema, toParams } from "@/lib/mobility/settings";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";
import { safeNext } from "@/lib/safe-next";

describe.each(CITIES)("playing the day of %s", (city) => {
  const { agents } = buildSample(city);
  const play = new Playback(NETWORKS[city].links);
  const paths = play.paths(agents);
  const router = new Router(NETWORKS[city], PROFILES[city]);

  it("has one path for every trip, with times that never run backwards", () => {
    expect(paths).toHaveLength(agents.reduce((n, a) => n + a.trips.length, 0));
    for (const p of paths) {
      expect(p.path).toHaveLength(2 * p.times.length);
      for (let i = 1; i < p.times.length; i++) expect(p.times[i]!).toBeGreaterThanOrEqual(p.times[i - 1]!);
    }
  });

  it("draws the trail through the place where the person is", () => {
    for (const p of paths.filter((_, i) => i % 37 === 0)) {
      const i = Math.floor(p.times.length / 2);
      const { at } = play.at(agents[p.agent]!, p.times[i]!);
      expect(haversine(at, [p.path[2 * i]!, p.path[2 * i + 1]!])).toBeLessThan(4);
    }
  });

  it("follows every battery to the charge its trips arrived with", () => {
    let seen = 0;
    for (const agent of agents) {
      const track = batteryTrack(agent, router);
      expect(track === null).toBe(!agent.ev);
      if (!track) continue;
      seen++;
      for (let i = 1; i < track.length; i++) expect(track[i]![0]).toBeGreaterThanOrEqual(track[i - 1]![0]);
      expect(socAt(track, 0)).toBe(agent.ev!.socStart);
      // Kilowatt-hours of a session are stored with one decimal, a few tenths of a percent of a small battery.
      for (const t of agent.trips) expect(Math.abs(socAt(track, t.times.at(-1)!) - t.soc!)).toBeLessThan(0.5);
      for (let m = 0; m <= 1440; m += 60) { expect(socAt(track, m)).toBeGreaterThanOrEqual(0); expect(socAt(track, m)).toBeLessThanOrEqual(100); }
    }
    expect(seen).toBeGreaterThan(50);
  });

  it("counts every trip between two zones once in the hourly flows", () => {
    const flows = hourlyFlows(agents);
    expect(flows).toHaveLength(24);
    const counted = flows.flat().reduce((n, f) => n + f.trips, 0);
    expect(counted).toBe(agents.flatMap((a) => a.trips.filter((_, i) => a.stops[i]![2] !== a.stops[i + 1]![2])).length);
    const morning = flows[7]!;
    expect(morning[0]!.trips).toBeGreaterThanOrEqual(morning.at(-1)!.trips);
    const top = morning[0]!;
    expect(agents.reduce((n, a) => n + a.trips.filter((t, i) => a.stops[i]![2] === top.from && a.stops[i + 1]![2] === top.to && t.times[0]! >= 420 && t.times[0]! < 480).length, 0)).toBe(top.trips);
  });
});

describe("the settings of the generator", () => {
  const good = defaultSettings("ZRH");

  it("accept the defaults and the ends of every range", () => {
    for (const city of CITIES) expect(settingsSchema.parse(defaultSettings(city))).toEqual(defaultSettings(city));
    expect(settingsSchema.safeParse({ ...good, agents: 2500, rho: 0.9, gamma: 0.1, evSharePct: 80, visitorSharePct: 0 }).success).toBe(true);
  });

  it("refuse everything outside", () => {
    for (const bad of [{ agents: 99 }, { agents: 2501 }, { agents: 150.5 }, { rho: 0.05 }, { gamma: 0.95 }, { evSharePct: 5 }, { visitorSharePct: 61 }, { seed: "" }, { seed: "a b" }, { rho: Number.NaN }]) {
      expect(settingsSchema.safeParse({ ...good, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("change the population in the direction they say", () => {
    const make = (change: Partial<typeof good>) => synthesize(NETWORKS.ZRH, toParams("ZRH", { ...good, agents: 1000, ...change }), createGenerator(NETWORKS.ZRH));
    const share = (agents: ReturnType<typeof make>, test: (a: (typeof agents)[number]) => boolean) => agents.filter(test).length / agents.length;
    expect(share(make({ visitorSharePct: 60 }), (a) => a.cohort === "VISITOR")).toBeCloseTo(0.6, 1);
    const drivers = (a: { mode: string }) => a.mode === "EV" || a.mode === "CAR";
    for (const pct of [10, 80]) {
      const cars = make({ evSharePct: pct }).filter(drivers);
      expect(Math.abs(cars.filter((a) => a.mode === "EV").length / cars.length - pct / 100)).toBeLessThan(0.08);
    }
    // More people are added to the same city: the first thousand stay who they were.
    expect(make({ agents: 1200 }).slice(0, 1000)).toEqual(make({}));
  });
});

describe("where a login may lead", () => {
  it("is a page of the dashboard, with a city and a run", () => {
    const run = "/dashboard?city=zurich&run=11111111-1111-4111-8111-111111111111";
    expect(safeNext(run)).toBe(run);
    for (const bad of ["https://evil.example", "//evil.example", "/dashboard?city=paris", "/dashboard?city=zurich&run=x", null]) expect(safeNext(bad)).toBe("/dashboard");
  });
});
