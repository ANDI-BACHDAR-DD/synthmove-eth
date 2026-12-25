"use client";

import dynamic from "next/dynamic";
import { MOST_SITES, NEW_KW, REACHES, type SitingPlan } from "@/lib/mobility/siting";
import { formatNumber } from "@/lib/utils";
import { Segments } from "../ui/segments";
import { Slider } from "../ui/slider";
import { AnimatedNumber } from "./animated-number";
import { Rows } from "./details";

const LoadCurve = dynamic(() => import("../lab/charts").then((m) => m.LoadCurve), { ssr: false, loading: () => <div className="h-[176px]" /> });

export type Siting = { sites: number; reachM: (typeof REACHES)[number]; night: boolean };
const percent = (part: number, all: number) => (all > 0 ? (100 * part) / all : 0);
const peak = (c: SitingPlan["before"]) => { const all = c.home.map((h, i) => h + c.public[i]! + c.added[i]!); const top = Math.max(...all); return { kw: top, at: all.indexOf(top) * 15 }; };
const hour = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function ChargePanel({ siting, onSiting, plan, onSite }: { siting: Siting; onSiting: (s: Siting) => void; plan: SitingPlan | null; onSite: (index: number) => void }) {
  const set = (change: Partial<Siting>) => onSiting({ ...siting, ...change });
  return (
    <>
      <h2 className="text-xl">Where should chargers go?</h2>
      <p className="mt-1.5 text-sm text-muted">Fast chargers of {NEW_KW} kW, each where it reaches the most parked cars that run low and find nothing.</p>
      <div className="mt-5 space-y-4">
        <Slider label="New chargers" hint={`From 1 to ${MOST_SITES}, the most useful first.`} value={siting.sites} min={1} max={MOST_SITES} step={1} format={(n) => String(n)} onChange={(sites) => set({ sites })} />
        <div><p className="mb-1.5 text-sm font-medium">Drivers walk up to</p><Segments label="Reach" value={siting.reachM} onChange={(reachM) => set({ reachM })} options={REACHES.map((r) => ({ value: r, name: `${r} m` }))} /></div>
        <label className="flex cursor-pointer items-start gap-2.5 text-sm"><input type="checkbox" checked={siting.night} onChange={(e) => set({ night: e.target.checked })} className="mt-1 size-4 accent-charge" /><span>Charge at home after 23:00<span className="block text-xs text-muted">Moves the evening load into the night.</span></span></label>
      </div>
      {plan ? plan.before.cars === 0 ? <p className="mt-5 text-sm text-muted">Nobody in this population drives an electric car.</p> : (
        <>
          <hr className="my-5" />
          <p className="num flex items-baseline gap-1 text-5xl"><AnimatedNumber value={percent(plan.after.served, plan.after.needs)} /><span className="text-3xl">%</span></p>
          <p className="mt-1.5 text-sm text-muted">of cars parked on a low battery find a charger, before {formatNumber(percent(plan.before.served, plan.before.needs))}%.</p>
          <div className="mt-4"><Rows rows={[
            ["Missing need covered", `${formatNumber(percent(plan.covered, plan.total))}%`],
            ["Days below 20%", `${formatNumber(100 * plan.before.anxiousDays, 1)} → ${formatNumber(100 * plan.after.anxiousDays, 1)}%`],
            ["Range anxiety", plan.before.anxiousDays > 0 ? `−${formatNumber(100 * (1 - plan.after.anxiousDays / plan.before.anxiousDays))}%` : "none before"],
            ["Peak load", `${formatNumber(peak(plan.before).kw)} → ${formatNumber(peak(plan.after).kw)} kW`], ["At", `${hour(peak(plan.before).at)} → ${hour(peak(plan.after).at)}`],
          ]} /></div>
          <h3 className="mt-5 font-medium">Load through the day</h3>
          <p className="mb-2 text-xs text-muted">kW per 1,000 electric cars</p>
          <LoadCurve before={plan.before} after={plan.after} />
          <h3 className="mt-5 mb-1 font-medium">Chosen places</h3>
          <ol className="-mx-2">
            {plan.sites.map((s, i) => (
              <li key={s.name + s.at.join()}><button type="button" onClick={() => onSite(i)} className="flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left text-sm hover:bg-white/6"><span className="num grid size-6 shrink-0 place-items-center rounded-full bg-charge text-xs font-semibold text-obsidian">{i + 1}</span><span className="min-w-0 flex-1 truncate">{s.name}</span><span className="num text-muted">{formatNumber(percent(s.gain, plan.total))}%</span></button></li>
            ))}
          </ol>
          {plan.sites.length < siting.sites && <p className="mt-2 text-sm text-muted">{plan.sites.length} are enough: they reach everyone who is missing one.</p>}
          <p className="mt-4 text-xs text-muted">Averaged over 60 days of {formatNumber(plan.before.cars)} electric cars. A greedy choice, which always covers at least 63% of what the best one could.</p>
        </>
      ) : <p role="status" className="mt-5 text-sm text-muted">Loading the people</p>}
    </>
  );
}
