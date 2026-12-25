import type { Router } from "../mobility/graph";
import { PROFILES } from "../mobility/profiles";
import type { Agent } from "../mobility/types";
import type { City } from "../network/types";
import { legsOf, mainModeOf, travelledKm } from "./measures";
import { histogram, jensenShannon, mean, wassersteinOfClasses } from "./stats";

export const SOURCES = {
  cities: { name: "Städtevergleich Mobilität 2021", by: "Städtekonferenz Mobilität, October 2023, from the microcensus 2021", url: "https://www.stadt-zuerich.ch/content/dam/web/de/aktuell/publikationen/2023/staedtevergleich-mobilitaet-2021/staedtevergleich-mobilitaet-2021.pdf" },
  commuters: { name: "Wandel der Pendlermobilität", by: "City of Zurich, from the structural survey 2020 of the Federal Statistical Office", url: "https://www.stadt-zuerich.ch/artikel/de/statistik-und-daten/wandel-der-pendlermobilitaet-mehr-zupendelnde-mehr-oev.html" },
  census: { name: "Mikrozensus Mobilität und Verkehr 2021", by: "Federal Statistical Office and Federal Office for Spatial Development, 2023, ISBN 978-3-303-11271-7", url: "https://www.are.admin.ch/dam/de/sd-web/tyvYsyXwxXbT/mzmv-hauptbericht2021.pdf" },
} as const;
export type SourceKey = keyof typeof SOURCES;

/** Set before the first comparison was made. */
export const LARGEST_JSD = 0.05;
export const LARGEST_GAP = 0.15;

export type Comparison = {
  id: "car-length" | "workplace" | "commute-mode" | "mode-split" | "resident-split";
  name: string;
  classes: string[];
  /** Shares of the classes, adding up to 1. */
  published: number[];
  model: number[];
  /** Observations in the model. */
  n: number;
  jsd: number;
  /** Kilometres. Only where the classes are distances. */
  wasserstein: number | null;
  /** Only a test counts. What was fitted beforehand agrees by design, and context has another scope than the twin. */
  use: "test" | "fitted" | "context";
  passes: boolean;
  note: string;
  source: SourceKey;
};
export type Average = { id: "commute-minutes" | "trips"; name: string; unit: string; digits: number; published: number; model: number; passes: boolean; note: string; source: SourceKey };

const shares = (counts: readonly number[]) => { const all = counts.reduce((a, b) => a + b, 0); return counts.map((c) => (all ? c / all : 0)); };

function compare(base: Omit<Comparison, "published" | "model" | "n" | "jsd" | "wasserstein" | "passes" | "use"> & { published: number[]; counts: number[]; edges?: number[]; use?: Comparison["use"] }): Comparison {
  const { counts, edges, use = "test", ...rest } = base;
  const jsd = jensenShannon(rest.published, counts);
  return { ...rest, published: shares(rest.published), model: shares(counts), n: counts.reduce((a, b) => a + b, 0), jsd, wasserstein: edges ? wassersteinOfClasses(edges, rest.published, counts) : null, use, passes: jsd <= LARGEST_JSD };
}

/** What is published about the people who live in Zurich, next to the model's residents. Null for a city without such numbers. */
export function comparePublished(city: City, agents: readonly Agent[], router: Router): { distributions: Comparison[]; averages: Average[] } | null {
  if (city !== "ZRH") return null;
  const residents = agents.filter((a) => a.cohort !== "VISITOR");
  const legs = legsOf(residents);
  const drives = legs.filter(({ agent, trip }) => (agent.mode === "CAR" || agent.mode === "EV") && trip.links.length).map((l) => travelledKm(l, router));
  const near = drives.filter((km) => km <= 5);
  const beyond = drives.length ? 1 - near.length / drives.length : 0;

  const work = legs.filter((l) => l.trip.purpose === "WORK");
  const zones = router.network.zones;
  const quarters = PROFILES.ZRH.workShares!;
  const byQuarter = quarters.map((q) => work.filter((l) => q.zones.includes(zones[l.to[2]]!.key)).length);

  /** A ride counts as a train when most of it is on rails that are not a street. */
  const byRail = (links: readonly number[]) => { let [rail, all] = [0, 0]; for (const l of links) { const { type, lengthM } = router.link(l); all += lengthM; if (type === "RAIL") rail += lengthM; } return rail > all / 2; };
  const ways = work.map(({ agent, trip }) => (!trip.links.length || agent.mode === "WALK" ? 2 : agent.mode === "BIKE" ? 1 : agent.mode === "TRANSIT" && !byRail(trip.links) ? 0 : 3));
  const { target } = PROFILES.ZRH;
  const MAIN = ["CAR", "TRANSIT", "BIKE", "WALK"] as const;
  const split = (of: typeof legs) => { const modes = of.map(mainModeOf); return MAIN.map((m) => modes.filter((x) => x === m).length); };
  const count = (xs: readonly number[], n: number) => Array.from({ length: n }, (_, i) => xs.filter((x) => x === i).length);
  const average = (a: Omit<Average, "passes">): Average => ({ ...a, passes: Math.abs(a.model / a.published - 1) <= LARGEST_GAP });

  return {
    distributions: [
      compare({
        id: "car-length", name: "Length of car trips up to 5 km", classes: ["Up to 1 km", "1 to 3 km", "3 to 5 km"], edges: [0, 1, 3, 5], published: [5, 24, 13], counts: histogram(near, [0, 1, 3, 5]), source: "cities",
        note: `Table 4, page 17. Of the residents' car trips 59% are longer than 5 km and many of them leave the city, which the twin cannot do: there it is ${Math.round(beyond * 100)}%. So only the shorter ones are compared.`,
      }),
      compare({ id: "workplace", name: "Where residents work", classes: quarters.map((q) => q.quarter), published: quarters.map((q) => q.percent), counts: byQuarter, source: "commuters", use: "fitted", note: "People who live and work in the city. ETH Zentrum is counted to Kreis 1. This check failed at first, with 51% of the jobs in Kreis 1 (JSD 0.224). The workplaces were then fitted to it, so it is no longer a test." }),
      compare({ id: "commute-mode", name: "How residents get to work", classes: ["Tram and bus", "Bicycle", "On foot", "Train, car, other"], published: [50, 20, 12, 18], counts: count(ways, 4), source: "commuters", note: "People who live and work in the city. The last class is what the other three leave." }),
      compare({ id: "mode-split", name: "Main mode of all trips in the city", classes: ["Car", "Public transport", "Bicycle", "On foot"], published: MAIN.map((m) => target[m]!), counts: split(legsOf(agents)), source: "cities", use: "fitted", note: "Figure 21, page 19: trips that start or end in the city, whoever makes them. So visitors count here as well. 1% by other means is left out. The model is fitted to these shares, so agreement here is no evidence." }),
      compare({ id: "resident-split", name: "Main mode of residents", classes: ["Car", "Public transport", "Bicycle", "On foot"], published: [25, 25, 11, 38], counts: split(legs), source: "cities", use: "context", note: "Figure 20, page 18: all trips of residents anywhere in Switzerland. The twin only knows their trips within the city, and its modes were fitted to the figure beside this one. So this is for orientation, whatever it shows." }),
    ],
    averages: [
      average({ id: "commute-minutes", name: "Way to work", unit: "min", digits: 1, published: 29, model: mean(work.map(({ trip }) => trip.times.at(-1)! - trip.times[0]!)), source: "commuters", note: "Mean of people who live and work in the city, as they state it." }),
      average({ id: "trips", name: "Trips per person who goes out", unit: "", digits: 2, published: 2.69 / 0.834, model: legs.length / Math.max(1, residents.length), source: "cities", note: "2.69 per resident (figure 17, page 15), divided by the 83.4% of the Swiss population who leave home on a day (microcensus 2021, G3.1.1, page 17). In the twin everyone goes out." }),
    ],
  };
}
