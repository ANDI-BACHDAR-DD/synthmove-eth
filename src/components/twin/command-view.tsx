"use client";

import { AnimatePresence, motion, MotionConfig } from "framer-motion";
import { UserRound, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CITY_NAMES, SLUGS } from "@/lib/city";
import { AUTHOR } from "@/lib/author";
import { sever } from "@/lib/mobility/disruption";
import { createGenerator } from "@/lib/mobility/population";
import type { Settings } from "@/lib/mobility/settings";
import { planChargers } from "@/lib/mobility/siting";
import { clock as time, type Agent } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import { CITIES } from "@/lib/network/types";
import type { SavedRun } from "@/lib/runs";
import type { Twin, TwinAnomaly } from "@/lib/twin";
import { cn } from "@/lib/utils";
import { AuthorLinks } from "../author-links";
import { Logo } from "../logo";
import { SignOut } from "../sign-out";
import { Button } from "../ui/button";
import { Popover } from "../ui/popover";
import { AgentDetails } from "./agent-details";
import { ChargePanel, type Siting } from "./charge-panel";
import { DayClock } from "./clock";
import { Crowd } from "./crowd";
import { DayPanel } from "./day-panel";
import { LinkDetails, ZoneDetails } from "./details";
import { DisruptPanel } from "./disrupt-panel";
import { ColorChoice, LayerList, MapTools } from "./map-tools";
import { ModeSwitch, WORKSPACES, type Workspace } from "./mode-switch";
import { Plan } from "./plan";
import { PopulationPanel } from "./population-panel";
import { Radar } from "./radar";
import { NO_OVERLAY, type Beacon, type Camera, type ColorBy, type Layers, type Overlay, type Selection } from "./selection";
import type { Population } from "./synthesizer";
import { useAudit, useRunPeople, useScan } from "./use-people";

const FidelityLab = dynamic(() => import("../lab/fidelity-lab"), { ssr: false });
const TwinMap = dynamic(() => import("./twin-map"), { ssr: false });
const SPRING = { type: "spring", stiffness: 320, damping: 28 } as const;
const NOTHING: readonly TwinAnomaly[] = [];
const NO_BEACONS: readonly Beacon[] = [];
type Tab = "work" | "details" | "day";

let webgl: boolean | undefined;
const canDraw = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

/** A panel floats beside the map on a desk, and is one tab of the sheet at the bottom on a phone. */
function Panel({ name, open, shown = true, subject, from, className, children }: { name: string; open: boolean; shown?: boolean; /** What it is about. When that changes, it is read from the top again. */ subject?: string | undefined; /** The side it slides in from. */ from: "left" | "right" | "bottom"; className: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => { box.current?.scrollTo({ top: 0 }); }, [subject]);
  const away = { left: "lg:-translate-x-[110%]", right: "lg:translate-x-[110%]", bottom: "lg:translate-y-[130%]" }[from];
  return <section ref={box} aria-label={name} inert={!shown} className={cn("quiet-scroll overflow-y-auto px-4 pb-6 transition-[translate,opacity] duration-500 ease-[cubic-bezier(0.2,0.9,0.25,1)] lg:glass lg:pointer-events-auto lg:absolute lg:rounded-3xl lg:p-5", !open && "max-lg:hidden", !shown && cn("lg:opacity-0", away), className)}>{children}</section>;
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
  const [generator] = useState(() => createGenerator(NETWORKS[twin.code]));
  const [workspace, setWorkspace] = useState<Workspace>("explore");
  const [selection, setSelection] = useState<Selection>(null);
  const [layers, setLayers] = useState<Layers>({ people: true, flows: false, links: true, zones: true, chargers: true, anomalies: true, buildings: true });
  const [colorBy, setColorBy] = useState<ColorBy>("mode");
  const [tab, setTab] = useState<Tab>("work");
  const [draft, setDraft] = useState<{ population: Population; from: string } | null>(null);
  const [inLab, setInLab] = useState(false);
  const [view, setView] = useState<{ camera: Camera; shot: number; free: boolean }>({ camera: "city", shot: 0, free: false });
  const [orbit, setOrbit] = useState(false);
  const [panels, setPanels] = useState(true);
  const [cut, setCut] = useState<readonly string[]>([]);
  const [showing, setShowing] = useState<"before" | "after">("after");
  const [siting, setSiting] = useState<Siting>({ sites: 4, reachM: 600, night: false });
  const drawable = useSyncExternalStore<boolean | null>(never, canDraw, () => null);

  // A new population is shown until it is left, or until its saved self has been opened.
  const made = draft?.from === twin.run.id ? draft.population : null;
  const people = useRunPeople(twin.run.id, twin.version);
  const agents = made?.agents ?? (people.state === "ready" ? people.agents : null);
  const settings: Settings = made?.settings ?? { agents: twin.run.agentCount, rho: twin.run.rho, gamma: twin.run.gamma, evSharePct: twin.run.evSharePct, visitorSharePct: twin.run.visitorSharePct, seed: twin.run.seed };
  const isReference = !made && twin.run.isSample;
  const truths = made ? NOTHING : twin.anomalies;
  const scan = useScan(twin.code, agents);

  // The experiments. Both take a few hundredths of a second, so they follow every move of a control.
  const network = NETWORKS[twin.code];
  const disruption = useMemo(() => (workspace === "disrupt" && agents && cut.length ? sever(network, agents, new Set(cut), generator) : null), [workspace, agents, cut, network, generator]);
  const wanted = useDeferredValue(siting);
  const plan = useMemo(() => (workspace === "charge" && agents ? planChargers(network, agents, generator, wanted.sites, wanted.reachM, wanted.night) : null), [workspace, agents, wanted, network, generator]);
  const seen = disruption ? (showing === "after" ? disruption.agents : disruption.baseline) : agents;
  const crowd = useMemo(() => (seen ? new Crowd(twin.code, seen) : null), [twin.code, seen]);
  const summary = disruption ? disruption[showing] : (made?.summary ?? twin.run.summary);
  const overlay = useMemo<Overlay>(() => (disruption ? { ...NO_OVERLAY, cut, spill: showing === "after" ? disruption.heat : [] } : plan ? { ...NO_OVERLAY, sites: plan.sites, reachM: wanted.reachM } : NO_OVERLAY), [disruption, showing, cut, plan, wanted.reachM]);
  const anomalies = useMemo<readonly Beacon[]>(() => (workspace === "explore" && scan.state === "ready" ? scan.result.findings.map((f) => ({ id: f.id, at: f.at, label: `${f.observed}, ${time(f.minute)}`, track: f.pings.map(([, lng, lat]) => [lng, lat] as const) })) : NO_BEACONS), [scan, workspace]);

  // The day starts by itself, unless someone asked for less motion.
  const ready = agents !== null;
  useEffect(() => {
    if (ready && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) clock.play();
  }, [ready, clock]);

  // H clears the view, for a look at the city or a recording of it.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "h" || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input:not([type=range]):not([type=checkbox]), textarea, [role=dialog]")) return;
      setPanels((p) => !p);
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);

  const link = selection?.kind === "link" ? ground.links.find((l) => l.code === selection.key) : undefined;
  const zone = selection?.kind === "zone" ? ground.zones.find((z) => z.code === selection.key) : undefined;
  const agent = selection?.kind === "agent" && crowd ? crowd.indexOf(selection.key) : -1;
  const chosen = !!link || !!zone || agent >= 0;
  const camera = view.camera === "follow" && agent < 0 ? "city" : view.camera;
  const pick = (s: Selection) => {
    setSelection(s);
    if (s) { setTab("details"); setPanels(true); }
  };
  const show = (population: Population | null) => {
    setDraft(population && { population, from: twin.run.id });
    setSelection(null);
  };
  const enter = (w: Workspace) => {
    setWorkspace(w);
    setSelection(null);
    setTab("work");
    setPanels(true);
    // Experiments concern the whole network, so it is shown whole.
    setView((v) => ({ camera: w === "explore" ? "city" : "overview", shot: v.shot + 1, free: false }));
  };
  const toggleCut = (code: string) => {
    setCut((c) => (workspace !== "disrupt" ? [code] : c.includes(code) ? c.filter((x) => x !== code) : [...c, code]));
    setShowing("after");
    if (workspace !== "disrupt") { setWorkspace("disrupt"); setView((v) => ({ camera: "overview", shot: v.shot + 1, free: false })); }
    setTab("work");
  };
  const release = useCallback(() => { setView((v) => (v.free ? v : { ...v, free: true })); setOrbit(false); }, []);
  const look = (c: Camera) => setView((v) => ({ camera: c, shot: v.shot + 1, free: false }));
  const scene = { twin: ground, anomalies, crowd, clock, selection, onSelect: pick, layers, colorBy, overlay };
  const tools = { layers, onLayers: setLayers, colorBy, onColorBy: setColorBy };
  const inspector = workspace === "explore" || chosen;
  const tabs = { work: WORKSPACES[workspace].name, details: "Details", day: "Day" } as const;

  return (
    <MotionConfig reducedMotion="user" transition={SPRING}>
      <main className="relative h-dvh overflow-hidden" style={{ "--attribution": panels ? "46dvh" : "4.5rem" } as React.CSSProperties}>
        <h1 className="sr-only">{twin.name} digital twin</h1>
        {drawable && <TwinMap {...scene} camera={camera} shot={view.shot} orbit={orbit} onFree={release} framed={panels} />}
        {drawable === false && <Plan {...scene} />}
        {/* Dark towards the edges, where the panels are, and open in the middle. */}
        <div className="pointer-events-none absolute inset-0 z-[1] bg-[radial-gradient(ellipse_at_center,transparent_45%,rgb(4_6_10/0.72))]" aria-hidden />

        <header className="pointer-events-none absolute inset-x-3 top-3 z-10 grid grid-cols-[1fr_auto] items-start gap-2 lg:inset-x-4 lg:top-4 lg:grid-cols-[1fr_auto_1fr]">
          <div className="glass pointer-events-auto flex h-12 w-fit items-center gap-3 rounded-2xl pr-1 pl-3">
            <Logo short />
            <nav aria-label="City" className="flex rounded-xl bg-white/6 p-0.5">
              {/* No prefetch: some seconds after one, the router of Next.js 16.5 takes a dynamic page for loaded, asks only for its title and shows nothing. */}
              {CITIES.map((c) => <Link key={c} prefetch={false} href={`/dashboard?city=${SLUGS[c]}`} aria-current={c === twin.code ? "page" : undefined} className={cn("grid h-9 place-items-center rounded-[0.6rem] px-3 text-sm transition-colors", c === twin.code ? "bg-white/14 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]" : "text-muted hover:text-ink")}>{CITY_NAMES[c]}</Link>)}
            </nav>
          </div>
          <ModeSwitch value={workspace} onChange={enter} className="max-lg:order-last max-lg:col-span-2" />
          <div className="glass pointer-events-auto flex h-12 w-fit items-center gap-1 justify-self-end rounded-2xl px-1.5">
            <p className="truncate pl-2 text-sm text-muted max-xl:hidden">{person.isDemo ? "Demo workspace" : person.name}</p>
            <Popover label="About this project" trigger={<Button variant="ghost" size="icon" aria-label="Who made this" title="Who made this"><UserRound /></Button>}>
              <p className="px-3 text-sm text-muted">Designed and built by</p>
              <p className="mb-2 px-3 text-lg font-medium tracking-tight">{AUTHOR.name}</p>
              <AuthorLinks />
            </Popover>
            <SignOut />
          </div>
        </header>

        <div className={cn("absolute inset-x-0 bottom-0 z-10 transition-[translate] duration-500 max-lg:glass max-lg:h-[46dvh] max-lg:overflow-hidden max-lg:rounded-t-3xl max-lg:border-x-0 max-lg:border-b-0 lg:pointer-events-none lg:inset-0", !panels && "max-lg:translate-y-full")}>
          <div className="flex h-full flex-col lg:contents">
            <div role="group" aria-label="Panel" className="flex shrink-0 gap-1 p-3 lg:hidden">
              {(Object.keys(tabs) as Tab[]).map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} className={cn("h-10 flex-1 rounded-xl text-sm", t === tab ? "bg-white/14" : "text-muted")}>{tabs[t]}</button>)}
            </div>

            <Panel name={WORKSPACES[workspace].name} open={tab === "work"} shown={panels} from="left" subject={workspace + (made ? made.settings.seed + made.milliseconds : twin.run.id)} className="lg:top-20 lg:left-4 lg:max-h-[calc(100dvh-13.5rem)] lg:w-[20rem]">
              {workspace === "explore" && <PopulationPanel twin={twin} runs={runs} made={made} settings={settings} summary={summary} onMade={show} onLab={agents ? () => setInLab(true) : null} />}
              {workspace === "disrupt" && <DisruptPanel twin={ground} agents={agents} cut={cut} onCut={(c) => { setCut(c); setShowing("after"); }} result={disruption} showing={showing} onShowing={setShowing} onLink={(key) => pick({ kind: "link", key })} />}
              {workspace === "charge" && <ChargePanel siting={siting} onSiting={setSiting} plan={plan} onSite={(i) => pick({ kind: "link", key: plan!.sites[i]!.link })} />}
            </Panel>

            <Panel name="Details" open={tab === "details"} shown={panels && inspector} from="right" subject={selection && selection.kind !== "anomaly" ? selection.key : undefined} className="lg:top-20 lg:right-4 lg:max-h-[calc(100dvh-13.5rem)] lg:w-[19rem]">
              <AnimatePresence initial={false}>
                {chosen && (
                  <motion.div key="selected" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className={cn("relative", workspace === "explore" && "mb-4 border-b pb-4")}>
                      {link && <LinkDetails link={link} cut={workspace === "disrupt" && cut.includes(link.code)} onCut={agents ? () => toggleCut(link.code) : null} />}
                      {zone && <ZoneDetails zone={zone} total={ground.zones.filter((z) => z.type === zone.type).reduce((s, z) => s + z.weight, 0)} />}
                      {agent >= 0 && <AgentDetails crowd={crowd!} index={agent} zones={ground.zones} clock={clock} />}
                      <Button variant="ghost" size="icon" className="absolute -top-1 -right-1 bg-obsidian/60" aria-label="Clear selection" onClick={() => setSelection(null)}><X /></Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {workspace === "explore" && <Radar work={scan} truths={truths} open={selection?.kind === "anomaly" ? selection.key : null} onOpen={(id) => pick(id ? { kind: "anomaly", key: id } : null)}
                onJump={(m) => clock.jump(m)} canShow={(id) => !!crowd && crowd.indexOf(id) >= 0} onShow={(id) => pick({ kind: "agent", key: id })} />}
              {!inspector && <p className="text-sm text-muted">Select a link, a zone or a person on the map.</p>}
            </Panel>

            <Panel name="The day" open={tab === "day"} shown={panels} from="bottom" className="lg:inset-x-4 lg:bottom-4 lg:h-24 lg:overflow-hidden lg:py-3 lg:pr-4 lg:pl-3">
              <DayPanel clock={clock} crowd={crowd} summary={summary} status={made ? "ready" : people.state} />
              <div className="mt-6 grid gap-5 lg:hidden"><LayerList layers={layers} onLayers={setLayers} /><ColorChoice colorBy={colorBy} onColorBy={setColorBy} /></div>
              {people.state === "failed" && !made && <Button variant="outline" size="sm" className="absolute top-3 right-3" onClick={people.retry}>Load the people again</Button>}
            </Panel>
          </div>
        </div>

        <MapTools {...tools} camera={view.free ? null : camera} onCamera={look} canFollow={agent >= 0} orbit={orbit} onOrbit={(on) => { setOrbit(on); if (on && camera === "follow") look("city"); }} panels={panels} onPanels={setPanels} flat={!drawable}
          className={cn("absolute left-1/2 z-20 -translate-x-1/2 transition-[bottom] duration-500 max-lg:scale-95", panels ? "bottom-[calc(46dvh+0.6rem)] lg:bottom-[7.75rem]" : "bottom-4")} />
        {inLab && agents && <Lab twin={twin} agents={agents} settings={settings} isReference={isReference} name={made ? "New population" : twin.run.name} onClose={() => setInLab(false)} />}
      </main>
    </MotionConfig>
  );
}
