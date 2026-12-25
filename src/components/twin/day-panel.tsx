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
import type { ColorBy, Layers } from "./selection";

const PACE = { 1: "one minute per second", 10: "ten minutes per second", 60: "one hour per second" } as const;
const LAYERS = [["people", "People"], ["flows", "Flows"], ["links", "Network"], ["zones", "Zones"], ["chargers", "Chargers"], ["anomalies", "Anomalies"]] as const;

export function DayPanel({ clock, crowd, summary, status, layers, onLayers, colorBy, onColorBy }: { clock: DayClock; crowd: Crowd | null; summary: Summary; status: "loading" | "failed" | "ready"; layers: Layers; onLayers: (l: Layers) => void; colorBy: ColorBy; onColorBy: (c: ColorBy) => void }) {
  const { minute, playing, speed } = useSyncExternalStore(clock.subscribe, clock.read, clock.read);
  const now = useMemo(() => (crowd ? { moving: crowd.heads(minute, "mode").length, low: crowd.lowBatteries(minute) } : null), [crowd, minute]);
  return (
    <div className="flex h-full flex-col gap-x-6 gap-y-4 lg:flex-row lg:items-stretch">
      <div className="flex shrink-0 flex-col justify-center gap-2 lg:w-[18.500rem]">
        <div className="flex items-center gap-3">
          <Button size="icon" className="size-11 shrink-0 rounded-full" disabled={!crowd} onClick={() => (playing ? clock.pause() : clock.play())} aria-label={playing ? "Pause" : "Play"}>{playing ? <Pause /> : <Play />}</Button>
          <p className="num w-[5ch] text-3xl">{time(minute)}</p>
          <Segments label="Speed" value={speed} onChange={(s) => clock.setSpeed(s)} options={SPEEDS.map((s) => ({ value: s, name: `${s}×`, hint: PACE[s] }))} className="ml-auto" />
        </div>
        <p className="min-h-10 text-sm text-muted" role={status === "ready" ? undefined : "status"}>
          {now ? <><span className="num text-ink">{now.moving}</span> on their way. <span className="num text-ink">{now.low}</span> of {summary.evs} electric cars below {LOW_SOC}%.</> : status === "failed" ? "The people could not be loaded." : "Loading the people"}
        </p>
      </div>
      <div className="flex min-h-24 flex-1 flex-col"><DayChart moving={summary.moving} minute={minute} onMinute={(m) => clock.jump(m)} className="flex-1" /><HourMarks /></div>
      <div className="flex shrink-0 flex-col justify-center gap-2 lg:w-[19rem]">
        <fieldset className="grid grid-cols-3 gap-x-3 text-sm">
          <legend className="sr-only">Map layers</legend>
          {LAYERS.map(([key, name]) => (
            <label key={key} className="flex min-h-7 cursor-pointer items-center gap-2"><input type="checkbox" checked={layers[key]} onChange={(e) => onLayers({ ...layers, [key]: e.target.checked })} className="size-4 accent-flow" />{name}</label>
          ))}
        </fieldset>
        <div className="flex items-center gap-3 text-sm"><span className="text-muted">Colour people by</span><Segments label="Colour people by" value={colorBy} onChange={onColorBy} options={[{ value: "mode", name: "Mode" }, { value: "battery", name: "Battery" }]} className="flex-1" /></div>
      </div>
    </div>
  );
}
