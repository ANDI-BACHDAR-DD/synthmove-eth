"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { ExpressionSpecification, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import type { Twin } from "@/lib/twin";
import { LINK_STYLE } from "../mode-style";
import type { Layers, Selection } from "./selection";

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

export default function TwinMap({ twin, selection, onSelect, layers }: { twin: Twin; selection: Selection; onSelect: (s: Selection) => void; layers: Layers }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const select = useRef(onSelect);
  useEffect(() => { select.current = onSelect; });

  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    const view = new maplibregl.Map({
      container: box.current!, style: STYLE, center: twin.center as [number, number], zoom: twin.zoom - (wide ? 0 : 1.3), pitch: wide ? 42 : 20, maxPitch: 70, minZoom: 9, maxZoom: 18,
      attributionControl: { compact: true, customAttribution: "Network © OpenStreetMap contributors" }, ...(calm && { fadeDuration: 0 }),
    });
    view.setPadding(wide ? { top: 70, right: 340, bottom: 170, left: 350 } : { top: 70, right: 0, bottom: window.innerHeight * 0.46, left: 0 });
    view.jumpTo({ center: twin.center as [number, number] });
    // Missing tiles are no reason to fill the console: what matters does not depend on them.
    view.on("error", () => {});
    view.on("style.load", () => {
      addTwin(view, twin);
      setMap(view);
    });
    for (const [layer, kind] of [["links-hit", "link"], ["zones-dot", "zone"]] as const) {
      view.on("mouseenter", layer, () => { view.getCanvas().style.cursor = "pointer"; });
      view.on("mouseleave", layer, () => { view.getCanvas().style.cursor = ""; });
      view.on("click", layer, (e) => {
        // A zone lies on top of the links that meet in it.
        if (kind === "link" && view.queryRenderedFeatures(e.point, { layers: ["zones-dot"] }).length) return;
        const code = e.features?.[0]?.properties.code as string | undefined;
        if (code) select.current({ kind, key: code });
      });
    }
    return () => { setMap(null); view.remove(); };
  }, [twin]);

  useEffect(() => {
    if (!map) return;
    const pick = (kind: string) => ["==", ["get", "code"], selection?.kind === kind ? selection.key : ""] as unknown as ExpressionSpecification;
    map.setFilter("links-selected", pick("link"));
    map.setFilter("zones-selected", pick("zone"));
    const link = selection?.kind === "link" && twin.links.find((l) => l.code === selection.key);
    const at = selection?.kind === "zone" ? twin.zones.find((z) => z.code === selection.key)?.at : selection?.kind === "anomaly" ? twin.anomalies.find((a) => a.id === selection.key)?.at : link ? link.line[Math.floor(link.line.length / 2)] : undefined;
    if (at && !map.getBounds().contains(at as [number, number])) map.easeTo({ center: at as [number, number], duration: 700 });
  }, [map, selection, twin]);

  useEffect(() => {
    if (!map) return;
    const show = (ids: string[], on: boolean) => ids.forEach((id) => map.setLayoutProperty(id, "visibility", on ? "visible" : "none"));
    show(["links-glow", "links-selected", "links-line", "links-hit"], layers.links);
    show(["zones-dot", "zones-selected"], layers.zones);
    show(["chargers"], layers.chargers);
  }, [map, layers]);

  useEffect(() => {
    if (!map || !layers.anomalies) return;
    const markers = twin.anomalies.map((a) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "beacon";
      button.setAttribute("aria-label", `${a.observed}, ${a.time}`);
      button.setAttribute("aria-pressed", String(selection?.kind === "anomaly" && selection.key === a.id));
      button.addEventListener("click", (e) => { e.stopPropagation(); select.current({ kind: "anomaly", key: a.id }); });
      return new maplibregl.Marker({ element: button }).setLngLat(a.at as [number, number]).addTo(map);
    });
    return () => markers.forEach((m) => m.remove());
  }, [map, twin, layers.anomalies, selection]);

  return <div ref={box} className="absolute inset-0 size-full" />;
}
