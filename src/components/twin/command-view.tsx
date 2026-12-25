"use client";

import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { CITY_NAMES, SLUGS } from "@/lib/city";
import { clock, MODES } from "@/lib/mobility/types";
import { CITIES } from "@/lib/network/types";
import type { Twin } from "@/lib/twin";
import { cn, formatNumber } from "@/lib/utils";
import { DayChart, HourMarks } from "../day-chart";
import { Logo } from "../logo";
import { LINK_STYLE, MODE_STYLE } from "../mode-style";
import { SignOut } from "../sign-out";
import { Button } from "../ui/button";
import { AnimatedNumber } from "./animated-number";
import { ANOMALY_NAMES, AnomalyDetails, LinkDetails, Rows, ZoneDetails } from "./details";
import { Plan } from "./plan";
import type { Layers, Selection } from "./selection";

const TwinMap = dynamic(() => import("./twin-map"), { ssr: false });
const SPRING = { type: "spring", stiffness: 320, damping: 28 } as const;
const SEVERITY = { CRITICAL: { name: "Critical", color: "var(--color-alert)" }, HIGH: { name: "High", color: "var(--color-charge)" }, MEDIUM: { name: "Medium", color: "var(--color-muted)" } } as const;
const TABS = { city: "Population", anomalies: "Anomalies", day: "Day" } as const;
type Tab = keyof typeof TABS;

let webgl: boolean | undefined;
const canDraw = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

/** A panel floats beside the map on a desk, and is one tab of the sheet at the bottom on a phone. */
const Panel = ({ name, open, className, children }: { name: string; open: boolean; className: string; children: ReactNode }) => (
  <section aria-label={name} className={cn("quiet-scroll overflow-y-auto px-4 pb-5 lg:glass lg:pointer-events-auto lg:absolute lg:rounded-xl lg:p-5", !open && "max-lg:hidden", className)}>{children}</section>
);

export function CommandView({ twin, person }: { twin: Twin; person: { name: string; isDemo: boolean } }) {
  const [selection, setSelection] = useState<Selection>(null);
  const [layers, setLayers] = useState<Layers>({ links: true, zones: true, chargers: true, anomalies: true });
  const [minute, setMinute] = useState(465);
  const [tab, setTab] = useState<Tab>("city");
  const drawable = useSyncExternalStore<boolean | null>(never, canDraw, () => null);
  const { run } = twin;
  const { summary } = run;
  const bin = Math.floor(minute / 15);
  const onTheWay = MODES.reduce((s, m) => s + summary.moving[m][bin]!, 0);
  const modes = MODES.filter((m) => summary.split[m] > 0);

  const link = selection?.kind === "link" ? twin.links.find((l) => l.code === selection.key) : undefined;
  const zone = selection?.kind === "zone" ? twin.zones.find((z) => z.code === selection.key) : undefined;
  const pick = (s: Selection) => {
    setSelection(s);
    if (s) setTab("anomalies");
  };

  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <main className="relative h-dvh overflow-hidden">
        <h1 className="sr-only">{twin.name} digital twin</h1>
        {drawable && <TwinMap twin={twin} selection={selection} onSelect={pick} layers={layers} />}
        {drawable === false && <Plan twin={twin} selection={selection} onSelect={pick} layers={layers} />}

        <header className="glass absolute inset-x-3 top-3 z-10 flex h-13 items-center gap-3 rounded-xl px-3 lg:inset-x-4 lg:top-4">
          <Logo short />
          <nav aria-label="City" className="flex rounded-lg border p-0.5">
            {CITIES.map((c) => <Link key={c} href={`/dashboard?city=${SLUGS[c]}`} aria-current={c === twin.code ? "page" : undefined} className={cn("grid h-8 place-items-center rounded-md px-3 text-sm", c === twin.code ? "bg-white/14" : "text-muted hover:text-ink")}>{CITY_NAMES[c]}</Link>)}
          </nav>
          <p className="ml-auto truncate text-sm text-muted max-md:hidden">{person.isDemo ? "Demo workspace" : person.name}</p>
          <div className="max-md:ml-auto"><SignOut /></div>
        </header>

        <div className="max-lg:glass absolute inset-x-0 bottom-0 z-10 max-lg:h-[46dvh] max-lg:overflow-hidden max-lg:rounded-t-2xl max-lg:border-x-0 max-lg:border-b-0 lg:pointer-events-none lg:inset-0 lg:z-auto">
          <div className="flex h-full flex-col lg:contents">
            <div role="group" aria-label="Panel" className="flex shrink-0 gap-1 p-3 lg:hidden">
              {(Object.keys(TABS) as Tab[]).map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} className={cn("h-10 flex-1 rounded-lg text-sm", t === tab ? "bg-white/14" : "text-muted")}>{TABS[t]}</button>)}
            </div>

            <Panel name="Population" open={tab === "city"} className="lg:top-21 lg:left-4 lg:max-h-[calc(100dvh-16.5rem)] lg:w-[19.500rem]">
              <h2 className="text-lg">{run.name}</h2>
              <p className="num mt-3 text-5xl"><AnimatedNumber value={run.agentCount} /></p>
              <p className="mt-1 text-sm text-muted">synthetic people, {formatNumber(summary.trips)} trips in one day</p>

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
                ["Way to work or study", `${formatNumber(summary.meanCommuteMinutes, 1)} min`], ["Radius of gyration", `${formatNumber(summary.meanGyrationKm, 2)} km`], ["CO₂ of all trips", `${formatNumber(summary.co2Kg)} kg`],
                ["Electric cars", formatNumber(summary.evs)], ["Energy driven", `${formatNumber(summary.evKwh)} kWh`], ["Energy charged", `${formatNumber(summary.chargedKwh)} kWh`],
              ]} />
              <hr className="my-4" />
              <h3 className="mb-2 font-medium">Model settings</h3>
              <Rows rows={[["Exploration ρ", run.rho.toFixed(2)], ["Return exponent γ", run.gamma.toFixed(2)], ["Electric share of cars", `${run.evSharePct}%`], ["Visitors", `${run.visitorSharePct}%`]]} />
            </Panel>

            <Panel name="Anomalies and selection" open={tab === "anomalies"} className="lg:top-21 lg:right-4 lg:max-h-[calc(100dvh-16.5rem)] lg:w-[19rem]">
              <AnimatePresence initial={false}>
                {(link || zone) && (
                  <motion.div key="selected" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className="relative mb-4 border-b pb-4 pr-8">
                      {link && <LinkDetails link={link} />}
                      {zone && <ZoneDetails zone={zone} total={twin.zones.filter((z) => z.type === zone.type).reduce((s, z) => s + z.weight, 0)} />}
                      <Button variant="ghost" size="icon" className="absolute -top-1 -right-1" aria-label="Clear selection" onClick={() => setSelection(null)}><X /></Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              <h2 className="text-lg">{twin.anomalies.length} hidden anomalies</h2>
              <p className="mt-1 text-sm text-muted">Injected into this population, with what they really are. Select one, or a link or zone on the map.</p>
              <ul className="mt-3 -mx-2">
                {twin.anomalies.map((a) => {
                  const open = selection?.kind === "anomaly" && selection.key === a.id;
                  return (
                    <li key={a.id} className={cn("rounded-lg", open && "bg-white/6")}>
                      <button type="button" aria-expanded={open} onClick={() => pick(open ? null : { kind: "anomaly", key: a.id })} className="grid w-full grid-cols-[auto_1fr_auto] items-baseline gap-x-2.5 rounded-lg px-2 py-2 text-left hover:bg-white/6">
                        <span className="size-2 rounded-full" style={{ background: SEVERITY[a.severity].color }} aria-hidden />
                        <span className="font-medium">{ANOMALY_NAMES[a.type]}</span><span className="num text-sm text-muted">{a.time}</span>
                        <span className="col-start-2 col-end-4 text-sm text-muted">{SEVERITY[a.severity].name}: {a.observed}</span>
                      </button>
                      <AnimatePresence initial={false}>
                        {open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden"><div className="px-2 pt-1 pb-3"><AnomalyDetails anomaly={a} /></div></motion.div>}
                      </AnimatePresence>
                    </li>
                  );
                })}
              </ul>
            </Panel>

            <Panel name="The day" open={tab === "day"} className="lg:inset-x-4 lg:bottom-4 lg:h-37 lg:overflow-hidden lg:py-3">
              <div className="flex h-full flex-col gap-x-8 gap-y-4 lg:flex-row">
                <div className="flex shrink-0 items-baseline gap-4 lg:w-44 lg:flex-col lg:justify-center lg:gap-0">
                  <p className="num text-4xl">{clock(minute)}</p>
                  <p className="text-sm text-muted" aria-live="polite"><span className="num text-ink">{onTheWay}</span> people on their way</p>
                </div>
                <div className="flex min-h-24 flex-1 flex-col"><DayChart moving={summary.moving} minute={minute} onMinute={setMinute} className="flex-1" /><HourMarks /></div>
                <fieldset className="grid shrink-0 grid-cols-2 content-center gap-x-5 gap-y-1.5 text-sm lg:w-64">
                  <legend className="sr-only">Map layers</legend>
                  {([["links", "Network"], ["zones", "Zones"], ["chargers", "Chargers"], ["anomalies", "Anomalies"]] as const).map(([key, name]) => (
                    <label key={key} className="flex min-h-7 cursor-pointer items-center gap-2"><input type="checkbox" checked={layers[key]} onChange={(e) => setLayers({ ...layers, [key]: e.target.checked })} className="size-4 accent-flow" />{name}</label>
                  ))}
                  <ul className="col-span-2 mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    {Object.values(LINK_STYLE).map((s) => <li key={s.name} className="flex items-center gap-1.5"><span className="h-0.5 w-3.5" style={{ background: s.color }} />{s.name}</li>)}
                  </ul>
                </fieldset>
              </div>
            </Panel>
          </div>
        </div>
      </main>
    </MotionConfig>
  );
}
