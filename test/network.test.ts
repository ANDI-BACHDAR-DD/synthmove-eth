import { describe, expect, it } from "vitest";
import source from "../data/network.source.json";
import { chainage, haversine, type LngLat } from "@/lib/geo";
import { Router } from "@/lib/mobility/graph";
import { PROFILES } from "@/lib/mobility/profiles";
import { NETWORKS } from "@/lib/network";
import { buildNetwork, shapeOf } from "@/lib/network/build";
import { CITIES } from "@/lib/network/types";

const lengthOf = (router: Router, links: number[]) => links.reduce((s, l) => s + router.link(l).lengthM, 0);

describe("the sources", () => {
  it("have every waypoint on their line, and the length the service reported", () => {
    const routes = source.routes.filter((r) => "waypoints" in r) as unknown as { id: string; polyline: string; precision: number; waypoints: LngLat[]; legs: number[] }[];
    expect(routes.length).toBe(16);
    for (const r of routes) {
      const line = shapeOf(r as never);
      for (const w of r.waypoints) expect(Math.min(...line.map((p) => haversine(p, w)))).toBeLessThan(2);
      // Simplified lines are a little shorter than the streets.
      const ratio = chainage(line).at(-1)! / r.legs.reduce((a, b) => a + b, 0);
      expect(ratio).toBeGreaterThan(0.9);
      expect(ratio).toBeLessThan(1.01);
    }
  });
});

describe.each(CITIES)("the network of %s", (city) => {
  const network = NETWORKS[city];
  const router = new Router(network, PROFILES[city]);

  it("is what the sources and definitions give", () => {
    expect(JSON.parse(JSON.stringify(buildNetwork(city)))).toEqual(network);
  });

  it("has links that start and end at their nodes, and zones at nodes that exist", () => {
    const at = new Map(network.nodes.map((n) => [n.key, n.at]));
    for (const link of network.links) {
      expect(haversine(link.line[0]!, at.get(link.from)!)).toBeLessThan(2);
      expect(haversine(link.line.at(-1)!, at.get(link.to)!)).toBeLessThan(2);
      // The way onto a link is short: a stub of half a kilometre would be a mistake in the definitions.
      expect(haversine(link.line[0]!, link.line[1]!)).toBeLessThan(link.type === "RAIL" || link.lengthM > 1500 ? 6000 : 1500);
    }
    for (const zone of network.zones) expect(at.has(zone.node)).toBe(true);
  });

  it("connects everything by road or by rail", () => {
    for (const n of network.nodes) {
      const reached = (["MOTOR", "TRANSIT"] as const).some((m) => router.route(m, network.nodes[0]!.key, n.key));
      expect(reached, n.key).toBe(true);
    }
  });

  it("gives paths without gaps that respect who may use a link", () => {
    for (const mode of ["MOTOR", "TRANSIT", "BIKE", "WALK"] as const) for (const a of network.nodes) for (const b of network.nodes) {
      const route = router.route(mode, a.key, b.key);
      if (!route) continue;
      let here = a.key;
      for (const seq of route.links) {
        expect(router.link(seq).access).toContain(mode);
        expect(router.startOf(seq)).toBe(here);
        here = router.endOf(seq);
      }
      expect(here).toBe(b.key);
      expect(route.lengthM).toBe(lengthOf(router, route.links));
    }
  });

  it("is as quick one way as the other", () => {
    for (const a of network.nodes) for (const b of network.nodes) expect(router.route("MOTOR", a.key, b.key)?.minutes ?? 0).toBeCloseTo(router.route("MOTOR", b.key, a.key)?.minutes ?? 0, 6);
  });
});

describe("closing a link", () => {
  it("sends drivers around the lake end when the Quaibrücke is closed", () => {
    const open = new Router(NETWORKS.ZRH, PROFILES.ZRH);
    const closed = new Router(NETWORKS.ZRH, PROFILES.ZRH, new Set(["quaibruecke"]));
    const [before, after] = [open, closed].map((r) => r.route("MOTOR", "enge", "seefeld")!);
    expect(before!.links.map((l) => open.link(l).code)).toContain("quaibruecke");
    expect(after!.links.map((l) => closed.link(l).code)).not.toContain("quaibruecke");
    expect(after!.minutes).toBeGreaterThan(before!.minutes);
  });

  it("cuts off the Uetliberg without its railway", () => {
    expect(new Router(NETWORKS.ZRH, PROFILES.ZRH, new Set(["szu-uetliberg"])).route("TRANSIT", "hb", "uetliberg")).toBeNull();
  });
});
