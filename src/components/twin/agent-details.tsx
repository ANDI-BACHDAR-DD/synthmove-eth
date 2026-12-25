"use client";

import { clock as time, type Cohort, type Purpose } from "@/lib/mobility/types";
import type { TwinZone } from "@/lib/twin";
import { formatNumber } from "@/lib/utils";
import { MODE_STYLE } from "../mode-style";
import { BatteryChart } from "./battery-chart";
import type { DayClock } from "./clock";
import type { Crowd } from "./crowd";

const COHORT: Record<Cohort, string> = { COMMUTER: "Commuter", STUDENT: "Student", VISITOR: "Visitor" };
const DOING: Record<Purpose, string> = { WORK: "At work", STUDY: "Studying", LEISURE: "Out", HOME: "Home" };

/** One synthetic person: who, how, where and when, and the battery if there is one. */
export function AgentDetails({ crowd, index, zones, clock }: { crowd: Crowd; index: number; zones: readonly TwinZone[]; clock: DayClock }) {
  const agent = crowd.agents[index]!;
  const track = crowd.batteries[index];
  const { trips, stops, charges } = agent;
  return (
    <>
      <h3 className="num text-lg">{agent.id}</h3>
      <p className="mt-1 text-sm text-muted">{COHORT[agent.cohort]}, <span style={{ color: MODE_STYLE[agent.mode].color }}>{MODE_STYLE[agent.mode].name.toLowerCase()}</span>{agent.ev && `, ${agent.ev.kwh} kWh battery`}</p>
      <ol className="mt-3 ml-1 text-sm">
        {stops.map((stop, i) => {
          const [from, until] = [trips[i - 1]?.times.at(-1), trips[i]?.times[0]];
          const charge = charges?.find((c) => c.stop === i);
          return (
            <li key={i} className="relative grid grid-cols-[6.2rem_1fr] gap-x-2 border-l border-edge pb-2.5 pl-3 last:border-transparent last:pb-0">
              <span className="absolute top-1.5 -left-[4.5px] size-2 rounded-full bg-ink" aria-hidden />
              <button type="button" className="num text-left text-muted hover:text-flow" title="Go to this moment" onClick={() => clock.jump(from ?? until! - 1)}>{from === undefined ? `until ${time(until!)}` : until === undefined ? `from ${time(from)}` : `${time(from)}–${time(until)}`}</button>
              <span>{zones[stop[2]]!.name}<span className="block text-muted">{i === 0 ? "Home" : DOING[trips[i - 1]!.purpose]}{charge && `, charged ${formatNumber(charge.kwh, 1)} kWh`}</span></span>
            </li>
          );
        })}
      </ol>
      {track && <div className="mt-4"><BatteryChart track={track} clock={clock} /></div>}
    </>
  );
}
