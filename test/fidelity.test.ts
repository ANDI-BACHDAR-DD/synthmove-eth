import { describe, expect, it } from "vitest";
import { buildSample } from "@/lib/demo/sample";
import { auditPopulation, metricsOf } from "@/lib/fidelity/audit";
import { toLatex } from "@/lib/fidelity/latex";
import { jumpKm, legsOf, originDestination, travelledKm } from "@/lib/fidelity/measures";
import { auditPrivacy, Days, hausdorff } from "@/lib/fidelity/privacy";
import { comparePublished, LARGEST_JSD } from "@/lib/fidelity/published";
import { histogram, jensenShannon, quantile, tailScaling, wasserstein, wassersteinOfClasses } from "@/lib/fidelity/stats";
import { createGenerator, synthesize } from "@/lib/mobility/population";
import { normal, seeded } from "@/lib/mobility/random";
import { defaultSettings, toParams } from "@/lib/mobility/settings";
import { radiusOfGyration } from "@/lib/mobility/summary";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";

const random = seeded("tests");
const draw = (n: number, f: () => number) => Array.from({ length: n }, f);

describe("Jensen-Shannon divergence", () => {
  it("is 0 for the same distribution, whatever its total, and 1 for disjoint ones", () => {
    expect(jensenShannon([1, 2, 3], [10, 20, 30])).toBeCloseTo(0, 12);
    expect(jensenShannon([1, 0], [0, 5])).toBeCloseTo(1, 12);
  });
  it("matches a value worked out by hand, in both directions", () => {
    // p = (1/2, 1/2), q = (1, 0), m = (3/4, 1/4): H(m) - H(p)/2 - H(q)/2 = 0.811278 - 0.5.
    expect(jensenShannon([1, 1], [1, 0])).toBeCloseTo(0.8112781244591328 - 0.5, 10);
    expect(jensenShannon([1, 0], [1, 1])).toBeCloseTo(jensenShannon([1, 1], [1, 0]), 12);
  });
  it("refuses different classes, and calls an empty side a complete difference", () => {
    expect(() => jensenShannon([1], [1, 2])).toThrow();
    expect(jensenShannon([0, 0], [1, 1])).toBe(1);
  });
});

describe("Wasserstein-1 distance", () => {
  it("is the shift between two copies of a sample, also of different sizes", () => {
    const xs = draw(400, () => normal(random));
    expect(wasserstein(xs, xs.map((x) => x + 2.5))).toBeCloseTo(2.5, 10);
    expect(wasserstein([0, 1], [0, 0, 1, 1])).toBeCloseTo(0, 12);
    expect(wasserstein([0], [0, 10])).toBeCloseTo(5, 12);
  });
  it("equals the mean gap between sorted values", () => {
    const [a, b] = [draw(300, random), draw(300, () => random() ** 2 * 3)];
    const sort = (x: number[]) => [...x].sort((p, q) => p - q);
    const direct = sort(a).reduce((s, x, i) => s + Math.abs(x - sort(b)[i]!), 0) / 300;
    expect(wasserstein(a, b)).toBeCloseTo(direct, 10);
  });
  it("agrees with the version for classes when points spread evenly within them", () => {
    const edges = [0, 1, 3, 5];
    const [p, q] = [[5, 24, 13], [20, 10, 12]];
    const spread = (counts: number[]) => counts.flatMap((c, i) => Array.from({ length: c * 200 }, (_, k) => edges[i]! + ((k + 0.5) / (c * 200)) * (edges[i + 1]! - edges[i]!)));
    expect(wassersteinOfClasses(edges, p, q)).toBeCloseTo(wasserstein(spread(p), spread(q)), 2);
    expect(wassersteinOfClasses(edges, p, p.map((x) => 3 * x))).toBeCloseTo(0, 12);
  });
});

describe("other statistics", () => {
  it("puts values into classes, and what lies beyond into the outer ones", () => {
    expect(histogram([-1, 0, 0.99, 1, 2.9, 99], [0, 1, 2, 3])).toEqual([3, 1, 2]);
    expect(quantile([4, 1, 3, 2, 5], 0.5)).toBe(3);
    expect(quantile([0, 10], 0.05)).toBeCloseTo(0.5, 12);
  });
  it("tells a power law from an exponential, and finds their parameters", () => {
    const power = tailScaling(draw(4000, () => (1 - random() * (1 - 100 ** -1)) ** -1), 1, 100)!;
    expect(power.beta).toBeCloseTo(2, 0);
    expect(power.z).toBeGreaterThan(2);
    const exponential = tailScaling(draw(4000, () => 1 - 2 * Math.log(1 - random())), 1)!;
    expect(Math.abs(exponential.scale - 2)).toBeLessThan(0.2);
    expect(exponential.z).toBeLessThan(-2);
    expect(tailScaling([1, 2, 3], 1)).toBeNull();
  });
  it("measures the radius of gyration of two places as half their distance", () => {
    expect(radiusOfGyration([[8.5, 47.4], [8.5, 47.41]])).toBeCloseTo(0.556, 2);
    expect(radiusOfGyration([[8.5, 47.4]])).toBe(0);
  });
});

describe("Hausdorff distance", () => {
  it("is the worst of the best, seen from both sides", () => {
    expect(hausdorff([[0, 0]], [[0, 0], [3, 4]])).toBe(5);
    expect(hausdorff([[0, 0], [3, 4]], [[0, 0]])).toBe(5);
    expect(hausdorff([[0, 0], [1, 0]], [[0, 1], [1, 1]])).toBe(1);
  });
  it("of two days is symmetric, 0 for the same day, and at least that of their stops", () => {
    const { agents } = buildSample("ZRH");
    const days = new Days(NETWORKS.ZRH);
    const tracks = agents.slice(0, 60).map((a) => days.track(a));
    for (const [i, a] of tracks.entries()) {
      expect(days.nearest(a, [a])).toBe(0);
      const b = tracks[(i + 7) % 60]!;
      expect(days.nearest(a, [b])).toBeCloseTo(days.nearest(b, [a]), 9);
      expect(days.nearest(a, [b])).toBeGreaterThanOrEqual(hausdorff(a.stops, b.stops) - 1e-9);
    }
  });
});

describe.each(CITIES)("the audit of %s", (city) => {
  const settings = defaultSettings(city);
  const sample = buildSample(city).agents;
  const make = (change: Partial<typeof settings>) => { const s = { ...settings, ...change }; return auditPopulation(city, synthesize(NETWORKS[city], toParams(city, s)), s, false); };

  it("finds that another draw of the same settings is the same city", () => {
    const own = auditPopulation(city, sample, settings, true);
    expect(own.standIn).toBe(true);
    for (const audit of [own, make({ seed: "another-draw" })]) {
      for (const m of audit.measures) expect(m.withinChance, m.id).toBe(true);
      expect(audit.privacy.passes).toBe(true);
      expect(audit.privacy.copies).toBe(0);
      expect(audit.privacy.safety).toBeGreaterThan(0.95);
    }
  });

  it("finds that other settings are another city", () => {
    const audit = make({ rho: 0.9, gamma: 0.1, visitorSharePct: 60, seed: "elsewhere" });
    for (const m of audit.measures) expect(m.withinChance, m.id).toBe(false);
  });

  it("catches people who were copied from the reference", () => {
    const audit = make({ evSharePct: 80 });
    expect(audit.privacy.passes).toBe(false);
    expect(audit.privacy.copies).toBeGreaterThan(1400);
    expect(audit.privacy.safety).toBeLessThan(0.1);
  });

  it("catches a few copies among many new people", () => {
    const fresh = synthesize(NETWORKS[city], toParams(city, { ...settings, seed: "fresh", agents: 300 }));
    const { copies, passes } = auditPrivacy(NETWORKS[city], [...fresh, ...sample.slice(0, 3)], sample);
    expect([copies, passes]).toEqual([3, false]);
  });

  it("gives shares that add up, a table and flat numbers", () => {
    const audit = auditPopulation(city, sample, settings, true);
    for (const s of [audit.gyration, audit.privacy]) for (const xs of [s.population, s.reference]) expect(xs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    for (const value of Object.values(metricsOf(audit))) expect(Number.isFinite(value)).toBe(true);
    const tex = toLatex(audit, city, "50% ρ_test & more");
    expect(tex).toContain("50\\% $\\rho$\\_test \\& more");
    // Every row of the body has as many cells as the table has columns.
    for (const row of tex.split("\n").filter((l) => l.endsWith("\\\\"))) {
      const wide = [...row.matchAll(/\\multicolumn\{(\d)\}/g)].reduce((n, m) => n + Number(m[1]) - 1, 0);
      expect(row.replaceAll("\\&", "").split("&").length + wide, row).toBe(4);
    }
  });
});

describe("the comparison with published numbers", () => {
  const { agents } = buildSample("ZRH");
  const { router } = createGenerator(NETWORKS.ZRH);

  it("exists for Zurich and is not made up for Yogyakarta", () => {
    expect(comparePublished("JOG", buildSample("JOG").agents, createGenerator(NETWORKS.JOG).router)).toBeNull();
    const { distributions, averages } = comparePublished("ZRH", agents, router)!;
    for (const d of distributions) {
      expect(d.model).toHaveLength(d.classes.length);
      expect(d.published.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      expect(d.passes).toBe(d.jsd <= LARGEST_JSD);
    }
    expect(distributions.filter((d) => d.fitted).map((d) => d.id)).toEqual(["mode-split"]);
    expect(averages).toHaveLength(2);
  });

  it("leaves visitors out", () => {
    const residents = agents.filter((a) => a.cohort !== "VISITOR");
    expect(comparePublished("ZRH", agents, router)).toEqual(comparePublished("ZRH", residents, router));
  });

  it("measures trips along the network, never shorter than the straight line", () => {
    for (const leg of legsOf(agents)) expect(travelledKm(leg, router)).toBeGreaterThanOrEqual(jumpKm(leg) - 0.02);
    const zones = NETWORKS.ZRH.zones.length;
    expect(originDestination(agents, zones).reduce((a, b) => a + b, 0)).toBe(legsOf(agents).length);
  });
});
