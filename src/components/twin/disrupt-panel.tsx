"use client";

import { motion } from "framer-motion";
import { RotateCcw, Unplug } from "lucide-react";
import { useMemo } from "react";
import { busiest, type Disruption } from "@/lib/mobility/disruption";
import { MODES, type Agent } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import type { Twin } from "@/lib/twin";
import { cn, formatNumber } from "@/lib/utils";
import { LINK_STYLE, MODE_STYLE } from "../mode-style";
import { Button } from "../ui/button";
import { Segments } from "../ui/segments";
import { AnimatedNumber } from "./animated-number";
import { Rows } from "./details";

const signed = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${formatNumber(Math.abs(n), digits)}`;

/** Modes on both sides of a middle line: who lost people and who gained them. */
function Shift({ shift }: { shift: Disruption["shift"] }) {
  const modes = MODES.filter((m) => Math.abs(shift[m]) >= 0.05);
  const most = Math.max(...modes.map((m) => Math.abs(shift[m])), 0.5);
  if (!modes.length) return <p className="text-sm text-muted">Nobody changes mode.</p>;
  return (
    <ul className="space-y-1.5 text-sm">
      {modes.map((m) => (
        <li key={m} className="grid grid-cols-[7.5rem_1fr_3.6rem] items-center gap-2">
          <span className="truncate">{MODE_STYLE[m].name}</span>
          <span className="relative h-2.5 rounded-full bg-white/5"><span className="absolute inset-y-0 left-1/2 w-px bg-white/30" /><motion.span className="absolute inset-y-0 rounded-full" initial={{ width: 0 }} animate={{ width: `${(Math.abs(shift[m]) / most) * 50}%` }} style={{ background: MODE_STYLE[m].color, ...(shift[m] > 0 ? { left: "50%" } : { right: "50%" }) }} /></span>
          <span className="num text-right">{signed(shift[m])} pp</span>
        </li>
      ))}
    </ul>
  );
}

export function DisruptPanel({ twin, agents, cut, onCut, result, showing, onShowing, onLink }: { twin: Twin; agents: readonly Agent[] | null; cut: readonly string[]; onCut: (codes: string[]) => void; result: Disruption | null; showing: "before" | "after"; onShowing: (s: "before" | "after") => void; onLink: (code: string) => void }) {
  const ideas = useMemo(() => {
    if (!agents) return [];
    const network = NETWORKS[twin.code];
    const type = new Map(network.links.map((l) => [l.code, l.type]));
    const all = busiest(network, agents);
    const special = all.filter((b) => ["BRIDGE", "RAIL"].includes(type.get(b.code)!)).slice(0, 6);
    return [...special, ...all.filter((b) => type.get(b.code) === "ARTERIAL_ROAD").slice(0, 2)];
  }, [agents, twin.code]);
  const link = (code: string) => twin.links.find((l) => l.code === code)!;
  const toggle = (code: string) => onCut(cut.includes(code) ? cut.filter((c) => c !== code) : [...cut, code]);
  const listed = [...cut.filter((c) => !ideas.some((i) => i.code === c)).map((code) => ({ code, people: 0 })), ...ideas];
  return (
    <>
      <h2 className="text-xl">What if a link fails?</h2>
      <p className="mt-1.5 text-sm text-muted">The same people live the same day, without it. Choose below, or select any line on the map.</p>

      {result && (
        <div className="mt-5">
          <Segments label="Shown on the map" value={showing} onChange={onShowing} options={[{ value: "before", name: "Normal day" }, { value: "after", name: "With the cut" }]} />
          <p className="num mt-5 flex items-baseline gap-2 text-5xl"><span className="tracking-[-0.12em]">+<AnimatedNumber value={result.delay} digits={1} /></span><span className="font-sans text-lg text-muted">min a day</span></p>
          <p className="mt-1.5 text-sm text-muted">for each of the {formatNumber(result.rerouted)} people who take another way.</p>
          <hr className="my-4" />
          <Rows rows={[
            ["Used the link", `${formatNumber(result.affected)} of ${formatNumber(result.baseline.length)}`], ["Changed mode", formatNumber(result.switched)], ["Cannot get there", formatNumber(result.stranded)],
            ["Lost by everyone", `${formatNumber(result.hoursLost)} h`], ["CO₂ of all trips", `${formatNumber(result.before.co2Kg)} → ${formatNumber(result.after.co2Kg)} kg`],
          ]} />
          <h3 className="mt-5 mb-2.5 font-medium">Change of mode</h3>
          <Shift shift={result.shift} />
          <h3 className="mt-5 mb-1 font-medium">Where they go instead</h3>
          {result.spill.length ? (
            <ul className="-mx-2 text-sm">
              {result.spill.slice(0, 5).map((s) => (
                <li key={s.code}><button type="button" onClick={() => onLink(s.code)} className="flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-white/6"><span className="min-w-0 flex-1 truncate">{s.name}</span><span className="num text-muted">{formatNumber(s.before)} →</span><span className="num">{formatNumber(s.after)}</span></button></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No other link carries more people.</p>}
          <Button variant="outline" size="sm" className="mt-4 w-full" onClick={() => onCut([])}><RotateCcw />Open everything again</Button>
        </div>
      )}

      <h3 className="mt-6 mb-1 font-medium">{result ? "Links" : "Links that carry the most people"}</h3>
      <ul className="-mx-2">
        {listed.map(({ code, people }) => {
          const l = link(code);
          const on = cut.includes(code);
          return (
            <li key={code} className={cn("flex items-center gap-2 rounded-xl pr-1.5", on && "bg-alert/10")}>
              <button type="button" onClick={() => onLink(code)} className="min-w-0 flex-1 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/5"><span className="flex items-center gap-2"><span className="h-0.5 w-3 shrink-0" style={{ background: on ? "var(--color-alert)" : LINK_STYLE[l.type].color }} /><span className="truncate">{l.name}</span></span><span className="pl-5 text-xs text-muted">{on ? "Cut" : `${formatNumber(people)} times a day`}</span></button>
              <Button variant={on ? "outline" : "ghost"} size="icon" disabled={!agents} aria-pressed={on} aria-label={`${on ? "Restore" : "Cut"} ${l.name}`} title={on ? "Restore" : "Cut"} onClick={() => toggle(code)}>{on ? <RotateCcw /> : <Unplug />}</Button>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-muted">Volumes are scaled so that the busiest road runs at its capacity in the peak hour. Slower traffic on the other roads is counted once, not until everyone has settled.</p>
    </>
  );
}
