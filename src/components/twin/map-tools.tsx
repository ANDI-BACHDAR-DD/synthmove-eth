"use client";

import { Building2, Eye, EyeOff, Footprints, Layers as LayersIcon, Orbit, Route, Waypoints } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Popover } from "../ui/popover";
import { Segments } from "../ui/segments";
import type { Camera, ColorBy, Layers } from "./selection";

const CAMERAS = [["overview", "Network", Waypoints], ["city", "City", Building2], ["street", "Street", Footprints]] as const;
const LAYERS = [["people", "People"], ["flows", "Flows"], ["buildings", "Buildings"], ["links", "Network"], ["zones", "Zones"], ["chargers", "Chargers"], ["anomalies", "Anomalies"]] as const;

const Tool = ({ on, label, children, className, ...props }: ComponentProps<"button"> & { on?: boolean; label: string; children: ReactNode }) => (
  <button type="button" aria-label={label} title={label} {...(on !== undefined && { "aria-pressed": on })} className={cn("grid h-9 min-w-9 place-items-center rounded-lg px-2 text-sm transition-colors [&_svg]:size-4", on ? "bg-white/14 text-ink" : "text-muted hover:bg-white/8 hover:text-ink", className)} {...props}>{children}</button>
);

export const LayerList = ({ layers, onLayers, className }: { layers: Layers; onLayers: (l: Layers) => void; className?: string }) => (
  <fieldset className={cn("grid grid-cols-2 gap-x-3 text-sm", className)}>
    <legend className="mb-1.5 font-medium">Map layers</legend>
    {LAYERS.map(([key, name]) => <label key={key} className="flex min-h-9 cursor-pointer items-center gap-2.5"><input type="checkbox" checked={layers[key]} onChange={(e) => onLayers({ ...layers, [key]: e.target.checked })} className="size-4 accent-flow" />{name}</label>)}
  </fieldset>
);
export const ColorChoice = ({ colorBy, onColorBy }: { colorBy: ColorBy; onColorBy: (c: ColorBy) => void }) => (
  <div className="text-sm"><p className="mb-1.5 font-medium">Colour people by</p><Segments label="Colour people by" value={colorBy} onChange={onColorBy} options={[{ value: "mode", name: "Mode" }, { value: "battery", name: "Battery" }]} /></div>
);

/** Camera, layers and a clear view, next to each other above the timeline. */
export function MapTools({ camera, onCamera, canFollow, orbit, onOrbit, panels, onPanels, flat, className, ...looks }: {
  camera: Camera | null; onCamera: (c: Camera) => void; canFollow: boolean; orbit: boolean; onOrbit: (on: boolean) => void; panels: boolean; onPanels: (on: boolean) => void; /** Without WebGL there is one view only. */ flat: boolean; className?: string;
  layers: Layers; onLayers: (l: Layers) => void; colorBy: ColorBy; onColorBy: (c: ColorBy) => void;
}) {
  return (
    <div role="toolbar" aria-label="Map" className={cn("glass pointer-events-auto flex items-center gap-0.5 rounded-xl p-1", className)}>
      {!flat && (
        <>
          {CAMERAS.map(([key, name, Icon]) => <Tool key={key} on={camera === key} label={`${name} view`} onClick={() => onCamera(key)}><span className="flex items-center gap-2"><Icon /><span className="max-xl:sr-only">{name}</span></span></Tool>)}
          {canFollow && <Tool on={camera === "follow"} label="Follow this person" onClick={() => onCamera("follow")}><span className="flex items-center gap-2"><Route /><span>Follow</span></span></Tool>}
          <Tool on={orbit} label="Turn around the city" onClick={() => onOrbit(!orbit)}><Orbit /></Tool>
          <span className="mx-1 h-5 w-px bg-white/12" aria-hidden />
        </>
      )}
      <Popover label="Map layers" side="top" align="center" trigger={<Tool label="Layers and colours"><LayersIcon /></Tool>}><LayerList layers={looks.layers} onLayers={looks.onLayers} /><hr className="my-3" /><ColorChoice colorBy={looks.colorBy} onColorBy={looks.onColorBy} /></Popover>
      <Tool on={!panels} label={panels ? "Hide the panels (H)" : "Show the panels (H)"} onClick={() => onPanels(!panels)}>{panels ? <EyeOff /> : <Eye />}</Tool>
    </div>
  );
}
