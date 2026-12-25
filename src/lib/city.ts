import type { City } from "./network/types";

export const SLUGS: Record<City, string> = { ZRH: "zurich", JOG: "yogyakarta" };
export const CITY_NAMES: Record<City, string> = { ZRH: "Zurich", JOG: "Yogyakarta" };
export const cityOf = (slug: unknown): City => (slug === "yogyakarta" ? "JOG" : "ZRH");
