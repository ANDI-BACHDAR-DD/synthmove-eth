"use client";

import { MODES, clock, type Mode } from "@/lib/mobility/types";
import { MODE_STYLE } from "./mode-style";

/** People on their way through the day, stacked by mode, with the time as a slider over the whole chart. */
export function DayChart({ moving, minute, onMinute, className }: { moving: Record<Mode, number[]>; minute: number; onMinute: (minute: number) => void; className?: string }) {
  const bins = moving.WALK.length;
  const totals = Array.from({ length: bins }, (_, i) => MODES.reduce((s, m) => s + moving[m][i]!, 0));
  const top = Math.max(...totals) * 1.06;
  const layers = MODES.filter((m) => moving[m].some(Boolean)).reduce<{ mode: Mode; base: number[]; line: number[] }[]>((done, mode) => {
    const base = done.at(-1)?.line ?? totals.map(() => 0);
    return [...done, { mode, base, line: base.map((b, i) => b + moving[mode][i]!) }];
  }, []);
  const x = (i: number) => ((i + 0.5) / bins) * 100;
  const y = (v: number) => (100 - (v / top) * 100).toFixed(2);
  const bin = Math.min(bins - 1, Math.floor((minute / 1440) * bins));
  return (
    <div className={className}>
      <div className="relative h-full">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          {[25, 50, 75].map((v) => <line key={v} x1={v} x2={v} y1="0" y2="100" stroke="white" strokeOpacity="0.09" vectorEffect="non-scaling-stroke" />)}
          {layers.map(({ mode, base, line }) => (
            <polygon key={mode} fill={MODE_STYLE[mode].color} fillOpacity="0.72" points={[...line.map((v, i) => `${x(i)},${y(v)}`), ...base.map((v, i) => `${x(i)},${y(v)}`).reverse()].join(" ")} />
          ))}
          <line x1={(minute / 1440) * 100} x2={(minute / 1440) * 100} y1="0" y2="100" stroke="white" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        </svg>
        <input type="range" min={0} max={1439} step={1} value={Math.round(minute)} onChange={(e) => onMinute(Number(e.target.value))}
          aria-label="Time of day" aria-valuetext={`${clock(minute)}, ${totals[bin]} people on their way`} className="day-range absolute inset-0 size-full rounded" />
      </div>
    </div>
  );
}

export const HourMarks = () => (
  <div className="num mt-1 flex justify-between text-[11px] text-muted" aria-hidden>{["00:00", "06:00", "12:00", "18:00", "24:00"].map((t) => <span key={t}>{t}</span>)}</div>
);
