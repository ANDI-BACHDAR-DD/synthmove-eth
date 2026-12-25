"use client";

import { motion } from "framer-motion";
import { FlaskConical, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { deleteRun, saveRun } from "@/app/dashboard/actions";
import { SLUGS } from "@/lib/city";
import { toParams, type Settings } from "@/lib/mobility/settings";
import type { Summary } from "@/lib/mobility/summary";
import { MODES } from "@/lib/mobility/types";
import type { SavedRun } from "@/lib/runs";
import type { Twin } from "@/lib/twin";
import { cn, formatNumber } from "@/lib/utils";
import { LINK_STYLE, MODE_STYLE } from "../mode-style";
import { Button } from "../ui/button";
import { Field, FormMessage, Input } from "../ui/field";
import { AnimatedNumber } from "./animated-number";
import { Rows } from "./details";
import { Synthesizer, type Population } from "./synthesizer";

function SaveForm({ twin, made, onSaved }: { twin: Twin; made: Population; onSaved: (id: string) => void }) {
  const [name, setName] = useState(`ρ ${made.settings.rho.toFixed(2)}, γ ${made.settings.gamma.toFixed(2)}, ${made.settings.evSharePct}% electric`);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const saved = await saveRun({ city: twin.code, name, settings: made.settings });
    if (saved.id) onSaved(saved.id);
    else setError(saved.error ?? "The population could not be saved. Try again.");
  });
  return (
    <form action={save} className="mt-4 space-y-2 rounded-lg border p-3" noValidate>
      <Field id="run-name" label="Keep this population as">{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className="h-10 text-sm" />}</Field>
      <FormMessage>{error}</FormMessage>
      <Button type="submit" size="sm" disabled={pending} className="w-full">{pending ? "Saving" : "Save population"}</Button>
    </form>
  );
}

function SavedRuns({ twin, runs, viewing, onLeave }: { twin: Twin; runs: readonly SavedRun[]; viewing: string | null; onLeave: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const home = `/dashboard?city=${SLUGS[twin.code]}`;
  const remove = (id: string) => start(async () => {
    const { error: problem } = await deleteRun(id);
    setError(problem ?? null);
    if (!problem && twin.run.id === id) { onLeave(); router.replace(home); }
  });
  const row = (id: string, href: string, name: string, sub: string, extra?: ReactNode) => (
    <li key={id} className={cn("flex items-center rounded-lg", viewing === id && "bg-white/8")}>
      <Link prefetch={false} href={href} scroll={false} onClick={onLeave} aria-current={viewing === id ? "true" : undefined} className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-sm hover:bg-white/6"><span className="block truncate">{name}</span><span className="text-xs text-muted">{sub}</span></Link>{extra}
    </li>
  );
  return (
    <>
      <hr className="my-4" />
      <h3 className="mb-1 font-medium">Populations</h3>
      <ul className="-mx-2">
        {row(twin.run.isSample ? twin.run.id : "reference", home, "Reference population", "1,500 people, six anomalies")}
        {runs.map((r) => row(r.id, `${home}&run=${r.id}`, r.name, `${formatNumber(r.agentCount)} people`, <Button variant="ghost" size="icon" disabled={pending} aria-label={`Delete ${r.name}`} title="Delete" onClick={() => remove(r.id)}><Trash2 /></Button>))}
      </ul>
      <FormMessage>{error}</FormMessage>
    </>
  );
}

export function PopulationPanel({ twin, runs, made, settings, summary, onMade, onLab }: { twin: Twin; runs: readonly SavedRun[]; made: Population | null; settings: Settings; summary: Summary; onMade: (made: Population | null) => void; /** Null until the people have arrived. */ onLab: (() => void) | null }) {
  const [making, setMaking] = useState(false);
  const router = useRouter();
  if (making) return <Synthesizer city={twin.code} start={settings} onClose={() => setMaking(false)} onMade={(m) => { onMade(m); setMaking(false); }} />;

  const modes = MODES.filter((m) => summary.split[m] > 0);
  const before = made && twin.run.summary;
  const metrics = made ? null : twin.run.metrics;
  /** A figure, and next to it what it was in the population this one came from. */
  const figure = (read: (s: Summary) => number, unit: string, digits = 0) => (
    <>{formatNumber(read(summary), digits)}{unit}{before && <span className="block text-xs text-muted">before {formatNumber(read(before), digits)}{unit}</span>}</>
  );
  const params = toParams(twin.code, settings);
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-lg">{made ? "New population" : twin.run.name}</h2>
        <Button size="sm" onClick={() => setMaking(true)} className="shrink-0">Synthesize</Button>
      </div>
      <p className="num mt-2 text-5xl"><AnimatedNumber value={settings.agents} /></p>
      <p className="mt-1 text-sm text-muted">synthetic people, {formatNumber(summary.trips)} trips in one day{made && `, made in ${formatNumber(made.milliseconds)} ms`}</p>
      {made && (
        <>
          <SaveForm twin={twin} made={made} onSaved={(id) => router.push(`/dashboard?city=${SLUGS[twin.code]}&run=${id}`, { scroll: false })} />
          <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => onMade(null)}>Go back without saving</Button>
        </>
      )}

      <Button variant="outline" size="sm" disabled={!onLab} onClick={() => onLab?.()} className="mt-4 w-full"><FlaskConical />Open the fidelity lab</Button>
      {metrics && (
        <div className="mt-3"><Rows rows={[
          ["Published checks passed", metrics.publishedTests ? `${metrics.publishedPassed} of ${metrics.publishedTests}` : "none"], ["Re-identification safety", `${formatNumber(100 * (metrics.privacySafety ?? 0), 1)}%`],
        ]} /></div>
      )}

      <div className="mt-5 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {modes.map((m) => <motion.span key={m} initial={false} animate={{ width: `${summary.split[m] * 100}%` }} style={{ background: MODE_STYLE[m].color }} />)}
      </div>
      <table className="mt-3 w-full text-sm">
        <caption className="sr-only">Trips by mode</caption>
        <thead><tr className="text-left text-muted"><th className="font-normal">Mode</th><th className="text-right font-normal">Trips</th><th className="text-right font-normal">Distance</th></tr></thead>
        <tbody>{modes.map((m) => (
          <tr key={m}><th scope="row" className="py-1 text-left font-normal"><span className="mr-2 inline-block size-2 rounded-full" style={{ background: MODE_STYLE[m].color }} />{MODE_STYLE[m].name}</th><td className="num text-right">{formatNumber(summary.split[m] * 100, 1)}%</td><td className="num text-right">{formatNumber(summary.km[m])} km</td></tr>
        ))}</tbody>
      </table>

      <hr className="my-4" />
      <Rows rows={[
        ["Way to work or study", figure((s) => s.meanCommuteMinutes, " min", 1)], ["Radius of gyration", figure((s) => s.meanGyrationKm, " km", 2)], ["CO₂ of all trips", figure((s) => s.co2Kg, " kg")],
        ["Electric cars", figure((s) => s.evs, "")], ["Energy driven", figure((s) => s.evKwh, " kWh")], ["Energy charged", figure((s) => s.chargedKwh, " kWh")],
      ]} />
      <hr className="my-4" />
      <h3 className="mb-2 font-medium">Model settings</h3>
      <Rows rows={[["Exploration ρ", params.rho.toFixed(2)], ["Return exponent γ", params.gamma.toFixed(2)], ["Electric share of cars", `${settings.evSharePct}%`], ["Visitors", `${settings.visitorSharePct}%`], ["Seed", <span key="seed" className="break-all">{settings.seed}</span>]]} />
      <SavedRuns twin={twin} runs={runs} viewing={made ? null : twin.run.id} onLeave={() => onMade(null)} />
      <hr className="my-4" />
      <h3 className="mb-2 font-medium">Lines on the map</h3>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
        {Object.values(LINK_STYLE).map((s) => <li key={s.name} className="flex items-center gap-2"><span className="h-0.5 w-4" style={{ background: s.color }} />{s.name}</li>)}
      </ul>
    </>
  );
}
