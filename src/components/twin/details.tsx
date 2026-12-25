import type { ReactNode } from "react";
import type { TwinAnomaly, TwinLink, TwinZone } from "@/lib/twin";
import { clock, type AnomalyType } from "@/lib/mobility/types";
import { formatNumber } from "@/lib/utils";
import { LINK_STYLE, MODE_STYLE, ZONE_NAMES } from "../mode-style";

export const ANOMALY_NAMES: Record<AnomalyType, string> = { GPS_SPOOFING_JUMP: "Position jump", COLLECTIVE_BOTTLENECK: "Traffic bottleneck", ROUTE_DETOUR_ANOMALY: "Unexplained detour" };
const ACCESS_NAMES = { MOTOR: "motor vehicles", TRANSIT: "public transport", BIKE: "bicycles", WALK: "pedestrians" } as const;

export const Rows = ({ rows }: { rows: readonly (readonly [string, ReactNode])[] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
    {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>)}
  </dl>
);

const place = (at: readonly [number, number]) => `${at[1].toFixed(4)}, ${at[0].toFixed(4)}`;

export const LinkDetails = ({ link }: { link: TwinLink }) => (
  <>
    <h3 className="text-lg">{link.name}</h3>
    <p className="mt-1 mb-3 text-sm text-muted">{LINK_STYLE[link.type].name}. Open to {link.access.map((a) => ACCESS_NAMES[a]).join(", ")}.</p>
    <Rows rows={[["Length", `${formatNumber(link.lengthM / 1000, 2)} km`], ["Free speed", `${link.baseSpeedKmh} km/h`], ["Capacity", `${formatNumber(link.capacityPerHour)} per hour`], ["State", link.isSevered ? "Severed" : "Open"]]} />
  </>
);

export const ZoneDetails = ({ zone, total }: { zone: TwinZone; total: number }) => (
  <>
    <h3 className="text-lg">{zone.name}</h3>
    <p className="mt-1 mb-3 text-sm text-muted">{ZONE_NAMES[zone.type]} zone.</p>
    <Rows rows={[["Pull within its type", `${formatNumber((100 * zone.weight) / total)}%`], ["Public charging", zone.chargersKw ? `${zone.chargersKw} kW` : "None"], ["Position", place(zone.at)]]} />
  </>
);

export function AnomalyDetails({ anomaly: { details: d, at, agentCode } }: { anomaly: TwinAnomaly }) {
  const rows: [string, ReactNode][] =
    d.kind === "jump" ? [["Reported speed", `${d.speedKmh} km/h`], ["Jump", `${d.jumpKm} km in 30 s`], ["Travelling by", MODE_STYLE[d.mode].name]]
    : d.kind === "bottleneck" ? [["People caught", d.agents], ["Speed lost", `${d.dropPct}%`], ["From", `${clock(d.fromMinute)} to ${clock(d.toMinute)}`]]
    : [["Travelled", `${d.travelledKm} km`], ["Shortest way", `${d.shortestKm} km`], ["Travelling by", MODE_STYLE[d.mode].name]];
  return <Rows rows={[[d.kind === "bottleneck" ? "Cluster" : "Agent", agentCode], ...rows, ["Position", place(at)]]} />;
}
