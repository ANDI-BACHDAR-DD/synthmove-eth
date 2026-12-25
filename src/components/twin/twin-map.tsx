"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Layer } from "@deck.gl/core";
import { TripsLayer } from "@deck.gl/geo-layers";
import { ArcLayer, PathLayer, ScatterplotLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { haversine, shift, type LngLat } from "@/lib/geo";
import type { Flow } from "@/lib/mobility/flows";
import type { TripPath } from "@/lib/mobility/position";
import type { Twin } from "@/lib/twin";
import { addNames, addNetwork, CALM, CITY_STYLE, LINK_WIDTH, WIDE } from "../map/city-style";
import type { DayClock } from "./clock";
import type { Crowd, Head } from "./crowd";
import { type Beacon, type Camera, type ColorBy, type Layers, type Overlay, type Selection } from "./selection";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

/** What each camera sees. The overview holds the whole network, the others have buildings. */
const SHOTS: Record<Twin["code"], Record<Exclude<Camera, "follow">, { center: LngLat; zoom: number; pitch: number; bearing: number }>> = {
  ZRH: {
    overview: { center: [8.527, 47.382], zoom: 12.6, pitch: 38, bearing: 0 },
    city: { center: [8.5352, 47.3772], zoom: 14.15, pitch: 60, bearing: -24 },
    street: { center: [8.5412, 47.3738], zoom: 15.6, pitch: 66, bearing: -28 },
  },
  JOG: {
    overview: { center: [110.385, -7.775], zoom: 12.3, pitch: 38, bearing: 0 },
    city: { center: [110.3725, -7.784], zoom: 14, pitch: 60, bearing: -16 },
    street: { center: [110.3665, -7.7915], zoom: 15.5, pitch: 66, bearing: 12 },
  },
};

function addTwin(map: MapLibre, twin: Twin) {
  addNetwork(map, twin.links);
  map.addLayer({ id: "links-hit", type: "line", source: "links", paint: { "line-color": "#000", "line-opacity": 0.001, "line-width": 18 } });
  // Where more people travel than before a link was cut. Under the network, so that the lines stay readable.
  map.addSource("spill", { type: "geojson", data: EMPTY });
  map.addLayer({
    id: "spill", type: "heatmap", source: "spill",
    paint: {
      "heatmap-weight": ["get", "weight"], "heatmap-radius": ["interpolate", ["exponential", 2], ["zoom"], 11, 12, 16, 150], "heatmap-intensity": 0.9, "heatmap-opacity": 0.8,
      "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(245,158,11,0)", 0.2, "rgba(180,83,9,0.45)", 0.5, "rgba(245,158,11,0.7)", 0.8, "rgba(244,63,94,0.85)", 1, "#ffd0d8"],
    },
  }, "links-glow");
  map.addSource("zones", { type: "geojson", data: { type: "FeatureCollection", features: twin.zones.map((z) => ({ type: "Feature", properties: { code: z.code, weight: z.weight, kw: z.chargersKw }, geometry: { type: "Point", coordinates: z.at as [number, number] } })) } });
  map.addLayer({ id: "zones-dot", type: "circle", source: "zones", paint: { "circle-color": "#e9eef6", "circle-opacity": 0.12, "circle-radius": ["*", 5.5, ["sqrt", ["get", "weight"]]], "circle-stroke-color": "#e9eef6", "circle-stroke-width": 1, "circle-stroke-opacity": 0.6 } });
  map.addLayer({ id: "zones-selected", type: "circle", source: "zones", filter: ["==", ["get", "code"], ""], paint: { "circle-color": "transparent", "circle-radius": ["+", 6, ["*", 5.5, ["sqrt", ["get", "weight"]]]], "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
  map.addLayer({ id: "chargers", type: "circle", source: "zones", filter: [">", ["get", "kw"], 0], paint: { "circle-color": "#f59e0b", "circle-radius": ["interpolate", ["linear"], ["get", "kw"], 22, 3, 150, 6.5], "circle-stroke-color": "#07090e", "circle-stroke-width": 1.5 } });
  // Reach of the proposed chargers, drawn on the ground.
  map.addSource("reach", { type: "geojson", data: EMPTY });
  map.addLayer({ id: "reach-fill", type: "fill", source: "reach", paint: { "fill-color": "#f59e0b", "fill-opacity": 0.1 } }, "links-glow");
  map.addLayer({ id: "reach-line", type: "line", source: "reach", paint: { "line-color": "#f59e0b", "line-width": 1.5, "line-opacity": 0.8 } });
  addNames(map);
}
const EMPTY = { type: "FeatureCollection" as const, features: [] };

/** A circle on the ground as a polygon. */
const ring = (at: LngLat, metres: number): [number, number][] => Array.from({ length: 65 }, (_, i) => { const p = shift(at, Math.sin((i / 64) * 2 * Math.PI) * metres, Math.cos((i / 64) * 2 * Math.PI) * metres); return [p[0], p[1]]; });

/** Minutes that stay visible behind a person. */
const TRAIL = 7;
/** The largest flows of an hour. Hundreds of single trips would hide them. */
const MOST_FLOWS = 70;
type Rgba = [number, number, number, number];

type Props = {
  /** The city itself. A new object builds a new map. */
  twin: Twin; anomalies: readonly Beacon[]; crowd: Crowd | null; clock: DayClock; selection: Selection; onSelect: (s: Selection) => void; layers: Layers; colorBy: ColorBy;
  camera: Camera; /** Changes when the same camera is asked for again. */ shot: number; orbit: boolean; onFree: () => void; /** Whether panels cover the edges of the map. */ framed: boolean; overlay: Overlay;
};

const calm = () => window.matchMedia(CALM).matches;
const paddingOf = (framed: boolean) => {
  if (!window.matchMedia(WIDE).matches) return { top: 116, right: 0, bottom: window.innerHeight * (framed ? 0.46 : 0.08), left: 0 };
  return framed ? { top: 76, right: 330, bottom: 150, left: 350 } : { top: 40, right: 0, bottom: 40, left: 0 };
};

export default function TwinMap({ twin, anomalies, crowd, clock, selection, onSelect, layers, colorBy, camera, shot, orbit, onFree, framed, overlay }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<{ map: MapLibre; deck: MapboxOverlay } | null>(null);
  const live = useRef({ onSelect, onFree, crowd });
  useEffect(() => { live.current = { onSelect, onFree, crowd }; });

  useEffect(() => {
    const wide = window.matchMedia(WIDE).matches;
    const { center, zoom, bearing } = SHOTS[twin.code].overview;
    const map = new maplibregl.Map({
      container: box.current!, style: CITY_STYLE, center: center as [number, number], zoom: zoom - (wide ? 0 : 1.2), pitch: 0, bearing, maxPitch: 75, minZoom: 9, maxZoom: 18.5,
      canvasContextAttributes: { antialias: true }, attributionControl: { compact: true, customAttribution: "Network © OpenStreetMap contributors" }, ...(calm() && { fadeDuration: 0 }),
    });
    map.setPadding(paddingOf(true));
    map.jumpTo({ center: center as [number, number] });
    // Missing tiles are no reason to fill the console: what matters does not depend on them.
    map.on("error", () => {});
    const deck = new MapboxOverlay({
      interleaved: false, layers: [],
      // Everything lies on the ground, so the order of the layers decides what is on top. With a depth test, dots cut each other in half.
      parameters: { depthCompare: "always", depthWriteEnabled: false },
      getTooltip: ({ object, layer }) => {
        if (layer?.id !== "flows" || !object) return null;
        const { from, to, trips } = object as Flow;
        return { text: `${twin.zones[from]!.name} to ${twin.zones[to]!.name}: ${trips} ${trips === 1 ? "trip" : "trips"} in this hour`, style: { background: "rgb(9 11 17 / 0.92)", color: "#e9eef6", border: "1px solid rgb(255 255 255 / 0.14)", borderRadius: "10px", padding: "6px 10px", fontSize: "13px", fontFamily: "inherit" } };
      },
    });
    map.on("style.load", () => {
      addTwin(map, twin);
      map.addControl(deck);
      // On a phone the credits start folded, behind their button.
      if (!wide) box.current?.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      setScene({ map, deck });
    });
    // Whoever takes hold of the map has the camera from then on.
    for (const event of ["dragstart", "wheel", "touchstart"] as const) map.on(event, () => live.current.onFree());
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

  const chosen = selection?.kind === "agent" && crowd ? crowd.indexOf(selection.key) : -1;

  // The camera flies to a shot, follows a person, or turns slowly around where it is.
  useEffect(() => {
    if (!scene) return;
    const { map } = scene;
    const wide = window.matchMedia(WIDE).matches;
    if (camera !== "follow") {
      const { center, zoom, pitch, bearing } = SHOTS[twin.code][camera];
      const to = { center: center as [number, number], zoom: zoom - (wide ? 0 : camera === "overview" ? 1.2 : 0.7), pitch, bearing, padding: paddingOf(framed) };
      if (calm()) map.jumpTo(to);
      else map.flyTo({ ...to, duration: 2600, curve: 1.2, essential: true });
      return;
    }
    if (!crowd || chosen < 0) return;
    let [bearing, last] = [map.getBearing(), crowd.at(chosen, clock.time).at];
    const zoom = Math.max(15.8, map.getZoom());
    map.jumpTo({ center: [...last] as [number, number], zoom, pitch: 64, padding: paddingOf(framed) });
    return clock.onFrame((minute) => {
      const { at } = crowd.at(chosen, minute);
      if (haversine(last, at) > 6) {
        // Turns towards where the person is going, a little with every frame.
        const heading = (Math.atan2((at[0] - last[0]) * Math.cos((at[1] * Math.PI) / 180), at[1] - last[1]) * 180) / Math.PI;
        if (haversine(last, at) < 400) bearing += (((heading - bearing + 540) % 360) - 180) * 0.05;
        last = at;
      }
      map.jumpTo({ center: [at[0], at[1]], bearing });
    });
  }, [scene, camera, shot, twin, framed, crowd, chosen, clock]);

  useEffect(() => {
    if (!scene || !orbit || camera === "follow") return;
    let [frame, last] = [0, 0];
    const turn = (now: number) => {
      if (last && !scene.map.isMoving()) scene.map.setBearing(scene.map.getBearing() + Math.min(0.1, (now - last) / 1000) * 3.2);
      last = now;
      frame = requestAnimationFrame(turn);
    };
    frame = requestAnimationFrame(turn);
    return () => cancelAnimationFrame(frame);
  }, [scene, orbit, camera]);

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
    show(["buildings"], layers.buildings);
  }, [scene, layers]);

  // The experiment on the ground: cut links, where people went instead, and how far a proposed charger reaches.
  useEffect(() => {
    if (!scene) return;
    const { map } = scene;
    for (const l of twin.links) map.setFeatureState({ source: "links", id: l.code }, { cut: overlay.cut.includes(l.code) });
    (map.getSource("spill") as GeoJSONSource).setData({ type: "FeatureCollection", features: overlay.spill.map((s) => ({ type: "Feature", properties: { weight: s.weight }, geometry: { type: "Point", coordinates: [s.at[0], s.at[1]] } })) });
    (map.getSource("reach") as GeoJSONSource).setData({ type: "FeatureCollection", features: overlay.sites.map((s) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring(s.at, overlay.reachM)] } })) });
    map.setPaintProperty("links-line", "line-width", overlay.spill.length ? ["*", LINK_WIDTH, 0.8] : LINK_WIDTH);
    const pins = overlay.sites.map((s, i) => {
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "pin";
      const [drop, number] = [document.createElement("span"), document.createElement("b")];
      number.textContent = String(i + 1);
      drop.append(number);
      pin.append(drop);
      pin.setAttribute("aria-label", `Proposed charger ${i + 1}, ${s.name}`);
      pin.addEventListener("click", (e) => { e.stopPropagation(); live.current.onSelect({ kind: "link", key: s.link }); });
      return new maplibregl.Marker({ element: pin, anchor: "bottom" }).setLngLat([s.at[0], s.at[1]]).addTo(map);
    });
    return () => pins.forEach((p) => p.remove());
  }, [scene, overlay, twin]);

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
        id: "flows", data: crowd.flows[Math.min(23, Math.floor(minute / 60))]!.slice(0, MOST_FLOWS), pickable: true, greatCircle: false, widthUnits: "pixels", getHeight: 0.55,
        getSourcePosition: (f) => [...twin.zones[f.from]!.at] as [number, number], getTargetPosition: (f) => [...twin.zones[f.to]!.at] as [number, number],
        // From dim to bright: the direction can be read without arrowheads.
        getSourceColor: [0, 240, 255, 30], getTargetColor: [0, 240, 255, 230], getWidth: (f) => 1 + 1.3 * Math.sqrt(f.trips), getTilt: (f) => (f.from < f.to ? 14 : -14),
      }));
      if (layers.people) for (const wave of crowd.wavesAt(minute, TRAIL)) parts.push(new TripsLayer<TripPath>({
        id: `trails-${wave.id}`, data: wave.paths, positionFormat: "XY", getPath: (p) => p.path, getTimestamps: (p) => p.times, currentTime: minute, trailLength: TRAIL, fadeTrail: true,
        getColor: (p) => crowd.colorOf(p.agent, p.mode, p.times.at(-1)!, colorBy), updateTriggers: { getColor: colorBy }, widthUnits: "pixels", getWidth: 3.2, capRounded: true, jointRounded: true, opacity: 0.8,
      }));
      if (chosen >= 0) {
        parts.push(new PathLayer<TripPath>({ id: "chosen-day", data: chosenPaths, positionFormat: "XY", getPath: (p) => p.path, getColor: [255, 255, 255, 170], widthUnits: "pixels", getWidth: 2, capRounded: true, jointRounded: true }));
        parts.push(new ScatterplotLayer<{ at: readonly [number, number] }>({
          id: "chosen", data: [{ at: crowd.at(chosen, minute).at }], getPosition: (d) => [...d.at] as [number, number], radiusUnits: "pixels", billboard: true, getRadius: 12, filled: false, stroked: true, lineWidthUnits: "pixels", getLineWidth: 2, getLineColor: [255, 255, 255, 255], updateTriggers: { getPosition: minute },
        }));
      }
      if (track && track.length > 1) parts.push(new PathLayer<{ path: [number, number][] }>({ id: "reported", data: [{ path: track.map((p) => [p[0], p[1]] as [number, number]) }], getPath: (d) => d.path, getColor: [244, 63, 94, 230], widthUnits: "pixels", getWidth: 2.5, capRounded: true, jointRounded: true }));
      // Three discs, from a wide faint one to a small white core: a light, not a dot.
      const dots = { data: heads, getPosition: (h: Head) => [...h.at] as [number, number], radiusUnits: "pixels" as const, /* Round from every angle. */ billboard: true };
      parts.push(new ScatterplotLayer<Head>({ ...dots, id: "halos", getRadius: 10, getFillColor: (h) => [...h.color, 38] as Rgba }));
      parts.push(new ScatterplotLayer<Head>({ ...dots, id: "heads", pickable: true, getRadius: 4, getFillColor: (h) => [...h.color, 255] as Rgba }));
      parts.push(new ScatterplotLayer<Head>({ ...dots, id: "cores", getRadius: 1.6, getFillColor: [255, 255, 255, 235] }));
      scene.deck.setProps({ layers: parts });
    });
  }, [scene, crowd, clock, layers.people, layers.flows, colorBy, chosen, chosenPaths, track, twin]);

  // Its own stacking context: MapLibre gives the drawing of deck.gl a z-index, which would lift it over the panels.
  return <div className="absolute inset-0 isolate z-0"><div ref={box} className="size-full" /></div>;
}
