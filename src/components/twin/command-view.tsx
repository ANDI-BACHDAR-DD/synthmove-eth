"use client";

import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CITY_NAMES, SLUGS } from "@/lib/city";
import type { Settings } from "@/lib/mobility/settings";
import { CITIES } from "@/lib/network/types";
import type { SavedRun } from "@/lib/runs";
import type { Twin } from "@/lib/twin";
import { cn } from "@/lib/utils";
import { Logo } from "../logo";
import { SignOut } from "../sign-out";
import { Button } from "../ui/button";
import { AgentDetails } from "./agent-details";
import { DayClock } from "./clock";
import { Crowd } from "./crowd";
import { DayPanel } from "./day-panel";
import { ANOMALY_NAMES, AnomalyDetails, LinkDetails, ZoneDetails } from "./details";
import { Plan } from "./plan";
import { PopulationPanel } from "./population-panel";
import type { ColorBy, Layers, Selection } from "./selection";
import type { Population } from "./synthesizer";
import { useRunPeople } from "./use-people";

const TwinMap = dynamic(() => import("./twin-map"), { ssr: false });
const SPRING = { type: "spring", stiffness: 320, damping: 28 } as const;
const SEVERITY = { CRITICAL: { name: "Critical", color: "var(--color-alert)" }, HIGH: { name: "High", color: "var(--color-charge)" }, MEDIUM: { name: "Medium", color: "var(--color-muted)" } } as const;
const TABS = { city: "Population", details: "Details", day: "Day" } as const;
type Tab = keyof typeof TABS;

let webgl: boolean | undefined;
const canDraw = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

/** A panel floats beside the map on a desk, and is one tab of the sheet at the bottom on a phone. */
function Panel({ name, open, subject, className, children }: { name: string; open: boolean; /** What it is about. When that changes, it is read from the top again. */ subject?: string | undefined; className: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: 0 }); }, [subject]);
  return <section ref={box} aria-label={name} className={cn("quiet-scroll overflow-y-auto px-4 pb-5 lg:glass lg:pointer-events-auto lg:absolute lg:rounded-xl lg:p-5", !open && "max-lg:hidden", className)}>{children}</section>;
}

export function CommandView({ twin, runs, person }: { twin: Twin; runs: readonly SavedRun[]; person: { name: string; isDemo: boolean } }) {
  // The city stays the same for as long as this is on the page. Only its populations change, and they need no new map.
  const [ground] = useState(twin);
  const [clock] = useState(() => new DayClock(420));
  const [selection, setSelection] = useState<Selection>(null);
  const [layers, setLayers] = useState<Layers>({ people: true, flows: false, links: true, zones: true, chargers: true, anomalies: true });
  const [colorBy, setColorBy] = useState<ColorBy>("mode");
  const [tab, setTab] = useState<Tab>("city");
  const [draft, setDraft] = useState<{ population: Population; from: string } | null>(null);
  const drawable = useSyncExternalStore<boolean | null>(never, canDraw, () => null);

  // A new population is shown until it is left, or until its saved self has been opened.
  const made = draft?.from === twin.run.id ? draft.population : null;
  const people = useRunPeople(twin.run.id, twin.version);
  const agents = made?.agents ?? (people.state === "ready" ? people.agents : null);
  const crowd = useMemo(() => (agents ? new Crowd(twin.code, agents) : null), [twin.code, agents]);
  const settings: Settings = made?.settings ?? { agents: twin.run.agentCount, rho: twin.run.rho, gamma: twin.run.gamma, evSharePct: twin.run.evSharePct, visitorSharePct: twin.run.visitorSharePct, seed: twin.run.seed };
  const summary = made?.summary ?? twin.run.summary;
  const anomalies = useMemo(() => (made ? [] : twin.anomalies), [made, twin.anomalies]);

  // The day starts by itself, unless someone asked for less motion.
  const ready = crowd !== null;
  useEffect(() => {
    if (ready && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) clock.play();
  }, [ready, clock]);

  const link = selection?.kind === "link" ? ground.links.find((l) => l.code === selection.key) : undefined;
  const zone = selection?.kind === "zone" ? ground.zones.find((z) => z.code === selection.key) : undefined;
  const agent = selection?.kind === "agent" && crowd ? crowd.indexOf(selection.key) : -1;
  const pick = (s: Selection) => {
    setSelection(s);
    if (s) setTab("details");
  };
  const show = (population: Population | null) => {
    setDraft(population && { population, from: twin.run.id });
    setSelection(null);
  };
  const scene = { twin: ground, anomalies, crowd, clock, selection, onSelect: pick, layers, colorBy };

  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <main className="relative h-dvh overflow-hidden">
        <h1 className="sr-only">{twin.name} digital twin</h1>
        {drawable && <TwinMap {...scene} />}
        {drawable === false && <Plan {...scene} />}

        <header className="glass absolute inset-x-3 top-3 z-10 flex h-13 items-center gap-3 rounded-xl px-3 lg:inset-x-4 lg:top-4">
          <Logo short />
          <nav aria-label="City" className="flex rounded-lg border p-0.5">
            {CITIES.map((c) => <Link key={c} href={`/dashboard?city=${SLUGS[c]}`} aria-current={c === twin.code ? "page" : undefined} className={cn("grid h-8 place-items-center rounded-md px-3 text-sm", c === twin.code ? "bg-white/14" : "text-muted hover:text-ink")}>{CITY_NAMES[c]}</Link>)}
          </nav>
          <p className="ml-auto truncate text-sm text-muted max-md:hidden">{person.isDemo ? "Demo workspace" : person.name}</p>
          <div className="max-md:ml-auto"><SignOut /></div>
        </header>

        <div className="max-lg:glass absolute inset-x-0 bottom-0 z-10 max-lg:h-[46dvh] max-lg:overflow-hidden max-lg:rounded-t-2xl max-lg:border-x-0 max-lg:border-b-0 lg:pointer-events-none lg:inset-0">
          <div className="flex h-full flex-col lg:contents">
            <div role="group" aria-label="Panel" className="flex shrink-0 gap-1 p-3 lg:hidden">
              {(Object.keys(TABS) as Tab[]).map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} className={cn("h-10 flex-1 rounded-lg text-sm", t === tab ? "bg-white/14" : "text-muted")}>{TABS[t]}</button>)}
            </div>

            <Panel name="Population" open={tab === "city"} subject={made ? made.settings.seed + made.milliseconds : twin.run.id} className="lg:top-21 lg:left-4 lg:max-h-[calc(100dvh-16.5rem)] lg:w-[19.5rem]">
              <PopulationPanel twin={twin} runs={runs} made={made} settings={settings} summary={summary} onMade={show} />
            </Panel>

            <Panel name="Details" open={tab === "details"} subject={selection && selection.kind !== "anomaly" ? selection.key : undefined} className="lg:top-21 lg:right-4 lg:max-h-[calc(100dvh-16.5rem)] lg:w-[19rem]">
              <AnimatePresence initial={false}>
                {(link || zone || agent >= 0) && (
                  <motion.div key="selected" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className="relative mb-4 border-b pb-4">
                      {link && <LinkDetails link={link} />}
                      {zone && <ZoneDetails zone={zone} total={ground.zones.filter((z) => z.type === zone.type).reduce((s, z) => s + z.weight, 0)} />}
                      {agent >= 0 && <AgentDetails crowd={crowd!} index={agent} zones={ground.zones} clock={clock} />}
                      <Button variant="ghost" size="icon" className="absolute -top-1 -right-1 bg-obsidian/60" aria-label="Clear selection" onClick={() => setSelection(null)}><X /></Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {anomalies.length > 0 ? (
                <>
                  <h2 className="text-lg">{anomalies.length} hidden anomalies</h2>
                  <p className="mt-1 text-sm text-muted">Injected into this population, with what they really are. Select one, or a person, link or zone on the map.</p>
                  <ul className="mt-3 -mx-2">
                    {anomalies.map((a) => {
                      const open = selection?.kind === "anomaly" && selection.key === a.id;
                      return (
                        <li key={a.id} className={cn("rounded-lg", open && "bg-white/6")}>
                          <button type="button" aria-expanded={open} onClick={() => pick(open ? null : { kind: "anomaly", key: a.id })} className="grid w-full grid-cols-[auto_1fr_auto] items-baseline gap-x-2.5 rounded-lg px-2 py-2 text-left hover:bg-white/6">
                            <span className="size-2 rounded-full" style={{ background: SEVERITY[a.severity].color }} aria-hidden />
                            <span className="font-medium">{ANOMALY_NAMES[a.type]}</span><span className="num text-sm text-muted">{a.time}</span>
                            <span className="col-start-2 col-end-4 text-sm text-muted">{SEVERITY[a.severity].name}: {a.observed}</span>
                          </button>
                          <AnimatePresence initial={false}>
                            {open && (
                              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                                <div className="space-y-2 px-2 pt-1 pb-3">
                                  <AnomalyDetails anomaly={a} />
                                  <div className="flex gap-2">
                                    <Button variant="outline" size="sm" className="flex-1" onClick={() => { const [h, m] = a.time.split(":").map(Number); clock.jump(h! * 60 + m! - 3); }}>Go to {a.time}</Button>
                                    {crowd && crowd.indexOf(a.agentCode) >= 0 && <Button variant="outline" size="sm" className="flex-1" onClick={() => pick({ kind: "agent", key: a.agentCode })}>Show the person</Button>}
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <>
                  <h2 className="text-lg">Details</h2>
                  <p className="mt-1 text-sm text-muted">Select a person, link or zone on the map. This population has no anomalies hidden in it.</p>
                </>
              )}
            </Panel>

            <Panel name="The day" open={tab === "day"} className="lg:inset-x-4 lg:bottom-4 lg:h-37 lg:overflow-hidden lg:py-3">
              <DayPanel clock={clock} crowd={crowd} summary={summary} status={made ? "ready" : people.state} layers={layers} onLayers={setLayers} colorBy={colorBy} onColorBy={setColorBy} />
              {people.state === "failed" && !made && <Button variant="outline" size="sm" className="absolute top-3 right-3" onClick={people.retry}>Load the people again</Button>}
            </Panel>
          </div>
        </div>
      </main>
    </MotionConfig>
  );
}
