// Fits the constants of the mode choice so that the default population of each city reaches its target shares.
import { NETWORKS } from "../src/lib/network";
import { CITIES } from "../src/lib/network/types";
import { createGenerator, generatePopulation } from "../src/lib/mobility/population";
import { PROFILES, type Choice } from "../src/lib/mobility/profiles";

for (const city of CITIES) {
  const profile = structuredClone(PROFILES[city]);
  const params = { city, ...profile.defaults, agents: 4000, seed: `calibration-${city}` };
  const choices = Object.keys(profile.target) as Choice[];
  let shares: Partial<Record<Choice, number>> = {};
  for (let round = 0; round < 40; round++) {
    const agents = generatePopulation(NETWORKS[city], params, createGenerator(NETWORKS[city], profile));
    shares = Object.fromEntries(choices.map((c) => [c, agents.filter((a) => (a.mode === "EV" ? "CAR" : a.mode) === c).length / agents.length]));
    for (const c of choices) profile.constants[c]! += 0.8 * Math.log(profile.target[c]! / Math.max(1e-4, shares[c]!));
    const base = profile.constants.TRANSIT!;
    for (const c of choices) profile.constants[c]! -= base;
  }
  console.log(city, "constants:", Object.fromEntries(choices.map((c) => [c, Number(profile.constants[c]!.toFixed(2))])), "shares:", Object.fromEntries(choices.map((c) => [c, Number(shares[c]!.toFixed(3))])));
}
