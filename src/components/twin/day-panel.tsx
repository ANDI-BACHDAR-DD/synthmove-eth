"use client";

import { Pause, Play } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";
import { LOW_SOC } from "@/lib/mobility/energy";
import type { Summary } from "@/lib/mobility/summary";
import { clock as time } from "@/lib/mobility/types";
import { DayChart, HourMarks } from "../day-chart";
import { Button } from "../ui/button";
import { Segments } from "../ui/segments";
import { SPEEDS, type DayClock } from "./clock";
import type { Crowd } from "./crowd";

const PACE = { 1: "one minute per second", 10: "ten minutes per second", 60: "one hour per second" } as const;

/** The day as one line: play, the hour, and everyone who is on their way. */
export function DayPanel({ clock, crowd, summary, status }: { clock: DayClock; crowd: Crowd | null; summary: Summary; status: "loading" | "failed" | "ready" }) {
  const { minute, playing, speed } = useSyncExternalStore(clock.subscribe, clock.read, clock.read);
  const now = useMemo(() => (crowd ? { moving: crowd.heads(minute, "mode").length, low: crowd.lowBatteries(minute) } : null), [crowd, minute]);
  return (
    <div className="flex h-full flex-col gap-x-6 gap-y-4 lg:flex-row lg:items-center">
      <div className="flex shrink-0 items-center gap-4">
        <Button size="icon" className="size-12 shrink-0 rounded-full" disabled={!crowd} onClick={() => (playing ? clock.pause() : clock.play())} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause /> : <Play className="translate-x-px" />}</Button>
        <div>
          <p className="num text-3xl leading-none">{time(minute)}</p>
          <p className="mt-1.5 text-xs text-muted" role={status === "ready" ? undefined : "status"}>
            {now ? <><span className="num text-ink">{now.moving}</span> on their way, <span className="num text-ink">{now.low}</span> of {summary.evs} cars below {LOW_SOC}%</> : status === "failed" ? "The people could not be loaded." : "Loading the people"}
          </p>
        </div>
      </div>
      <div className="flex min-h-24 flex-1 flex-col lg:h-full lg:min-h-0"><DayChart moving={summary.moving} minute={minute} onMinute={(m) => clock.jump(m)} className="flex-1" /><HourMarks /></div>
      <Segments label="Speed" value={speed} onChange={(s) => clock.setSpeed(s)} options={SPEEDS.map((s) => ({ value: s, name: `${s}×`, hint: PACE[s] }))} className="shrink-0" />
    </div>
  );
}
