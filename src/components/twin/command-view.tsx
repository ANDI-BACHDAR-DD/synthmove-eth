"use client";

import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CITY_NAMES, SLUGS } from "@/lib/city";
import type { Settings } from "@/lib/mobility/settings";
import { clock as time, type Agent } from "@/lib/mobility/types";
import { CITIES } from "@/lib/network/types";
import type { SavedRun } from "@/lib/runs";
import type { Twin, TwinAnomaly } from "@/lib/twin";
import { cn } from "@/lib/utils";
import { Logo } from "../logo";
import { SignOut } from "../sign-out";
import { Button } from "../ui/button";
import { AgentDetails } from "./agent-details";
import { DayClock } from "./clock";
import { Crowd } from "./crowd";
import { DayPanel } from "./day-panel";
import { LinkDetails, ZoneDetails } from "./details";
import { Plan } from "./plan";
import { PopulationPanel } from "./population-panel";
import { Radar } from "./radar";
import type { Beacon, ColorBy, Layers, Selection } from "./selection";
import type { Population } from "./synthesizer";
import { useAudit, useRunPeople, useScan } from "./use-people";

const FidelityLab = dynamic(() => import("../lab/fidelity-lab"), { ssr: false });
const TwinMap = dynamic(() => import("./twin-map"), { ssr: false });
const SPRING = { type: "spring", stiffness: 320, damping: 28 } as const;
const NOTHING: readonly TwinAnomaly[] = [];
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

/** Audits the population as it opens. */
function Lab({ twin, agents, settings, isReference, name, onClose }: { twin: Twin; agents: readonly Agent[]; settings: Settings; isReference: boolean; name: string; onClose: () => void }) {
  const work = useAudit(twin.code, agents, settings, isReference);
  return <FidelityLab work={work} city={twin.name} population={name} onClose={onClose} />;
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
  const isReference = !made && twin.run.isSample;
  const truths = made ? NOTHING : twin.anomalies;
  const scan = useScan(twin.code, agents);
  const anomalies = useMemo<Beacon[]>(() => (scan.state === "ready" ? scan.result.findings.map((f) => ({ id: f.id, at: f.at, label: `${f.observed}, ${time(f.minute)}`, track: f.pings.map(([, lng, lat]) => [lng, lat] as const) })) : []), [scan]);
  const [inLab, setInLab] = useState(false);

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
              <PopulationPanel twin={twin} runs={runs} made={made} settings={settings} summary={summary} onMade={show} onLab={agents ? () => setInLab(true) : null} />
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
              <Radar work={scan} truths={truths} open={selection?.kind === "anomaly" ? selection.key : null} onOpen={(id) => pick(id ? { kind: "anomaly", key: id } : null)}
                onJump={(m) => clock.jump(m)} canShow={(id) => !!crowd && crowd.indexOf(id) >= 0} onShow={(id) => pick({ kind: "agent", key: id })} />
            </Panel>

            <Panel name="The day" open={tab === "day"} className="lg:inset-x-4 lg:bottom-4 lg:h-37 lg:overflow-hidden lg:py-3">
              <DayPanel clock={clock} crowd={crowd} summary={summary} status={made ? "ready" : people.state} layers={layers} onLayers={setLayers} colorBy={colorBy} onColorBy={setColorBy} />
              {people.state === "failed" && !made && <Button variant="outline" size="sm" className="absolute top-3 right-3" onClick={people.retry}>Load the people again</Button>}
            </Panel>
          </div>
        </div>
        {inLab && agents && <Lab twin={twin} agents={agents} settings={settings} isReference={isReference} name={made ? "New population" : twin.run.name} onClose={() => setInLab(false)} />}
      </main>
    </MotionConfig>
  );
}
