import { RotateCcw, Unplug } from "lucide-react";
import type { ReactNode } from "react";
import type { TwinLink, TwinZone } from "@/lib/twin";
import { formatNumber } from "@/lib/utils";
import { LINK_STYLE, ZONE_NAMES } from "../mode-style";
import { Button } from "../ui/button";

const ACCESS_NAMES = { MOTOR: "motor vehicles", TRANSIT: "public transport", BIKE: "bicycles", WALK: "pedestrians" } as const;

export const Rows = ({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
    {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>)}
  </dl>
);

const place = (at: readonly [number, number]) => `${at[1].toFixed(4)}, ${at[0].toFixed(4)}`;

export const LinkDetails = ({ link, cut, onCut }: { link: TwinLink; cut: boolean; onCut: (() => void) | null }) => (
  <>
    <h3 className="text-lg">{link.name}</h3>
    <p className="mt-1 mb-3 text-sm text-muted">{LINK_STYLE[link.type].name}. Open to {link.access.map((a) => ACCESS_NAMES[a]).join(", ")}.</p>
    <Rows rows={[["Length", `${formatNumber(link.lengthM / 1000, 2)} km`], ["Free speed", `${link.baseSpeedKmh} km/h`], ["Capacity", `${formatNumber(link.capacityPerHour)} per hour`], ["State", cut ? "Severed" : "Open"]]} />
    <Button variant={cut ? "outline" : "danger"} size="sm" disabled={!onCut} onClick={() => onCut?.()} className="mt-4 w-full">{cut ? <><RotateCcw />Open it again</> : <><Unplug />Sever link and simulate failure</>}</Button>
  </>
);

export const ZoneDetails = ({ zone, total }: { zone: TwinZone; total: number }) => (
  <>
    <h3 className="text-lg">{zone.name}</h3>
    <p className="mt-1 mb-3 text-sm text-muted">{ZONE_NAMES[zone.type]} zone.</p>
    <Rows rows={[["Pull within its type", `${formatNumber((100 * zone.weight) / total)}%`], ["Public charging", zone.chargersKw ? `${zone.chargersKw} kW` : "None"], ["Position", place(zone.at)]]} />
  </>
);
