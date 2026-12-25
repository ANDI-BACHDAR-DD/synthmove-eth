"use client";

import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import { DETOUR, SLOW_DROP, TOO_FAST_KMH, isTruth, score, type Finding, type Scan } from "@/lib/anomaly/detect";
import { NOISE_M } from "@/lib/anomaly/observe";
import { clock, type AnomalyType } from "@/lib/mobility/types";
import type { TwinAnomaly } from "@/lib/twin";
import { cn, formatNumber } from "@/lib/utils";
import { MODE_STYLE } from "../mode-style";
import { Button } from "../ui/button";
import { Rows } from "./details";
import type { Work } from "./use-people";

const SpeedProfile = dynamic(() => import("../lab/charts"), { ssr: false, loading: () => <div className="h-[150px]" /> });

export const ANOMALY_NAMES: Record<AnomalyType, string> = { GPS_SPOOFING_JUMP: "Position jump", COLLECTIVE_BOTTLENECK: "Traffic bottleneck", ROUTE_DETOUR_ANOMALY: "Unexplained detour" };
const SEVERITY = { CRITICAL: { name: "Critical", color: "var(--color-alert)" }, HIGH: { name: "High", color: "var(--color-charge)" }, MEDIUM: { name: "Medium", color: "var(--color-muted)" } } as const;
const place = (lng: number, lat: number) => `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
const number = (n: number, one: string, many: string) => `${n === 0 ? "no" : formatNumber(n)} ${n === 1 ? one : many}`;

/** What is known about one finding: what was measured, the speeds behind it, where it was, and how odd it is. */
function Telemetry({ finding: f, trips, children }: { finding: Finding; trips: number; children: React.ReactNode }) {
  const d = f.details;
  const before = d.kind === "jump" ? f.pings.filter(([m]) => m <= f.minute).at(-1) : undefined;
  const values = f.speeds.map((s) => s.value);
  const jam = d.kind === "bottleneck";
  const unit = jam ? "%" : " km/h";
  const limit = jam ? { at: 100 * (1 - SLOW_DROP), name: `Limit, ${100 * (1 - SLOW_DROP)}%` } : d.kind === "jump" ? { at: TOO_FAST_KMH, name: `Limit, ${TOO_FAST_KMH} km/h` } : null;
  const rows: [string, React.ReactNode][] =
    d.kind === "jump" ? [["Reported speed", `${d.speedKmh} km/h`], ["Jump", `${d.jumpKm} km`], ["Travelling by", MODE_STYLE[d.mode].name], ["From", before && place(before[1], before[2])], ["To", place(f.at[0], f.at[1])]]
    : d.kind === "bottleneck" ? [["People slowed", d.agents], ["Below free speed", `${d.dropPct}%`], ["Between", `${clock(d.fromMinute)} and ${clock(d.toMinute)}`], ["Position", place(f.at[0], f.at[1])]]
    : [["Travelled", `${d.travelledKm} km`], ["Shortest way", `${d.shortestKm} km`], ["Ratio", `${d.ratio.toFixed(2)}, limit ${DETOUR}`], ["Travelling by", MODE_STYLE[d.mode].name], ["Middle of trip", place(f.at[0], f.at[1])]];
  return (
    <div className="space-y-3 px-2 pt-1 pb-3">
      <figure>
        <figcaption className="text-sm text-muted">{jam ? "Speed of everyone who passed, % of free speed" : "Reported speed along the trip, km/h"}</figcaption>
        <SpeedProfile speeds={f.speeds} unit={unit} limit={limit} scattered={jam} label={`Speeds behind this anomaly, from ${formatNumber(Math.min(...values))} to ${formatNumber(Math.max(...values))}${unit}`} />
      </figure>
      <Rows rows={[...(d.kind === "bottleneck" ? [] : [["Agent", f.subject] as const]), ...rows, ...(f.oddness ? [["Isolation score", `${f.oddness.score.toFixed(2)}, ${formatNumber(f.oddness.rank)} of ${formatNumber(trips)}`] as const] : [])]} />
      {children}
    </div>
  );
}

/** Brings an opened card into view, once it has its height. Its heading stays visible. */
const reveal = (card: HTMLElement | null) => { if (card) setTimeout(() => card.closest("li")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 350); };

export function Radar({ work, truths, open, onOpen, onJump, canShow, onShow }: { work: Work<Scan>; /** What was hidden on purpose. */ truths: readonly TwinAnomaly[]; open: string | null; onOpen: (id: string | null) => void; onJump: (minute: number) => void; canShow: (agent: string) => boolean; onShow: (agent: string) => void }) {
  if (work.state !== "ready") return <><h2 className="text-lg">Anomaly radar</h2><p role="status" className="mt-1 text-sm text-muted">{work.state === "failed" ? "The people could not be scanned in this browser. Reload the page and try again." : "Scanning every trip"}</p></>;
  const { findings, trips, pings } = work.result;
  const result = score(findings, truths);
  const missed = truths.filter((t) => !findings.some((f) => isTruth(f, t)));
  return (
    <>
      <h2 className="text-lg">{findings.length === 0 ? "No anomalies found" : findings.length === 1 ? "1 anomaly found" : `${findings.length} anomalies found`}</h2>
      <p className="mt-1 text-sm text-muted">
        In {formatNumber(pings)} phone reports of {formatNumber(trips)} trips, one every 30 seconds and about {NOISE_M} m off.{" "}
        {truths.length ? `${result.hidden} were hidden here: ${result.missed ? `it found ${result.found}, missed ${result.missed}` : "it found them all"} and raised ${number(result.falseAlarms, "false alarm", "false alarms")}.` : "Nothing was hidden in this population."}
      </p>
      {findings.length > 0 && <ul className="mt-3 -mx-2">
        {findings.map((f) => {
          const isOpen = open === f.id;
          return (
            <li key={f.id} className={cn("rounded-lg", isOpen && "bg-white/6")}>
              <button type="button" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : f.id)} className="grid w-full grid-cols-[auto_1fr_auto] items-baseline gap-x-2.5 rounded-lg px-2 py-2 text-left hover:bg-white/6">
                <span className="size-2 rounded-full" style={{ background: SEVERITY[f.severity].color }} aria-hidden />
                <span className="font-medium">{ANOMALY_NAMES[f.type]}</span><span className="num text-sm text-muted">{clock(f.minute)}</span>
                <span className="col-start-2 col-end-4 text-sm text-muted">{SEVERITY[f.severity].name}: {f.observed}</span>
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden" ref={reveal}>
                    <Telemetry finding={f} trips={trips}>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm" className="flex-1" onClick={() => onJump(f.minute - 3)}>Go to {clock(f.minute)}</Button>
                        {canShow(f.subject) && <Button variant="outline" size="sm" className="flex-1" onClick={() => onShow(f.subject)}>Show the person</Button>}
                      </div>
                    </Telemetry>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>}
      {missed.length > 0 && (
        <>
          <h3 className="mt-4 font-medium">Missed</h3>
          <ul className="mt-1 space-y-2 text-sm text-muted">
            {missed.map((m) => <li key={m.id}><span className="flex justify-between gap-2"><span className="text-ink">{ANOMALY_NAMES[m.type]}</span><span className="num">{m.time}</span></span>In truth {m.observed}.{m.type === "ROUTE_DETOUR_ANOMALY" && ` Reports every 30 seconds cut corners, so it looked shorter than the limit of ${DETOUR}.`}{canShow(m.agentCode) && <> <button type="button" className="underline decoration-white/30 underline-offset-2 hover:text-ink" onClick={() => onShow(m.agentCode)}>Show the person</button></>}</li>)}
          </ul>
        </>
      )}
      <p className="mt-4 text-sm text-muted">Select {findings.length ? "an anomaly, or " : ""}a person, link or zone on the map.</p>
    </>
  );
}
