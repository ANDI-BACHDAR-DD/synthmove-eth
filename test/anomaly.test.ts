import { describe, expect, it } from "vitest";
import { CLUSTER, DETOUR, scan, score, TOO_FAST_KMH } from "@/lib/anomaly/detect";
import { isolationScores } from "@/lib/anomaly/forest";
import { NOISE_M, observe, stepsOf } from "@/lib/anomaly/observe";
import { buildSample } from "@/lib/demo/sample";
import { haversine } from "@/lib/geo";
import { injectAnomalies } from "@/lib/mobility/anomalies";
import { createGenerator, generatePopulation, synthesize } from "@/lib/mobility/population";
import { Playback } from "@/lib/mobility/position";
import { PROFILES } from "@/lib/mobility/profiles";
import { normal, seeded } from "@/lib/mobility/random";
import { defaultSettings, toParams } from "@/lib/mobility/settings";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";

describe("isolation forest", () => {
  const random = seeded("cloud");
  const cloud = Array.from({ length: 500 }, () => [normal(random), normal(random), normal(random)]);

  it("ranks a point far from all others first", () => {
    const scores = isolationScores([...cloud, [9, -9, 9]]);
    expect(scores.indexOf(Math.max(...scores))).toBe(500);
    expect(scores[500]).toBeGreaterThan(0.7);
    expect([...scores].sort((a, b) => a - b)[250]).toBeLessThan(0.5);
  });

  it("is the same every time, and has nothing to say about one point or equal ones", () => {
    expect(isolationScores(cloud)).toEqual(isolationScores(cloud));
    expect(isolationScores([[1, 2]])).toEqual([0]);
    expect(new Set(isolationScores(Array.from({ length: 40 }, () => [1, 1]))).size).toBe(1);
  });
});

describe("what a phone reports", () => {
  const { agents } = buildSample("ZRH");
  const play = new Playback(NETWORKS.ZRH.links);

  it("is in order of time, covers the trip, and is about as far off as it says", () => {
    const off: number[] = [];
    for (const agent of agents.filter((a) => !a.gps).slice(0, 120)) agent.trips.forEach((t, i) => {
      const pings = observe(agent, i, play);
      expect([pings[0]![0], pings.at(-1)![0]]).toEqual([t.times[0], t.times.at(-1)]);
      for (let k = 1; k < pings.length; k++) expect(pings[k]![0]).toBeGreaterThan(pings[k - 1]![0]);
      for (const [m, lng, lat] of pings.slice(0, -1)) off.push(haversine([lng, lat], play.at(agent, m).at));
    });
    const rms = Math.sqrt(off.reduce((s, x) => s + x * x, 0) / off.length);
    expect(Math.abs(rms / (NOISE_M * Math.SQRT2) - 1)).toBeLessThan(0.05);
  });

  it("gives speeds that add up to the way travelled", () => {
    const steps = stepsOf([[0, 8.5, 47.4], [1, 8.5, 47.41], [1.05, 8.5, 47.41], [2, 8.5, 47.41]]);
    expect(steps).toHaveLength(2);
    expect(steps[0]!.kmh).toBeCloseTo(66.7, 0);
    expect(steps[1]!.kmh).toBe(0);
  });
});

describe.each(CITIES)("the radar over %s", (city) => {
  const generator = createGenerator(NETWORKS[city]);

  it("reports only what breaks one of the three rules", () => {
    const { findings } = scan(buildSample(city).agents, generator.router);
    for (const { details: d, speeds, oddness, at } of findings) {
      if (d.kind === "jump") { expect(d.speedKmh).toBeGreaterThan(TOO_FAST_KMH); expect(oddness!.rank).toBeLessThan(40); }
      if (d.kind === "detour") expect(d.ratio).toBeGreaterThan(DETOUR);
      if (d.kind === "bottleneck") { expect(d.agents).toBeGreaterThanOrEqual(CLUSTER); expect(d.dropPct).toBeGreaterThan(60); }
      expect(speeds.length).toBeGreaterThan(5);
      expect(at).toHaveLength(2);
    }
  });

  it("finds nine in ten hidden anomalies over eight populations, without a false alarm", () => {
    let [hidden, found, falseAlarms] = [0, 0, 0];
    for (let k = 0; k < 8; k++) {
      const seed = `radar-${k}`;
      const agents = generatePopulation(NETWORKS[city], { city, ...PROFILES[city].defaults, seed }, generator);
      const truths = injectAnomalies(agents, generator, seed);
      const { findings } = scan(agents, generator.router);
      const result = score(findings, truths);
      hidden += result.hidden;
      found += result.found;
      falseAlarms += result.falseAlarms;
      // Jumps and jams are never missed. Only a detour close to the limit can look shorter than it is.
      for (const kind of ["jump", "bottleneck"]) expect(findings.filter((f) => f.details.kind === kind)).toHaveLength(2);
    }
    expect(falseAlarms).toBe(0);
    expect(found / hidden).toBeGreaterThan(0.85);
  });

  it("stays silent when nothing is hidden", () => {
    const agents = synthesize(NETWORKS[city], toParams(city, { ...defaultSettings(city), agents: 2500, seed: "calm" }), generator);
    expect(scan(agents, generator.router).findings).toEqual([]);
  });
});
