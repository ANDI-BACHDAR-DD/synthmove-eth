import { describe, expect, it } from "vitest";
import { buildSample } from "@/lib/demo/sample";
import { shift, type LngLat } from "@/lib/geo";
import { busiest, reconsider, sever, undisturbed } from "@/lib/mobility/disruption";
import { createGenerator } from "@/lib/mobility/population";
import type { Choice } from "@/lib/mobility/profiles";
import { seeded } from "@/lib/mobility/random";
import { candidates, cover, LOAD_BINS, planChargers, simulateCharging, type Candidate, type Need } from "@/lib/mobility/siting";
import { MODES } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";

const cities = Object.fromEntries(CITIES.map((c) => [c, { network: NETWORKS[c], generator: createGenerator(NETWORKS[c]), agents: buildSample(c).agents }])) as Record<(typeof CITIES)[number], { network: (typeof NETWORKS)["ZRH"]; generator: ReturnType<typeof createGenerator>; agents: ReturnType<typeof buildSample>["agents"] }>;
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

describe("changing one's mind about a mode", () => {
  const constants = { TRANSIT: 0, CAR: -0.5, BIKE: -1, WALK: 1 };
  const before = new Map<Choice, number>([["TRANSIT", 20], ["CAR", 12], ["BIKE", 18], ["WALK", 45]]);
  const after = new Map<Choice, number>([["TRANSIT", 34], ["CAR", 25], ["BIKE", 18], ["WALK", 45]]);
  const shares = (costs: Map<Choice, number>) => {
    const weights = [...costs].map(([c, m]) => [c, Math.exp(constants[c as keyof typeof constants] - 0.07 * m)] as const);
    const all = sum(weights.map((w) => w[1]));
    return new Map(weights.map(([c, w]) => [c, w / all]));
  };

  it("does not happen without a reason", () => {
    const random = seeded("same");
    for (let i = 0; i < 400; i++) for (const c of before.keys()) {
      const { choice, loss } = reconsider(c, constants, before, before, random)!;
      expect(choice).toBe(c);
      expect(loss).toBeCloseTo(0, 9);
    }
  });

  it("leads a population to the shares the model gives for the new times", () => {
    const random = seeded("shares");
    const [was, expected] = [shares(before), shares(after)];
    const counts = new Map<Choice, number>();
    const n = 40_000;
    for (let i = 0; i < n; i++) {
      let left = random();
      const current = [...was].find(([, p]) => (left -= p) <= 0)![0];
      const { choice, loss } = reconsider(current, constants, before, after, random)!;
      expect(loss).toBeGreaterThanOrEqual(0);
      // Only a mode that got slower is given up.
      if (choice !== current) expect(["TRANSIT", "CAR"]).toContain(current);
      counts.set(choice, (counts.get(choice) ?? 0) + 1);
    }
    for (const [c, p] of expected) expect(Math.abs((counts.get(c) ?? 0) / n - p), c).toBeLessThan(0.012);
  });

  it("knows when there is no way left", () => {
    const none = new Map<Choice, number>([["TRANSIT", Infinity]]);
    expect(reconsider("TRANSIT", constants, new Map([["TRANSIT", 10]]), none, seeded("x"))).toBeNull();
  });
});

describe.each(CITIES)("cutting links in %s", (city) => {
  const { network, generator, agents } = cities[city];

  it("changes nothing when nothing is cut", () => {
    const d = sever(network, agents, new Set(), generator);
    expect([d.affected, d.rerouted, d.switched, d.stranded, d.hoursLost, d.spill.length]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(d.agents).toEqual(d.baseline);
  });

  it("never makes anyone better off, whichever link it is", () => {
    for (const link of network.links) {
      const d = sever(network, agents, new Set([link.code]), generator);
      expect(d.delay, link.code).toBeGreaterThanOrEqual(0);
      expect(d.hoursLost, link.code).toBeGreaterThanOrEqual(0);
      expect(d.rerouted + d.switched + d.stranded, link.code).toBe(d.affected);
      expect(d.agents).toHaveLength(agents.length - d.stranded);
    }
  });

  it("sends nobody over a closed link, keeps everyone's places, and lets days hang together", () => {
    const closed = busiest(network, agents).slice(0, 2).map((b) => b.code);
    const d = sever(network, agents, new Set(closed), generator);
    expect(d.affected).toBeGreaterThan(100);
    const by = new Map(d.baseline.map((a) => [a.id, a]));
    const { router } = generator;
    for (const a of d.agents) {
      expect(a.stops).toEqual(by.get(a.id)!.stops);
      let now = 0;
      for (const t of a.trips) {
        for (const l of t.links) expect(closed).not.toContain(router.link(l).code);
        expect(t.times).toHaveLength(t.links.length + 3);
        for (const time of t.times) { expect(time).toBeGreaterThanOrEqual(now - 0.11); now = time; }
      }
      expect(now).toBeLessThanOrEqual(1440);
      expect(!!a.ev).toBe(a.mode === "EV");
    }
    expect(sum(MODES.map((m) => d.shift[m]))).toBeCloseTo(0, 6);
    for (const s of d.spill) expect(s.after).toBeGreaterThan(s.before);
    expect(d.heat.every((h) => h.weight > 0 && h.weight <= 1)).toBe(true);
    expect(sever(network, agents, new Set(closed), generator)).toEqual(d);
  });

  it("compares with a day without the hidden jams and detours", () => {
    const { router } = generator;
    for (const a of agents) {
      const calm = undisturbed(generator, a);
      expect(calm.gps).toBeUndefined();
      calm.trips.forEach((t) => t.links.forEach((l, i) => {
        const free = (router.link(l).lengthM / 1000 / router.kmh(router.link(l), "MOTOR")) * 60;
        if (a.mode === "CAR" || a.mode === "EV" || a.mode === "MOTORBIKE") expect(t.times[i + 2]! - t.times[i + 1]!).toBeLessThan(free * 1.8 + 0.3);
      }));
    }
  });
});

describe("a single line to a hill", () => {
  it("strands whoever goes there when it is cut", () => {
    const { network, generator, agents } = cities.ZRH;
    const d = sever(network, agents, new Set(["szu-uetliberg"]), generator);
    expect(d.stranded).toBeGreaterThan(50);
    expect(d.stranded).toBe(d.affected);
  });
});

describe("covering needs with chargers", () => {
  const random = seeded("cover");
  const spot = (): LngLat => shift([8.54, 47.37], random() * 4000, random() * 4000);
  const small = (): { places: Candidate[]; needs: Need[] } => ({ places: Array.from({ length: 11 }, (_, i) => ({ name: String(i), at: spot(), link: "x" })), needs: Array.from({ length: 40 }, () => ({ at: spot(), weight: random() })) });
  const subsets = (n: number, k: number, from = 0): number[][] => (k === 0 ? [[]] : Array.from({ length: n - from }, (_, i) => from + i).flatMap((i) => subsets(n, k - 1, i + 1).map((rest) => [i, ...rest])));

  it("stays within the proven distance of the best choice, and is usually the best", () => {
    let exact = 0;
    for (let round = 0; round < 12; round++) {
      const { places, needs } = small();
      const best = Math.max(...subsets(11, 3).map((pick) => cover(pick.map((i) => places[i]!), needs, 3, 900).covered));
      const greedy = cover(places, needs, 3, 900).covered;
      expect(greedy).toBeGreaterThanOrEqual((1 - 1 / Math.E) * best);
      expect(greedy).toBeLessThanOrEqual(best + 1e-9);
      if (greedy > best - 1e-9) exact++;
    }
    expect(exact).toBeGreaterThan(6);
  });

  it("adds less with every charger, and stops when all are reached", () => {
    const { places, needs } = small();
    const all = cover(places, needs, 10, 1200);
    for (let i = 1; i < all.sites.length; i++) expect(all.sites[i]!.gain).toBeLessThanOrEqual(all.sites[i - 1]!.gain + 1e-9);
    expect(sum(all.sites.map((s) => s.gain))).toBeCloseTo(all.covered, 9);
    expect(cover(places, needs, 10, 20_000).sites).toHaveLength(1);
    expect(cover(places, [], 5, 600)).toEqual({ sites: [], covered: 0, total: 0 });
  });
});

describe.each(CITIES)("chargers for %s", (city) => {
  const { network, generator, agents } = cities[city];
  const plan = planChargers(network, agents, generator, 6, 600, false);

  it("offers places along the roads, never on a bridge", () => {
    const places = candidates(network);
    expect(places.length).toBeGreaterThan(100);
    const type = new Map(network.links.map((l) => [l.code, l.type]));
    for (const p of places) expect(["ARTERIAL_ROAD"]).toContain(type.get(p.link));
  });

  it("serves more drivers and worries fewer with every plan", () => {
    expect(plan.sites).toHaveLength(6);
    expect(plan.covered / plan.total).toBeGreaterThan(0.6);
    expect(plan.after.served / plan.after.needs).toBeGreaterThan(plan.before.served / plan.before.needs + 0.2);
    expect(plan.after.anxiousDays).toBeLessThan(plan.before.anxiousDays * 0.5);
    let last = 0;
    for (const k of [1, 3, 5, 9]) { const { covered } = planChargers(network, agents, generator, k, 400, false); expect(covered).toBeGreaterThan(last); last = covered; }
  });

  it("keeps the energy of a day when home charging is moved into the night", () => {
    const day = simulateCharging(agents, generator);
    const night = simulateCharging(agents, generator, [], 0, true);
    expect(day.home).toHaveLength(LOAD_BINS);
    expect(sum(night.home)).toBeCloseTo(sum(day.home), 6);
    expect(night.public).toEqual(day.public);
    const evening = (xs: number[]) => sum(xs.slice(17 * 4, 22 * 4));
    expect(evening(day.home)).toBeGreaterThan(0);
    // What a long session of last night still draws in the evening would be a mistake.
    expect(evening(night.home)).toBe(0);
  });

  it("draws about as much from the grid as the cars drive", () => {
    const { home, public: open, added } = plan.after;
    const perCar = (sum(home) + sum(open) + sum(added)) / 4 / 1000;
    const driven = buildSample(city).summary.evKwh / plan.after.cars;
    expect(perCar / driven).toBeGreaterThan(0.8);
    expect(perCar / driven).toBeLessThan(1.05);
  });
});
