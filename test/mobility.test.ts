import { describe, expect, it } from "vitest";
import { buildSample } from "@/lib/demo/sample";
import { haversine } from "@/lib/geo";
import { KWH_PER_KM, linkEnergy } from "@/lib/mobility/energy";
import { Router } from "@/lib/mobility/graph";
import { createGenerator, explorationProbability, generatePopulation, nextPlace, synthesize } from "@/lib/mobility/population";
import { Playback } from "@/lib/mobility/position";
import { tripShares } from "@/lib/fidelity/measures";
import { PROFILES, type Choice } from "@/lib/mobility/profiles";
import { radiusOfGyration, summarize } from "@/lib/mobility/summary";
import { seeded } from "@/lib/mobility/random";
import { clock, type PopulationParams } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";

const samples = { ZRH: buildSample("ZRH"), JOG: buildSample("JOG") };
const params = (change: Partial<PopulationParams> = {}): PopulationParams => ({ city: "ZRH", ...PROFILES.ZRH.defaults, agents: 400, ...change });

describe("exploration and preferential return", () => {
  it("follows P = rho S^-gamma", () => {
    expect(explorationProbability(0.6, 0.21, 1)).toBeCloseTo(0.6, 12);
    expect(explorationProbability(0.6, 0.21, 10)).toBeCloseTo(0.6 * 10 ** -0.21, 12);
    expect(explorationProbability(0.6, 0.9, 50)).toBeLessThan(explorationProbability(0.6, 0.1, 50));
  });

  /** Distinct places after a number of steps, averaged over people, with more places than anyone could visit. */
  const placesAfter = (steps: number, rho: number, gamma: number) => {
    let total = 0;
    for (let person = 0; person < 300; person++) {
      const random = seeded(`epr:${person}`);
      const visits = new Map<number, number>();
      for (let i = 0; i < steps; i++) {
        const fresh = Array.from({ length: 60 }, (_, k) => visits.size * 100 + k);
        const to = nextPlace(random, { rho, gamma }, { known: visits.size, fresh, returns: [...visits], appeal: () => 1 })!;
        visits.set(to, (visits.get(to) ?? 0) + 1);
      }
      total += visits.size;
    }
    return total / 300;
  };

  it("finds more places with a higher rho and fewer with a higher gamma", () => {
    expect(placesAfter(100, 0.9, 0.21)).toBeGreaterThan(1.5 * placesAfter(100, 0.3, 0.21));
    expect(placesAfter(100, 0.6, 0.8)).toBeLessThan(0.6 * placesAfter(100, 0.6, 0.1));
  });

  it("grows like the model says: S(n) ~ n^(1 / (1 + gamma))", () => {
    for (const gamma of [0.21, 0.6]) {
      const exponent = Math.log(placesAfter(800, 0.6, gamma) / placesAfter(100, 0.6, gamma)) / Math.log(8);
      expect(Math.abs(exponent - 1 / (1 + gamma))).toBeLessThan(0.04);
    }
  });

  it("is the same every time, and another one with another seed", () => {
    expect(synthesize(NETWORKS.ZRH, params())).toEqual(synthesize(NETWORKS.ZRH, params()));
    expect(synthesize(NETWORKS.ZRH, params({ seed: "other" }))).not.toEqual(synthesize(NETWORKS.ZRH, params()));
  });

  it("respects a closed link: nobody travels on it", () => {
    const closed = createGenerator(NETWORKS.ZRH, PROFILES.ZRH, new Set(["quaibruecke", "weinberg-tunnel"]));
    const codes = new Set(generatePopulation(NETWORKS.ZRH, params(), closed).flatMap((a) => a.trips.flatMap((t) => t.links.map((l) => closed.router.link(l).code))));
    expect(codes.has("quaibruecke") || codes.has("weinberg-tunnel")).toBe(false);
    expect(codes.has("kaeferberg-line")).toBe(true);
  });
});

describe.each(CITIES)("the batteries of %s", (city) => {
  it("charge about as much as they drive, and never more in the long run", () => {
    const generator = createGenerator(NETWORKS[city]);
    let [driven, charged] = [0, 0];
    for (let k = 0; k < 8; k++) {
      const s = summarize(synthesize(NETWORKS[city], { city, ...PROFILES[city].defaults, agents: 2500, evShare: 0.8, seed: `balance-${k}` }, generator), generator);
      driven += s.evKwh;
      charged += s.chargedKwh;
    }
    // Some never meet a charger on their usual day and charge elsewhere, which this day does not show.
    expect(charged / driven).toBeGreaterThan(0.7);
    expect(charged / driven).toBeLessThan(1.05);
  });
});

describe.each(CITIES)("the sample population of %s", (city) => {
  const { agents, anomalies, summary, params: used } = samples[city];
  const router = new Router(NETWORKS[city], PROFILES[city]);

  it("has 1,500 people whose days hang together", () => {
    expect(agents).toHaveLength(1500);
    expect(new Set(agents.map((a) => a.id)).size).toBe(1500);
    for (const a of agents) {
      expect(a.stops).toHaveLength(a.trips.length + 1);
      expect(a.trips.length).toBeGreaterThanOrEqual(2);
      expect(a.stops[0]).toEqual(a.stops.at(-1));
      let now = 0;
      a.trips.forEach((t, i) => {
        expect(t.times).toHaveLength(t.links.length + 3);
        for (const time of t.times) { expect(time).toBeGreaterThanOrEqual(now); now = time; }
        const node = (stop: number) => NETWORKS[city].zones[a.stops[stop]![2]]!.node;
        let here = node(i);
        for (const l of t.links) { expect(router.startOf(l)).toBe(here); here = router.endOf(l); }
        expect(here).toBe(node(i + 1));
      });
      expect(now).toBeLessThanOrEqual(1439);
    }
  });

  it("reaches the mode shares it is calibrated to", () => {
    const choices = Object.keys(PROFILES[city].target) as Choice[];
    const shares = tripShares(agents, choices);
    choices.forEach((c, i) => expect(Math.abs(shares[i]! - PROFILES[city].target[c]!), c).toBeLessThan(0.045));
    expect(choices.reduce((s, c) => s + PROFILES[city].target[c]!, 0)).toBeCloseTo(1, 9);
    const drivers = agents.filter((a) => a.mode === "EV" || a.mode === "CAR");
    expect(Math.abs(drivers.filter((a) => a.mode === "EV").length / drivers.length - used.evShare)).toBeLessThan(0.08);
  });

  it("moves nobody faster than a train, and never through thin air", () => {
    const play = new Playback(NETWORKS[city].links);
    for (const a of agents.slice(0, 250)) for (let m = 300; m < 1439; m += 0.5) {
      const speed = haversine(play.at(a, m).at, play.at(a, m + 0.5).at) / 1000 / (0.5 / 60);
      expect(speed, `${a.id} at ${clock(m)}`).toBeLessThan(75);
    }
  });

  it("keeps batteries between empty and full, and charges only where that is possible", () => {
    const evs = agents.filter((a) => a.ev);
    expect(evs.length).toBe(summary.evs);
    for (const a of evs) {
      for (const t of a.trips) { expect(t.soc).toBeGreaterThanOrEqual(0); expect(t.soc).toBeLessThanOrEqual(100); }
      for (const c of a.charges ?? []) {
        if (c.home) expect(a.ev!.homeCharger).toBe(true);
        else {
          expect(NETWORKS[city].zones[a.stops[c.stop]![2]]!.chargersKw).toBeGreaterThan(0);
          expect(a.trips[c.stop - 1]!.soc).toBeLessThanOrEqual(35);
        }
        expect(c.at).toBeGreaterThan(a.trips[c.stop - 1]!.times.at(-1)!);
        expect(c.at + c.minutes).toBeLessThanOrEqual((a.trips[c.stop]?.times[0] ?? 1440) + 1);
      }
    }
    for (const a of agents) if (!a.ev) expect(a.trips.every((t) => t.soc === undefined)).toBe(true);
  });

  it("hides two anomalies of each kind, and the data show what they claim", () => {
    const count = (t: string) => anomalies.filter((a) => a.type === t).length;
    expect([count("GPS_SPOOFING_JUMP"), count("COLLECTIVE_BOTTLENECK"), count("ROUTE_DETOUR_ANOMALY")]).toEqual([2, 2, 2]);
    for (const { details: d, agentCode } of anomalies) {
      const agent = agents.find((a) => a.id === agentCode);
      if (d.kind === "jump") {
        const [p, q] = agent!.gps!;
        const speed = haversine([p![1], p![2]], [q![1], q![2]]) / 1000 / ((q![0] - p![0]) / 60);
        expect(speed).toBeGreaterThan(140);
        expect(Math.abs(speed / d.speedKmh - 1)).toBeLessThan(0.03);
      } else if (d.kind === "detour") {
        const trip = agent!.trips[d.trip]!;
        const length = trip.links.reduce((s, l) => s + router.link(l).lengthM, 0);
        const shortest = router.route("MOTOR", router.startOf(trip.links[0]!), router.endOf(trip.links.at(-1)!))!.lengthM;
        expect(length / shortest).toBeGreaterThan(2.5);
        expect(length / shortest).toBeCloseTo(d.ratio, 1);
      } else {
        const link = NETWORKS[city].links.find((l) => l.code === d.link)!;
        const drops = agents.flatMap((a) => a.trips.flatMap((t) => t.links.flatMap((l, i) => {
          if (Math.abs(l) !== link.seq || t.times[i + 1]! < d.fromMinute || t.times[i + 1]! >= d.toMinute || !["CAR", "EV", "MOTORBIKE"].includes(a.mode)) return [];
          return [1 - router.minutesAt(link, "MOTOR", t.times[i + 1]!) / (t.times[i + 2]! - t.times[i + 1]!)];
        })));
        expect(d.agents).toBeGreaterThanOrEqual(15);
        expect(drops.filter((x) => x > 0.6).length).toBeGreaterThanOrEqual(5);
      }
    }
  });
});

describe("the measures", () => {
  it("give the radius of gyration of two places as half their distance", () => {
    const [a, b] = [[8.54, 47.37], [8.54, 47.39]] as const;
    expect(radiusOfGyration([[...a], [...b]])).toBeCloseTo(haversine(a, b) / 2000, 6);
    expect(radiusOfGyration([[8.5, 47.4]])).toBe(0);
  });

  it("charge a climb with energy, and give part of it back on the way down", () => {
    const router = new Router(NETWORKS.JOG, PROFILES.JOG);
    const north = NETWORKS.JOG.links.find((l) => l.code === "kaliurang-north")!;
    const flat = (north.lengthM / 1000) * KWH_PER_KM;
    const [up, down] = [linkEnergy(router, north.seq), linkEnergy(router, -north.seq)];
    expect(up).toBeGreaterThan(flat);
    expect(down).toBeLessThan(flat);
    expect((up + down) / 2).toBeGreaterThan(flat);
  });
});
