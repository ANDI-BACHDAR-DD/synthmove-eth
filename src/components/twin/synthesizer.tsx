"use client";

import { Dices, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { settingsSchema, type Settings } from "@/lib/mobility/settings";
import { explorationProbability } from "@/lib/mobility/population";
import type { City } from "@/lib/network/types";
import { formatNumber } from "@/lib/utils";
import { Button } from "../ui/button";
import { Field, FormMessage, Input } from "../ui/field";
import { Slider } from "../ui/slider";
import type { Made } from "./synthesizer.worker";
import { synthesizeInWorker } from "./use-people";

export type Population = Made & { settings: Settings };

const percent = (n: number) => `${n}%`;
const newSeed = () => Math.random().toString(36).slice(2, 10);

export function Synthesizer({ city, start, onMade, onClose }: { city: City; start: Settings; onMade: (made: Population) => void; onClose: () => void }) {
  const [settings, setSettings] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<Settings>) => setSettings({ ...settings, ...change });
  const chance = (known: number) => formatNumber(100 * explorationProbability(settings.rho, settings.gamma, known));

  const submit = async () => {
    const parsed = settingsSchema.safeParse(settings);
    if (!parsed.success) { setError(parsed.error.issues[0]!.message); return; }
    setError(null);
    setBusy(true);
    try {
      onMade({ ...(await synthesizeInWorker({ city, settings: parsed.data })), settings: parsed.data });
    } catch {
      setError("The population could not be made in this browser. Reload the page and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form action={() => void submit()} className="space-y-4" noValidate>
      <div className="flex items-center justify-between"><h2 className="text-lg">New population</h2><Button variant="ghost" size="sm" onClick={onClose} type="button">Cancel</Button></div>
      <Slider label="People" hint="From 100 to 2,500." value={settings.agents} min={100} max={2500} step={50} format={(n) => formatNumber(n)} onChange={(agents) => set({ agents })} />
      <Slider label="Exploration ρ" hint={`Someone who knows 3 places goes somewhere new with ${chance(3)}% probability.`} value={settings.rho} min={0.1} max={0.9} step={0.01} format={(n) => n.toFixed(2)} onChange={(rho) => set({ rho })} />
      <Slider label="Return exponent γ" hint={`With 10 known places, that falls to ${chance(10)}%.`} value={settings.gamma} min={0.1} max={0.9} step={0.01} format={(n) => n.toFixed(2)} onChange={(gamma) => set({ gamma })} />
      <Slider label="Electric share of cars" hint="Among those who drive a car." value={settings.evSharePct} min={10} max={80} step={1} format={percent} onChange={(evSharePct) => set({ evSharePct })} />
      <Slider label="Visitors" hint={`The other ${100 - settings.visitorSharePct}% commute to work or study.`} value={settings.visitorSharePct} min={0} max={60} step={1} format={percent} onChange={(visitorSharePct) => set({ visitorSharePct })} />
      <Field id="seed" label="Seed" hint="The same seed and settings always give the same people.">
        {(p) => <div className="flex gap-2"><Input {...p} value={settings.seed} onChange={(e) => set({ seed: e.target.value })} maxLength={40} autoComplete="off" spellCheck={false} className="num text-sm" /><Button type="button" variant="outline" size="icon" className="size-11" aria-label="Draw a new seed" title="Draw a new seed" onClick={() => set({ seed: newSeed() })}><Dices /></Button></div>}
      </Field>
      <FormMessage>{error}</FormMessage>
      <Button type="submit" disabled={busy} className="sticky bottom-0 w-full shadow-[0_0_0_10px_var(--color-obsidian)]">{busy ? <><LoaderCircle className="animate-spin" aria-hidden />Synthesizing</> : "Synthesize population"}</Button>
    </form>
  );
}
