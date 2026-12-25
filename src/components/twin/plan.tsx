import type { Twin } from "@/lib/twin";
import { LINK_STYLE } from "../mode-style";
import type { Layers, Selection } from "./selection";

/** The twin without WebGL: a flat drawing with the same layers, and everything on it can still be selected. */
export function Plan({ twin, selection, onSelect, layers }: { twin: Twin; selection: Selection; onSelect: (s: Selection) => void; layers: Layers }) {
  const squeeze = Math.cos((twin.center[1] * Math.PI) / 180);
  const at = (p: readonly [number, number]) => [(p[0] - twin.center[0]) * squeeze * 10_000, (twin.center[1] - p[1]) * 10_000] as const;
  const active = (kind: string, key: string) => selection?.kind === kind && selection.key === key;
  return (
    <svg viewBox="-480 -400 960 800" className="absolute inset-0 size-full max-lg:h-[60dvh] [&_g]:cursor-pointer" role="img" aria-label={`Network of ${twin.name}`}>
      {layers.links && twin.links.map((l) => {
        const points = l.line.map((p) => at(p).map((n) => n.toFixed(1)).join(",")).join(" ");
        const on = active("link", l.code);
        return (
          <g key={l.code} fill="none" onClick={() => onSelect({ kind: "link", key: l.code })}>
            <polyline points={points} stroke="transparent" strokeWidth="14" />
            <polyline points={points} stroke={on ? "#fff" : LINK_STYLE[l.type].color} strokeWidth={on ? 6 : LINK_STYLE[l.type].width} />
          </g>
        );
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
      {layers.anomalies && twin.anomalies.map((a) => {
        const [cx, cy] = at(a.at);
        return <g key={a.id} onClick={() => onSelect({ kind: "anomaly", key: a.id })}><circle cx={cx} cy={cy} r="12" fill="#f43f5e" fillOpacity="0.22" /><circle cx={cx} cy={cy} r="5.500" fill={active("anomaly", a.id) ? "#fff" : "#f43f5e"} /></g>;
      })}
    </svg>
  );
}
