import { buildSample } from "@/lib/demo/sample";
import type { Agent } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import type { City } from "@/lib/network/types";

/** How many of the 1,500 the front page draws. */
export const SHOWN = 750;

/** A city's sample, reduced to what the front page draws. Runs when the page is built. */
export function landingCity(city: City) {
  const { agents, summary } = buildSample(city);
  return {
    links: NETWORKS[city].links.map(({ code, type, line }) => ({ code, type, line })),
    agents: agents.slice(0, SHOWN).map((a): Agent => ({ id: a.id, cohort: a.cohort, mode: a.mode, stops: a.stops, trips: a.trips })),
    moving: summary.moving,
  };
}
export type LandingCity = ReturnType<typeof landingCity>;
