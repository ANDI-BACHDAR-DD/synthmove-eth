import { batteryTrack, socAt, type BatteryTrack } from "@/lib/mobility/battery";
import { LOW_SOC } from "@/lib/mobility/energy";
import { hourlyFlows, type Flow } from "@/lib/mobility/flows";
import { Router } from "@/lib/mobility/graph";
import { Playback, type TripPath } from "@/lib/mobility/position";
import { PROFILES } from "@/lib/mobility/profiles";
import type { Agent, Mode } from "@/lib/mobility/types";
import type { LngLat } from "@/lib/geo";
import { NETWORKS } from "@/lib/network";
import type { City } from "@/lib/network/types";
import { MODE_STYLE } from "../mode-style";
import type { ColorBy } from "./selection";

type Rgb = [number, number, number];
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const MODE_RGB = Object.fromEntries(Object.entries(MODE_STYLE).map(([m, s]) => [m, rgb(s.color)])) as Record<Mode, Rgb>;
const NO_BATTERY: Rgb = [92, 104, 128];

export const batteryColor = (soc: number) => (soc < 20 ? "#f43f5e" : soc < LOW_SOC ? "#f59e0b" : "#10b981");

/** Someone on their way: where, and in which colour. */
export type Head = { agent: number; at: LngLat; color: Rgb };

/** Trips that leave in the same half hour. Trails outside of their time would still cost the graphics card a full drawing. */
export type Wave = { id: number; until: number; paths: TripPath[] };
const WAVE_MINUTES = 30;

/** A population made ready to be played: everything that has to be worked out once. */
export class Crowd {
  readonly paths: TripPath[];
  readonly waves: Wave[];
  readonly flows: Flow[][];
  readonly batteries: (BatteryTrack | null)[];
  readonly #play: Playback;
  readonly #index: Map<string, number>;

  constructor(readonly city: City, readonly agents: readonly Agent[]) {
    const network = NETWORKS[city];
    const router = new Router(network, PROFILES[city]);
    this.#play = new Playback(network.links);
    this.paths = this.#play.paths(agents);
    this.waves = Array.from({ length: 1440 / WAVE_MINUTES }, (_, id) => {
      const paths = this.paths.filter((p) => Math.floor(p.times[0]! / WAVE_MINUTES) === id);
      return { id, paths, until: paths.reduce((t, p) => Math.max(t, p.times.at(-1)!), 0) };
    });
    this.flows = hourlyFlows(agents);
    this.batteries = agents.map((a) => batteryTrack(a, router));
    this.#index = new Map(agents.map((a, i) => [a.id, i]));
  }

  indexOf = (id: string) => this.#index.get(id) ?? -1;
  at = (agent: number, minute: number) => this.#play.at(this.agents[agent]!, minute);

  colorOf(agent: number, mode: Mode, minute: number, by: ColorBy): Rgb {
    if (by === "mode") return MODE_RGB[mode];
    const track = this.batteries[agent];
    return track ? rgb(batteryColor(socAt(track, minute))) : NO_BATTERY;
  }

  /** The waves with someone on their way, or whose trail has not faded yet. */
  wavesAt = (minute: number, trail: number) => this.waves.filter((w) => w.id * WAVE_MINUTES <= minute && w.until + trail >= minute);

  /** Everyone who is on their way at this minute. */
  heads(minute: number, by: ColorBy): Head[] {
    const out: Head[] = [];
    this.agents.forEach((agent, i) => {
      if (minute < agent.trips[0]!.times[0]! || minute > agent.trips.at(-1)!.times.at(-1)!) return;
      const here = this.#play.at(agent, minute);
      if (here.moving) out.push({ agent: i, at: here.at, color: this.colorOf(i, agent.trips[here.trip]!.links.length ? agent.mode : "WALK", minute, by) });
    });
    return out;
  }

  /** Electric cars below the charge at which their drivers look for a charger. */
  lowBatteries = (minute: number) => this.batteries.reduce((n, t) => n + (t && socAt(t, minute) < LOW_SOC ? 1 : 0), 0);
}
