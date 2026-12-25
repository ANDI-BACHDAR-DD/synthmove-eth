import { useSyncExternalStore } from "react";
import type { Twin } from "@/lib/twin";
import { LINK_STYLE } from "../mode-style";
import type { DayClock } from "./clock";
import type { Crowd } from "./crowd";
import type { Beacon, ColorBy, Layers, Overlay, Selection } from "./selection";

type Props = { twin: Twin; anomalies: readonly Beacon[]; crowd: Crowd | null; clock: DayClock; selection: Selection; onSelect: (s: Selection) => void; layers: Layers; colorBy: ColorBy; overlay: Overlay };

/** The twin without WebGL: a flat drawing with the same layers, where people move too and everything can still be selected. */
export function Plan({ twin, anomalies, crowd, clock, selection, onSelect, layers, colorBy, overlay }: Props) {
  const { minute } = useSyncExternalStore(clock.subscribe, clock.read, clock.read);
  const squeeze = Math.cos((twin.center[1] * Math.PI) / 180);
  const at = (p: readonly [number, number]) => [(p[0] - twin.center[0]) * squeeze * 10_000, (twin.center[1] - p[1]) * 10_000] as const;
  const active = (kind: string, key: string) => selection?.kind === kind && selection.key === key;
  return (
    <svg viewBox="-480 -400 960 800" className="absolute inset-0 size-full max-lg:h-[60dvh] [&_g]:cursor-pointer" role="img" aria-label={`Network of ${twin.name}`}>
      {overlay.sites.map((s) => { const [cx, cy] = at(s.at); return <circle key={s.at.join()} cx={cx} cy={cy} r={overlay.reachM / 11.12} fill="#f59e0b" fillOpacity="0.1" stroke="#f59e0b" strokeOpacity="0.8" strokeWidth="1" pointerEvents="none" />; })}
      {overlay.spill.map((s) => { const [cx, cy] = at(s.at); return <circle key={s.at.join()} cx={cx} cy={cy} r={6 + 8 * s.weight} fill={s.weight > 0.6 ? "#f43f5e" : "#f59e0b"} fillOpacity={0.08 + 0.12 * s.weight} pointerEvents="none" />; })}
      {layers.links && twin.links.map((l) => {
        const points = l.line.map((p) => at(p).map((n) => n.toFixed(1)).join(",")).join(" ");
        const on = active("link", l.code);
        return (
          <g key={l.code} fill="none" onClick={() => onSelect({ kind: "link", key: l.code })}>
            <polyline points={points} stroke="transparent" strokeWidth="14" />
            <polyline points={points} stroke={overlay.cut.includes(l.code) ? "#f43f5e" : on ? "#fff" : LINK_STYLE[l.type].color} strokeOpacity={on || overlay.cut.includes(l.code) ? 1 : 0.6} strokeWidth={on ? 6 : LINK_STYLE[l.type].width} />
          </g>
        );
      })}
      {layers.flows && crowd?.flows[Math.min(23, Math.floor(minute / 60))]!.slice(0, 50).map((f) => {
        const [[x1, y1], [x2, y2]] = [at(twin.zones[f.from]!.at), at(twin.zones[f.to]!.at)];
        return <path key={`${f.from}-${f.to}`} d={`M${x1} ${y1}Q${(x1 + x2) / 2 + (y2 - y1) * 0.18} ${(y1 + y2) / 2 - (x2 - x1) * 0.18} ${x2} ${y2}`} fill="none" stroke="#00f0ff" strokeOpacity="0.3" strokeWidth={Math.sqrt(f.trips)} pointerEvents="none" />;
      })}
      {twin.zones.map((z) => {
        const [cx, cy] = at(z.at);
        return (
          <g key={z.code} onClick={() => onSelect({ kind: "zone", key: z.code })}>
            {layers.zones && <circle cx={cx} cy={cy} r={5 * Math.sqrt(z.weight)} fill="#e9eef6" fillOpacity="0.14" stroke="#e9eef6" strokeOpacity={active("zone", z.code) ? 1 : 0.55} strokeWidth={active("zone", z.code) ? 2.5 : 1} />}
            {layers.chargers && z.chargersKw > 0 && <circle cx={cx} cy={cy} r={z.chargersKw >= 100 ? 5.5 : 3.5} fill="#f59e0b" stroke="#07090e" />}
          </g>
        );
      })}
      {layers.people && crowd?.heads(minute, colorBy).map((h) => {
        const [cx, cy] = at(h.at);
        const { id } = crowd.agents[h.agent]!;
        return <g key={id} onClick={() => onSelect({ kind: "agent", key: id })}><circle cx={cx} cy={cy} r="7" fill={`rgb(${h.color.join(" ")})`} fillOpacity="0.2" /><circle cx={cx} cy={cy} r="2.8" fill={`rgb(${h.color.join(" ")})`} stroke={active("agent", id) ? "#fff" : "none"} strokeWidth="2" /></g>;
      })}
      {anomalies.filter((a) => active("anomaly", a.id) && a.track.length > 1).map((a) => <polyline key={a.id} points={a.track.map((p) => at(p).map((n) => n.toFixed(1)).join(",")).join(" ")} fill="none" stroke="#f43f5e" strokeWidth="2" pointerEvents="none" />)}
      {overlay.sites.map((s, i) => { const [cx, cy] = at(s.at); return <g key={s.at.join()} pointerEvents="none"><circle cx={cx} cy={cy} r="10" fill="#fbbf24" stroke="#07090e" strokeWidth="2" /><text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="600" fill="#07090e">{i + 1}</text></g>; })}
      {layers.anomalies && anomalies.map((a) => {
        const [cx, cy] = at(a.at);
        return <g key={a.id} onClick={() => onSelect({ kind: "anomaly", key: a.id })}><circle cx={cx} cy={cy} r="12" fill="#f43f5e" fillOpacity="0.22" /><circle cx={cx} cy={cy} r="5.500" fill={active("anomaly", a.id) ? "#fff" : "#f43f5e"} /></g>;
      })}
    </svg>
  );
}
