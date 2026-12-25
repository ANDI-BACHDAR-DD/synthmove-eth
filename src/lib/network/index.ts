import data from "./network.json";
import type { City, CityNetwork } from "./types";

/** Built by `npm run network`. A test checks that it is what the sources and definitions give. */
export const NETWORKS = data as unknown as Record<City, CityNetwork>;
