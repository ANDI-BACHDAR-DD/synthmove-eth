"use client";

import { useSyncExternalStore } from "react";
import { socAt, type BatteryTrack } from "@/lib/mobility/battery";
import { LOW_SOC } from "@/lib/mobility/energy";
import { HourMarks } from "../day-chart";
import type { DayClock } from "./clock";
import { batteryColor } from "./crowd";

/** A battery through the day, with the charge at which its driver looks for a charger. */
export function BatteryChart({ track, clock }: { track: BatteryTrack; clock: DayClock }) {
  const { minute } = useSyncExternalStore(clock.subscribe, clock.read, clock.read);
  const soc = socAt(track, minute);
  const x = (m: number) => (m / 1440) * 100;
  const line = track.map(([m, s]) => `${x(m).toFixed(2)},${(100 - s).toFixed(2)}`).join(" ");
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between text-sm"><span className="text-muted">Battery</span><span className="num text-xl" style={{ color: batteryColor(soc) }}>{soc.toFixed(1)}%</span></figcaption>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="mt-1 h-20 w-full rounded bg-white/4" role="img" aria-label={`State of charge from ${track[0]![1].toFixed(0)}% at midnight to ${track.at(-1)![1].toFixed(0)}% at the end of the day`}>
        <line x1="0" x2="100" y1={100 - LOW_SOC} y2={100 - LOW_SOC} stroke="#f59e0b" strokeOpacity="0.7" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
        <polygon points={`0,100 ${line} 100,100`} fill="#10b981" fillOpacity="0.18" />
        <polyline points={line} fill="none" stroke="#10b981" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <line x1={x(minute)} x2={x(minute)} y1="0" y2="100" stroke="white" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <HourMarks />
      <p className="mt-1 text-xs text-muted">Dashed: {LOW_SOC}%, where the driver starts to look for a charger.</p>
    </figure>
  );
}
