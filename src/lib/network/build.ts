import source from "../../../data/network.source.json";
import { chainage, closestOnSegment, decodePolyline, haversine, lerp, type LngLat } from "../geo";
import { accessOf, DEFINITIONS, LINK_DEFAULTS } from "./definitions";
import type { City, CityNetwork } from "./types";

type Route = { id: string; precision?: number; polyline?: string; points?: number[][]; waypoints?: number[][]; legs?: number[] };
const ROUTES = new Map((source.routes as Route[]).map((r) => [r.id, r]));

export const shapeOf = (r: Route): LngLat[] => (r.polyline ? decodePolyline(r.polyline, r.precision ?? 5) : (r.points as unknown as LngLat[]));
const round = (p: LngLat): LngLat => [Number(p[0].toFixed(5)), Number(p[1].toFixed(5))];

/** The part of a routing answer between two of its waypoints. Every waypoint is a vertex of the answer. */
function legOf(route: Route, leg: number): LngLat[] {
  const line = shapeOf(route);
  const cuts: number[] = [];
  for (const waypoint of route.waypoints as unknown as LngLat[]) {
    const start = cuts.at(-1) ?? 0;
    let best = start;
    for (let i = start; i < line.length; i++) if (haversine(line[i]!, waypoint) < haversine(line[best]!, waypoint) - 0.5) best = i;
    if (haversine(line[best]!, waypoint) > 3) throw new Error(`${route.id}: waypoint ${cuts.length} is not on the line`);
    cuts.push(best);
  }
  return line.slice(cuts[leg]!, cuts[leg + 1]! + 1);
}

/** The part of a line between the places closest to two points, turned so that it runs from the first to the second. */
function between(line: LngLat[], a: LngLat, b: LngLat): LngLat[] {
  const locate = (p: LngLat) => {
    let best = { i: 0, f: 0, distance: Infinity };
    for (let i = 0; i + 1 < line.length; i++) {
      const c = closestOnSegment(p, line[i]!, line[i + 1]!);
      if (c.distance < best.distance) best = { i, ...c };
    }
    return best;
  };
  let [from, to] = [locate(a), locate(b)];
  const turned = from.i + from.f > to.i + to.f;
  if (turned) [from, to] = [to, from];
  const at = (c: typeof from) => lerp(line[c.i]!, line[c.i + 1]!, c.f);
  const part = [at(from), ...line.slice(from.i + 1, to.i + 1), at(to)];
  return turned ? part.reverse() : part;
}

/** Joins the definitions with the shapes. A link starts and ends exactly at its nodes, so a path over several links has no gaps. */
export function buildNetwork(city: City): CityNetwork {
  const { nodes, links, zones } = DEFINITIONS[city];
  return {
    city,
    nodes: Object.entries(nodes).map(([key, [name, at, elevationM]]) => ({ key, name, at, elevationM })),
    links: links.map(([code, name, from, to, type, access, shape, speed, capacity], i) => {
      const route = ROUTES.get(shape[0]);
      if (!route) throw new Error(`${code}: no source ${shape[0]}`);
      const [a, b] = [nodes[from]![1], nodes[to]![1]];
      const body = shape[1] === undefined ? between(shapeOf(route), a, b) : legOf(route, shape[1]);
      // An answer may have been asked for the other way round.
      if (haversine(body[0]!, a) > haversine(body[0]!, b)) body.reverse();
      const line = [a, ...body, b].map(round).filter((p, j, all) => j === 0 || haversine(p, all[j - 1]!) > 0.5);
      return {
        seq: i + 1, code, name, type, access: accessOf(access), from, to, line,
        capacityPerHour: capacity ?? LINK_DEFAULTS[type].capacity, baseSpeedKmh: speed ?? LINK_DEFAULTS[type].speedKmh,
        lengthM: Math.round(chainage(line).at(-1)!),
      };
    }),
    zones,
  };
}
