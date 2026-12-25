import { z } from "zod";
import type { City } from "../network/types";
import { PROFILES } from "./profiles";
import type { PopulationParams } from "./types";

const twoDigits = (n: number) => Math.round(n * 100) / 100;

/** What can be set in the generator. The browser and the server check with the same rules, and the same settings give the same people in both. */
export const settingsSchema = z.object({
  agents: z.number().int().min(100, "At least 100 people.").max(2500, "At most 2,500 people."),
  rho: z.number().min(0.1).max(0.9).transform(twoDigits),
  gamma: z.number().min(0.1).max(0.9).transform(twoDigits),
  evSharePct: z.number().int().min(10).max(80),
  visitorSharePct: z.number().int().min(0).max(60),
  seed: z.string().trim().regex(/^[A-Za-z0-9-]{1,40}$/, "Use up to 40 letters, digits and hyphens."),
});
export type Settings = z.infer<typeof settingsSchema>;

export const toParams = (city: City, s: Settings): PopulationParams => ({ city, seed: s.seed, agents: s.agents, rho: s.rho, gamma: s.gamma, evShare: s.evSharePct / 100, visitorShare: s.visitorSharePct / 100 });

export function defaultSettings(city: City): Settings {
  const { evShare, visitorShare, ...rest } = PROFILES[city].defaults;
  return { ...rest, evSharePct: Math.round(evShare * 100), visitorSharePct: Math.round(visitorShare * 100) };
}
