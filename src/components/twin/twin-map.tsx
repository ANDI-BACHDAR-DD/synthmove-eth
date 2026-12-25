"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Layer } from "@deck.gl/core";
import { TripsLayer } from "@deck.gl/geo-layers";
import { ArcLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { ExpressionSpecification, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Flow } from "@/lib/mobility/flows";
import type { TripPath } from "@/lib/mobility/position";
import type { Twin } from "@/lib/twin";
import { LINK_STYLE } from "../mode-style";
import type { DayClock } from "./clock";
import type { Crowd, Head } from "./crowd";
import type { Beacon, ColorBy, Layers, Selection } from "./selection";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const zoomed = (far: number, near: number): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], 10, far, 16, near];

/** Obsidian streets from open vector tiles, without a key. If the tiles do not arrive, the twin's own network is still drawn. */
const STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: { land: { type: "vector", url: "https://tiles.openfreemap.org/planet" } },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": "#07090e" } },
    { id: "wood", type: "fill", source: "land", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["wood", "grass"]]], paint: { "fill-color": "#0b1413", "fill-opacity": 0.8 } },
    { id: "water", type: "fill", source: "land", "source-layer": "water", paint: { "fill-color": "#0c1b2a" } },
    { id: "rivers", type: "line", source: "land", "source-layer": "waterway", paint: { "line-color": "#0f2437", "line-width": zoomed(0.6, 3) } },
    { id: "roads", type: "line", source: "land", "source-layer": "transportation", filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk", "primary", "secondary", "tertiary", "minor"]]], layout: { "line-cap": "round" }, paint: { "line-color": "#1a2130", "line-width": zoomed(0.4, 5) } },
    { id: "rails", type: "line", source: "land", "source-layer": "transportation", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["rail", "transit"]]], paint: { "line-color": "#232c3f", "line-width": zoomed(0.5, 1.4) } },
    { id: "buildings", type: "fill-extrusion", source: "land", "source-layer": "building", minzoom: 13, paint: { "fill-extrusion-color": "#141a26", "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8], "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0], "fill-extrusion-opacity": 0.75 } },
    { id: "names", type: "symbol", source: "land", "source-layer": "place", filter: ["in", ["get", "class"], ["literal", ["city", "town", "village", "suburb", "quarter", "neighbourhood"]]], layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": zoomed(10, 13), "text-max-width": 8 }, paint: { "text-color": "#66748d", "text-halo-color": "#07090e", "text-halo-width": 1.4 } },
  ],
};

const colors = Object.entries(LINK_STYLE).flatMap(([type, s]) => [type, s.color]);
const widths = Object.entries(LINK_STYLE).flatMap(([type, s]) => [type, s.width]);
const colorOfLink: ExpressionSpecification = ["case", ["get", "severed"], "#f43f5e", ["match", ["get", "type"], ...colors, "#fff"] as unknown as ExpressionSpecification];

function addTwin(map: MapLibre, twin: Twin) {
  map.addSource("links", {
    type: "geojson",
    data: { type: "FeatureCollection", features: twin.links.map((l) => ({ type: "Feature", properties: { code: l.code, type: l.type, severed: l.isSevered }, geometry: { type: "LineString", coordinates: l.line as [number, number][] } })) },
  });
  map.addSource("zones", {
    type: "geojson",
    data: { type: "FeatureCollection", features: twin.zones.map((z) => ({ type: "Feature", properties: { code: z.code, weight: z.weight, kw: z.chargersKw }, geometry: { type: "Point", coordinates: z.at as [number, number] } })) },
  });
  const width = ["match", ["get", "type"], ...widths, 2] as unknown as ExpressionSpecification;
  const line = { "line-cap": "round", "line-join": "round" } as const;
  map.addLayer({ id: "links-glow", type: "line", source: "links", layout: line, paint: { "line-color": colorOfLink, "line-width": ["*", width, 4], "line-blur": 9, "line-opacity": ["match", ["get", "type"], "ARTERIAL_ROAD", 0.1, 0.32] } });
  map.addLayer({ id: "links-selected", type: "line", source: "links", layout: line, filter: ["==", ["get", "code"], ""], paint: { "line-color": "#ffffff", "line-width": ["+", width, 7], "line-opacity": 0.38 } });
  map.addLayer({ id: "links-line", type: "line", source: "links", layout: line, paint: { "line-color": colorOfLink, "line-width": width, "line-opacity": 0.95 } });
  map.addLayer({ id: "links-hit", type: "line", source: "links", paint: { "line-color": "#000", "line-opacity": 0.001, "line-width": 18 } });
  map.addLayer({ id: "zones-dot", type: "circle", source: "zones", paint: { "circle-color": "#e9eef6", "circle-opacity": 0.14, "circle-radius": ["*", 5.5, ["sqrt", ["get", "weight"]]], "circle-stroke-color": "#e9eef6", "circle-stroke-width": 1, "circle-stroke-opacity": 0.55 } });
  map.addLayer({ id: "zones-selected", type: "circle", source: "zones", filter: ["==", ["get", "code"], ""], paint: { "circle-color": "transparent", "circle-radius": ["+", 6, ["*", 5.5, ["sqrt", ["get", "weight"]]]], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
  map.addLayer({ id: "chargers", type: "circle", source: "zones", filter: [">", ["get", "kw"], 0], paint: { "circle-color": "#f59e0b", "circle-radius": ["interpolate", ["linear"], ["get", "kw"], 22, 3, 150, 6.5], "circle-stroke-color": "#07090e", "circle-stroke-width": 1.5 } });
}

/** Minutes that stay visible behind a person. */
const TRAIL = 7;
/** The largest flows of an hour. Hundreds of single trips would hide them. */
const MOST_FLOWS = 70;
type Rgba = [number, number, number, number];

type Props = { /** The city itself. A new object builds a new map. */ twin: Twin; anomalies: readonly Beacon[]; crowd: Crowd | null; clock: DayClock; selection: Selection; onSelect: (s: Selection) => void; layers: Layers; colorBy: ColorBy };

export default function TwinMap({ twin, anomalies, crowd, clock, selection, onSelect, layers, colorBy }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<{ map: MapLibre; deck: MapboxOverlay } | null>(null);
  const live = useRef({ onSelect, crowd });
  useEffect(() => { live.current = { onSelect, crowd }; });

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    const map = new maplibregl.Map({
      container: box.current!, style: STYLE, center: twin.center as [number, number], zoom: twin.zoom - (wide ? 0 : 1.3), pitch: wide ? 42 : 20, maxPitch: 70, minZoom: 9, maxZoom: 18,
      attributionControl: { compact: true, customAttribution: "Network © OpenStreetMap contributors" }, ...(calm && { fadeDuration: 0 }),
    });
    map.setPadding(wide ? { top: 70, right: 340, bottom: 170, left: 350 } : { top: 70, right: 0, bottom: window.innerHeight * 0.46, left: 0 });
    map.jumpTo({ center: twin.center as [number, number] });
    // Missing tiles are no reason to fill the console: what matters does not depend on them.
    map.on("error", () => {});
    const deck = new MapboxOverlay({
      interleaved: false, layers: [],
      getTooltip: ({ object, layer }) => {
        if (layer?.id !== "flows" || !object) return null;
        const { from, to, trips } = object as Flow;
        return { text: `${twin.zones[from]!.name} to ${twin.zones[to]!.name}: ${trips} ${trips === 1 ? "trip" : "trips"} in this hour`, style: { background: "rgb(9 11 17 / 0.92)", color: "#e9eef6", border: "1px solid rgb(255 255 255 / 0.14)", borderRadius: "8px", padding: "6px 10px", fontSize: "13px", fontFamily: "inherit" } };
      },
    });
    map.on("style.load", () => {
      addTwin(map, twin);
      map.addControl(deck);
      setScene({ map, deck });
    });
    for (const layer of ["links-hit", "zones-dot"]) {
      map.on("mouseenter", layer, () => { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", layer, () => { map.getCanvas().style.cursor = ""; });
    }
    // One click, one thing: people lie on top of zones, and zones on top of the links that meet in them.
    map.on("click", ({ point }) => {
      const { onSelect: select, crowd: people } = live.current;
      const head = deck.pickObject({ x: point.x, y: point.y, radius: 9, layerIds: ["heads"] })?.object as Head | undefined;
      if (head && people) return select({ kind: "agent", key: people.agents[head.agent]!.id });
      const codeIn = (id: string) => (map.getLayoutProperty(id, "visibility") === "none" ? undefined : (map.queryRenderedFeatures(point, { layers: [id] })[0]?.properties.code as string | undefined));
      const zone = codeIn("zones-dot");
      if (zone) return select({ kind: "zone", key: zone });
      const link = codeIn("links-hit");
      if (link) select({ kind: "link", key: link });
    });
    return () => { setScene(null); map.remove(); };
  }, [twin]);

  useEffect(() => {
    if (!scene) return;
    const { map } = scene;
    const pick = (kind: string) => ["==", ["get", "code"], selection?.kind === kind ? selection.key : ""] as unknown as ExpressionSpecification;
    map.setFilter("links-selected", pick("link"));
    map.setFilter("zones-selected", pick("zone"));
    const link = selection?.kind === "link" && twin.links.find((l) => l.code === selection.key);
    const at = selection?.kind === "zone" ? twin.zones.find((z) => z.code === selection.key)?.at : selection?.kind === "anomaly" ? anomalies.find((a) => a.id === selection.key)?.at : link ? link.line[Math.floor(link.line.length / 2)] : undefined;
    if (at && !map.getBounds().contains(at as [number, number])) map.easeTo({ center: at as [number, number], duration: 700 });
  }, [scene, selection, twin, anomalies]);

  useEffect(() => {
    if (!scene) return;
    const show = (ids: string[], on: boolean) => ids.forEach((id) => scene.map.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    show(["links-glow", "links-selected", "links-line", "links-hit"], layers.links);
    show(["zones-dot", "zones-selected"], layers.zones);
    show(["chargers"], layers.chargers);
  }, [scene, layers]);

  useEffect(() => {
    if (!scene || !layers.anomalies) return;
    const markers = anomalies.map((a) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "beacon";
      button.setAttribute("aria-label", a.label);
      button.setAttribute("aria-pressed", String(selection?.kind === "anomaly" && selection.key === a.id));
      button.addEventListener("click", (e) => { e.stopPropagation(); live.current.onSelect({ kind: "anomaly", key: a.id }); });
      return new maplibregl.Marker({ element: button }).setLngLat(a.at as [number, number]).addTo(scene.map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [scene, anomalies, layers.anomalies, selection]);

  const chosen = selection?.kind === "agent" && crowd ? crowd.indexOf(selection.key) : -1;
  const chosenPaths = useMemo(() => (crowd && chosen >= 0 ? crowd.paths.filter((p) => p.agent === chosen) : []), [crowd, chosen]);

  const track = selection?.kind === "anomaly" ? anomalies.find((a) => a.id === selection.key)?.track : undefined;

  // Everything that moves. The clock calls this with every frame, without a render.
  useEffect(() => {
    if (!scene) return;
    if (!crowd) { scene.deck.setProps({ layers: [] }); return; }
    return clock.onFrame((minute) => {
      const heads = layers.people ? crowd.heads(minute, colorBy) : [];
      const parts: Layer[] = [];
      if (layers.flows) parts.push(new ArcLayer<Flow>({
        id: "flows", data: crowd.flows[Math.min(23, Math.floor(minute / 60))]!.slice(0, MOST_FLOWS), pickable: true, greatCircle: false, widthUnits: "pixels", getHeight: 0.45,
        getSourcePosition: (f) => [...twin.zones[f.from]!.at] as [number, number], getTargetPosition: (f) => [...twin.zones[f.to]!.at] as [number, number],
        // From dim to bright: the direction can be read without arrowheads.
        getSourceColor: [0, 240, 255, 35], getTargetColor: [0, 240, 255, 220], getWidth: (f) => 1 + 1.3 * Math.sqrt(f.trips), getTilt: (f) => (f.from < f.to ? 14 : -14),
      }));
      if (layers.people) for (const wave of crowd.wavesAt(minute, TRAIL)) parts.push(new TripsLayer<TripPath>({
        id: `trails-${wave.id}`, data: wave.paths, positionFormat: "XY", getPath: (p) => p.path, getTimestamps: (p) => p.times, currentTime: minute, trailLength: TRAIL, fadeTrail: true,
        getColor: (p) => crowd.colorOf(p.agent, p.mode, p.times.at(-1)!, colorBy), updateTriggers: { getColor: colorBy }, widthUnits: "pixels", getWidth: 3, capRounded: true, jointRounded: true, opacity: 0.75,
      }));
      if (chosen >= 0) {
        parts.push(new PathLayer<TripPath>({ id: "chosen-day", data: chosenPaths, positionFormat: "XY", getPath: (p) => p.path, getColor: [255, 255, 255, 170], widthUnits: "pixels", getWidth: 2, capRounded: true, jointRounded: true }));
        parts.push(new ScatterplotLayer<{ at: readonly [number, number] }>({
          id: "chosen", data: [{ at: crowd.at(chosen, minute).at }], getPosition: (d) => [...d.at] as [number, number], radiusUnits: "pixels", getRadius: 11, filled: false, stroked: true, lineWidthUnits: "pixels", getLineWidth: 2, getLineColor: [255, 255, 255, 255], updateTriggers: { getPosition: minute },
        }));
      }
      if (track && track.length > 1) parts.push(new PathLayer<{ path: [number, number][] }>({ id: "reported", data: [{ path: track.map((p) => [p[0], p[1]] as [number, number]) }], getPath: (d) => d.path, getColor: [244, 63, 94, 230], widthUnits: "pixels", getWidth: 2.5, capRounded: true, jointRounded: true }));
      const dots = { data: heads, getPosition: (h: Head) => [...h.at] as [number, number], radiusUnits: "pixels" as const };
      parts.push(new ScatterplotLayer<Head>({ ...dots, id: "halos", getRadius: 9, getFillColor: (h) => [...h.color, 46] as Rgba }));
      parts.push(new ScatterplotLayer<Head>({ ...dots, id: "heads", pickable: true, getRadius: 3.4, getFillColor: (h) => [...h.color, 255] as Rgba }));
      scene.deck.setProps({ layers: parts });
    });
  }, [scene, crowd, clock, layers.people, layers.flows, colorBy, chosen, chosenPaths, track, twin]);

  // Its own stacking context: MapLibre gives the drawing of deck.gl a z-index, which would lift it over the panels.
  return <div className="absolute inset-0 isolate z-0"><div ref={box} className="size-full" /></div>;
}
