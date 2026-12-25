// Fits what is assumed to what is published: the pull of the workplaces to the shares of the quarters, then the constants of the mode
// choice to the shares of the trips by main mode, of everyone in the city. Prints both, to be copied into src/lib/mobility/profiles.ts.
import { NETWORKS } from "../src/lib/network";
import { CITIES } from "../src/lib/network/types";
import { createGenerator, generatePopulation } from "../src/lib/mobility/population";
import { tripShares } from "../src/lib/fidelity/measures";
import { PROFILES, type Choice } from "../src/lib/mobility/profiles";

for (const city of CITIES) {
  const profile = structuredClone(PROFILES[city]);
  const { zones } = NETWORKS[city];
  const params = { city, ...profile.defaults, agents: 6000, seed: `calibration-${city}` };
  const choices = Object.keys(profile.target) as Choice[];
  if (profile.workShares) profile.jobs = Object.fromEntries(profile.workShares.flatMap((q) => q.zones.map((key) => [key, zones.find((z) => z.key === key)!.weight])));
  let shares: Partial<Record<Choice, number>> = {};
  let work: number[] = [];
  for (let round = 0; round < 40; round++) {
    const agents = generatePopulation(NETWORKS[city], params, createGenerator(NETWORKS[city], profile));
    if (profile.workShares) {
      const places = agents.filter((a) => a.trips[0]!.purpose === "WORK").map((a) => zones[a.stops[1]![2]]!.key);
      work = profile.workShares.map((q) => places.filter((p) => q.zones.includes(p)).length / places.length);
      profile.workShares.forEach((q, i) => q.zones.forEach((key) => { profile.jobs![key]! *= (q.percent / 100 / work[i]!) ** 0.8; }));
    }
    const split = tripShares(agents, choices);
    shares = Object.fromEntries(choices.map((c, i) => [c, split[i]!]));
    for (const c of choices) profile.constants[c]! += 0.8 * Math.log(profile.target[c]! / Math.max(1e-4, shares[c]!));
    const base = profile.constants.TRANSIT!;
    for (const c of choices) profile.constants[c]! -= base;
  }
  console.log(city, "constants:", JSON.stringify(Object.fromEntries(choices.map((c) => [c, Number(profile.constants[c]!.toFixed(2))]))), "shares:", JSON.stringify(Object.fromEntries(choices.map((c) => [c, Number(shares[c]!.toFixed(3))]))));
  if (profile.jobs) console.log(city, "jobs:", JSON.stringify(Object.fromEntries(Object.entries(profile.jobs).map(([k, v]) => [k, Number(v.toFixed(2))]))), "shares:", JSON.stringify(work.map((w) => Number(w.toFixed(3)))));
}
