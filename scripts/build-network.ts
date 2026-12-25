// Joins data/network.source.json with src/lib/network/definitions.ts. Run after changing either: npm run network
import { writeFileSync } from "node:fs";
import { haversine } from "../src/lib/geo";
import { buildNetwork } from "../src/lib/network/build";
import { CITIES } from "../src/lib/network/types";

const networks = Object.fromEntries(CITIES.map((c) => [c, buildNetwork(c)]));
writeFileSync(new URL("../src/lib/network/network.json", import.meta.url), JSON.stringify(networks));
for (const n of Object.values(networks)) {
  console.log(`${n.city}: ${n.nodes.length} nodes, ${n.links.length} links, ${Math.round(n.links.reduce((s, l) => s + l.lengthM, 0) / 1000)} km, ${n.zones.length} zones`);
  for (const l of n.links) {
    const stub = Math.round(Math.max(haversine(l.line[0]!, l.line[1]!), 0));
    const crow = haversine(l.line[0]!, l.line.at(-1)!);
    if (l.lengthM / crow > 1.7 || stub > 1e9) console.log(`  ${l.code}: ${l.lengthM} m, ${(l.lengthM / crow).toFixed(2)} times the straight line`);
  }
}
