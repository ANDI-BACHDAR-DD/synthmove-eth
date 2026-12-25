"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import type { Shape } from "@/lib/fidelity/audit";
import type { Charging } from "@/lib/mobility/siting";
import { clock } from "@/lib/mobility/types";
import { formatNumber } from "@/lib/utils";

/** The twin is the subject, in the colour of its people. What it is held against stays grey. */
export const SERIES = { model: "#12b5c6", other: "#8492ab" } as const;
const TICK = { fill: "#9aa7bb", fontSize: 12 };
const GRID = "rgb(255 255 255 / 0.08)";
const LIMIT = { stroke: "#9aa7bb", strokeWidth: 1.5, strokeDasharray: "6 4" };
const percent = (n: number) => `${formatNumber(100 * n, 1)}%`;

export const Legend = ({ model, other }: { model: string; other: string }) => (
  <ul className="flex flex-wrap gap-x-4 text-sm text-muted">
    {([[model, SERIES.model], [other, SERIES.other]] as const).map(([name, color]) => <li key={name} className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />{name}</li>)}
  </ul>
);

type Row = { name: string; color: string; value: string };
const Tip = ({ title, rows }: { title: string; rows: readonly Row[] }) => (
  <div className="rounded-lg border bg-raised px-3 py-2 text-sm shadow-glass">
    <p className="font-medium">{title}</p>
    {rows.map((r) => <p key={r.name} className="flex items-center gap-2 text-muted"><span className="size-2 rounded-sm" style={{ background: r.color }} />{r.name}<span className="num ml-auto pl-3 text-ink">{r.value}</span></p>)}
  </div>
);
function Frame({ label, height, children }: { label: string; height: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  // In a tab that is closed on a phone there is no room to measure, so the chart waits until there is.
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setShown(entry!.contentRect.width > 0));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  return <div ref={box} role="img" aria-label={label} style={{ height }}>{shown && <ResponsiveContainer width="100%" height="100%">{children as never}</ResponsiveContainer>}</div>;
}

/** Shares of the same classes side by side. */
export function ClassBars({ label, classes, model, other, names }: { label: string; classes: readonly string[]; model: readonly number[]; other: readonly number[]; names: { model: string; other: string } }) {
  const data = classes.map((name, i) => ({ name, model: model[i]!, other: other[i]! }));
  return (
    <Frame label={label} height={classes.length * 46 + 26}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="24%" accessibilityLayer={false}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${Math.round(100 * v)}%`} domain={[0, "auto"]} tickCount={4} />
        <YAxis type="category" dataKey="name" width={116} tick={TICK} tickLine={false} axisLine={false} />
        <Tooltip cursor={{ fill: "rgb(255 255 255 / 0.05)", stroke: "none" }} content={({ active, payload }) => { const d = payload?.[0]?.payload as (typeof data)[number] | undefined; return active && d ? <Tip title={d.name} rows={[{ name: names.model, color: SERIES.model, value: percent(d.model) }, { name: names.other, color: SERIES.other, value: percent(d.other) }]} /> : null; }} />
        <Bar dataKey="model" fill={SERIES.model} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
        <Bar dataKey="other" fill={SERIES.other} radius={[0, 4, 4, 0]} maxBarSize={14} isAnimationActive={false} />
      </BarChart>
    </Frame>
  );
}

/** Two histograms over the same classes as outlines, so that neither hides the other. */
export function Outlines({ label, shape, unit, digits, names, limit }: { label: string; shape: Shape; unit: string; digits: number; names: { model: string; other: string }; limit?: { at: number; name: string } }) {
  const { edges, population, reference } = shape;
  const data = edges.map((x, i) => ({ x, model: population[Math.min(i, population.length - 1)]!, other: reference[Math.min(i, reference.length - 1)]! }));
  const last = edges.length - 2;
  const title = (x: number) => { const i = Math.min(last, edges.indexOf(x)); return i === last ? `${formatNumber(edges[i]!, digits)} ${unit} and more` : `${formatNumber(edges[i]!, digits)} to ${formatNumber(edges[i + 1]!, digits)} ${unit}`; };
  return (
    <Frame label={label} height={220}>
      <ComposedChart data={data} margin={{ top: 18, right: 12, bottom: 0, left: -14 }} accessibilityLayer={false}>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="x" type="number" domain={[edges[0]!, edges.at(-1)!]} ticks={edges.filter((_, i) => i % 4 === 0)} tick={TICK} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.2)" }} tickFormatter={(v: number) => `${formatNumber(v, digits)} ${unit}`} />
        <YAxis tick={TICK} tickLine={false} axisLine={false} tickFormatter={(v: number) => `${Math.round(100 * v)}%`} tickCount={4} />
        <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.35)" }} content={({ active, payload }) => { const d = payload?.[0]?.payload as (typeof data)[number] | undefined; return active && d ? <Tip title={title(d.x)} rows={[{ name: names.model, color: SERIES.model, value: percent(d.model) }, { name: names.other, color: SERIES.other, value: percent(d.other) }]} /> : null; }} />
        {limit && <ReferenceLine x={limit.at} {...LIMIT} label={{ value: limit.name, position: "insideTopLeft", dy: -18, fill: "#e9eef6", fontSize: 12 }} />}
        <Area dataKey="other" type="stepAfter" stroke={SERIES.other} strokeWidth={2} fill={SERIES.other} fillOpacity={0.1} isAnimationActive={false} activeDot={false} />
        <Area dataKey="model" type="stepAfter" stroke={SERIES.model} strokeWidth={2} fill={SERIES.model} fillOpacity={0.1} isAnimationActive={false} activeDot={false} />
      </ComposedChart>
    </Frame>
  );
}

/** Densities on two logarithmic axes. A power law would be a straight line here. */
export function LogLog({ label, shape, names }: { label: string; shape: Shape; names: { model: string; other: string } }) {
  const { edges, population, reference } = shape;
  const data = population.map((model, i) => ({ x: Math.sqrt(edges[i]! * edges[i + 1]!), from: edges[i]!, to: edges[i + 1]!, model: model || null, other: reference[i]! || null }));
  const shown = (n: number | null) => (n === null ? "none" : `${formatNumber(100 * n, 2)}% per km`);
  return (
    <Frame label={label} height={220}>
      <LineChart data={data} margin={{ top: 18, right: 12, bottom: 0, left: -6 }} accessibilityLayer={false}>
        <CartesianGrid stroke={GRID} />
        <XAxis dataKey="x" type="number" scale="log" domain={[0.1, 10]} ticks={[0.1, 1, 10]} allowDataOverflow tick={TICK} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.2)" }} tickFormatter={(v: number) => `${v} km`} />
        <YAxis type="number" scale="log" domain={[0.001, 1]} ticks={[0.001, 0.01, 0.1, 1]} allowDataOverflow tick={TICK} tickLine={false} axisLine={false} />
        <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.35)" }} content={({ active, payload }) => { const d = payload?.[0]?.payload as (typeof data)[number] | undefined; return active && d ? <Tip title={`${formatNumber(d.from, 2)} to ${formatNumber(d.to, 2)} km`} rows={[{ name: names.model, color: SERIES.model, value: shown(d.model) }, { name: names.other, color: SERIES.other, value: shown(d.other) }]} /> : null; }} />
        <Line dataKey="other" stroke={SERIES.other} strokeWidth={2} dot={{ r: 4, fill: SERIES.other, stroke: "#0b0e15", strokeWidth: 2 }} isAnimationActive={false} />
        <Line dataKey="model" stroke={SERIES.model} strokeWidth={2} dot={{ r: 4, fill: SERIES.model, stroke: "#0b0e15", strokeWidth: 2 }} isAnimationActive={false} />
      </LineChart>
    </Frame>
  );
}

const LOAD = [["home", "At home", "#8492ab"], ["public", "Public, today", "#b4690e"], ["added", "New chargers", "#fbbf24"]] as const;
/** Power through the day, stacked by where it is drawn, over the line of the day before. */
export function LoadCurve({ before, after }: { before: Pick<Charging, "home" | "public" | "added">; after: Pick<Charging, "home" | "public" | "added"> }) {
  const step = 1440 / after.home.length;
  const data = after.home.map((home, i) => ({ minute: i * step, home, public: after.public[i]!, added: after.added[i]!, was: before.home[i]! + before.public[i]! + before.added[i]! }));
  const ticks = ticksTo(Math.max(...data.map((d) => Math.max(d.was, d.home + d.public + d.added))));
  return (
    <>
      <ul className="mb-1 flex flex-wrap gap-x-3 text-xs text-muted">
        {LOAD.map(([key, name, color]) => <li key={key} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: color }} aria-hidden />{name}</li>)}
        <li className="flex items-center gap-1.5"><span className="h-px w-3 bg-ink" aria-hidden />Before</li>
      </ul>
      <Frame label={`Charging load through the day, up to ${formatNumber(Math.max(...data.map((d) => d.home + d.public + d.added)))} kW per 1,000 electric cars`} height={150}>
        <ComposedChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 0 }} accessibilityLayer={false}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="minute" type="number" domain={[0, 1440]} ticks={[0, 360, 720, 1080, 1440]} tick={{ ...TICK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.2)" }} tickFormatter={(m: number) => (m === 1440 ? "24" : String(m / 60).padStart(2, "0"))} />
          <YAxis domain={[0, ticks.at(-1)!]} ticks={ticks} tick={{ ...TICK, fontSize: 11 }} tickLine={false} axisLine={false} width={34} tickFormatter={(v: number) => formatNumber(v)} />
          <Tooltip cursor={{ stroke: "rgb(255 255 255 / 0.35)" }} content={({ active, payload }) => { const d = payload?.[0]?.payload as (typeof data)[number] | undefined; return active && d ? <Tip title={clock(d.minute)} rows={[...LOAD.map(([key, name, color]) => ({ name, color, value: `${formatNumber(d[key])} kW` })), { name: "Before", color: "#e9eef6", value: `${formatNumber(d.was)} kW` }]} /> : null; }} />
          {LOAD.map(([key, , color]) => <Area key={key} dataKey={key} stackId="load" type="monotone" stroke="#0b0e15" strokeWidth={1} fill={color} fillOpacity={0.85} isAnimationActive={false} activeDot={false} />)}
          <Line dataKey="was" type="monotone" stroke="#e9eef6" strokeWidth={1.5} dot={false} isAnimationActive={false} activeDot={false} />
        </ComposedChart>
      </Frame>
    </>
  );
}

/** Round steps from 0 to at least the highest value. */
function ticksTo(top: number): number[] {
  const step = [5, 10, 20, 25, 50, 100, 150, 200, 250, 300, 400, 500].find((s) => s * 4 >= top) ?? 1000;
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
}

/** Speeds behind an anomaly: a line along one trip, or a dot for everyone who passed a link. */
export default function SpeedProfile({ speeds, unit, limit, scattered, label }: { speeds: readonly { minute: number; value: number }[]; unit: string; limit: { at: number; name: string } | null; scattered: boolean; label: string }) {
  const data = [...speeds];
  const ticks = ticksTo(Math.max(limit?.at ?? 0, ...data.map((d) => d.value)));
  const axes = [
    <CartesianGrid key="grid" vertical={false} stroke={GRID} />,
    <XAxis key="x" dataKey="minute" type="number" domain={["dataMin", "dataMax"]} tick={TICK} tickLine={false} axisLine={{ stroke: "rgb(255 255 255 / 0.2)" }} tickCount={4} minTickGap={24} tickFormatter={(m: number) => clock(m)} />,
    <YAxis key="y" dataKey="value" type="number" domain={[0, ticks.at(-1)!]} ticks={ticks} tick={TICK} tickLine={false} axisLine={false} width={34} tickFormatter={(v: number) => formatNumber(v)} />,
    <Tooltip key="tip" cursor={{ stroke: "rgb(255 255 255 / 0.35)" }} content={({ active, payload }) => { const d = payload?.[0]?.payload as { minute: number; value: number } | undefined; return active && d ? <Tip title={clock(d.minute)} rows={[{ name: "Speed", color: SERIES.model, value: `${formatNumber(d.value)}${unit}` }]} /> : null; }} />,
    ...(limit ? [<ReferenceLine key="limit" y={limit.at} {...LIMIT} label={{ value: limit.name, position: "insideTopRight", dy: -16, fill: "#e9eef6", fontSize: 11 }} />] : []),
  ];
  const margin = { top: 18, right: 6, bottom: 0, left: 0 };
  return (
    <Frame label={label} height={150}>
      {scattered
        ? <ScatterChart margin={margin} accessibilityLayer={false}>{axes}<Scatter data={data} isAnimationActive={false} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={2.5} fill={SERIES.model} fillOpacity={0.6} />} /></ScatterChart>
        : <LineChart data={data} margin={margin} accessibilityLayer={false}>{axes}<Line dataKey="value" stroke={SERIES.model} strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart>}
    </Frame>
  );
}
