import { LINK_STYLE } from "../mode-style";
import type { Twin } from "@/lib/twin";

/** The network without WebGL: a flat drawing, so the lists beside it still have something to refer to. */
export function Plan({ twin, active }: { twin: Twin; active: string | undefined }) {
  const squeeze = Math.cos((twin.center[1] * Math.PI) / 180);
  const at = (p: readonly [number, number]) => `${((p[0] - twin.center[0]) * squeeze * 10_000).toFixed(1)},${((twin.center[1] - p[1]) * 10_000).toFixed(1)}`;
  return (
    <svg viewBox="-480 -400 960 800" className="absolute inset-0 size-full" role="img" aria-label={`Network of ${twin.name}`}>
      {twin.links.map((l) => <polyline key={l.code} points={l.line.map(at).join(" ")} fill="none" stroke={l.code === active ? "#fff" : LINK_STYLE[l.type].color} strokeWidth={l.code === active ? 6 : LINK_STYLE[l.type].width} />)}
    </svg>
  );
}
