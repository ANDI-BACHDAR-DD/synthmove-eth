import type { ExpressionSpecification, Map as MapLibre, StyleSpecification } from "maplibre-gl";
import type { LngLat } from "@/lib/geo";
import { LINK_STYLE } from "../mode-style";
import type { LinkType } from "@/lib/network/types";

const zoomed = (far: number, near: number): ExpressionSpecification => ["interpolate", ["exponential", 1.6], ["zoom"], 10, far, 17, near];
const isClass = (...names: string[]): ExpressionSpecification => ["in", ["get", "class"], ["literal", names]];
const round = { "line-cap": "round", "line-join": "round" } as const;

/** Buildings are in the tiles from here on. A camera further away sees a flat city. */
export const BUILDINGS_FROM = 13;

/**
 * The city as a dark model that is lit by what moves in it: slate buildings with their real heights, relief, water with a lit shore, and
 * streets that stay below the colours of the twin. Open tiles without a key. If they do not arrive, the network is still drawn.
 */
export const CITY_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  light: { anchor: "viewport", color: "#dce8ff", intensity: 0.5, position: [1.3, 215, 42] },
  sky: { "sky-color": "#0a1222", "horizon-color": "#1b3a63", "fog-color": "#07090e", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.35 },
  sources: {
    land: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    relief: { type: "raster-dem", tiles: ["https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png"], encoding: "terrarium", tileSize: 256, maxzoom: 13, attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain Tiles</a>' },
  },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": "#080b12" } },
    { id: "quarters", type: "fill", source: "land", "source-layer": "landuse", filter: isClass("residential", "commercial", "industrial", "retail"), paint: { "fill-color": "#0d1320", "fill-opacity": 0.5 } },
    { id: "wood", type: "fill", source: "land", "source-layer": "landcover", filter: isClass("wood"), paint: { "fill-color": "#0b1f1b", "fill-opacity": 0.6 } },
    { id: "grass", type: "fill", source: "land", "source-layer": "landcover", filter: isClass("grass"), paint: { "fill-color": "#0b1716", "fill-opacity": 0.7 } },
    { id: "relief", type: "hillshade", source: "relief", paint: { "hillshade-exaggeration": 0.85, "hillshade-shadow-color": "#000104", "hillshade-highlight-color": "#33507c", "hillshade-accent-color": "#0c1a30", "hillshade-illumination-direction": 320 } },
    { id: "water", type: "fill", source: "land", "source-layer": "water", paint: { "fill-color": "#081a2f" } },
    { id: "shore-glow", type: "line", source: "land", "source-layer": "water", layout: round, paint: { "line-color": "#1f7fb8", "line-width": zoomed(2, 14), "line-blur": zoomed(2, 14), "line-opacity": 0.35 } },
    { id: "shore", type: "line", source: "land", "source-layer": "water", layout: round, paint: { "line-color": "#2b6f9e", "line-width": zoomed(0.4, 1.6), "line-opacity": 0.75 } },
    { id: "rivers", type: "line", source: "land", "source-layer": "waterway", paint: { "line-color": "#123a5c", "line-width": zoomed(0.6, 4) } },
    { id: "lanes", type: "line", source: "land", "source-layer": "transportation", minzoom: 12.5, filter: isClass("minor", "service"), layout: round, paint: { "line-color": "#182134", "line-width": zoomed(0.3, 7) } },
    { id: "streets", type: "line", source: "land", "source-layer": "transportation", filter: isClass("secondary", "tertiary"), layout: round, paint: { "line-color": "#202c45", "line-width": zoomed(0.5, 11) } },
    { id: "highways", type: "line", source: "land", "source-layer": "transportation", filter: isClass("motorway", "trunk", "primary"), layout: round, paint: { "line-color": "#2c3d60", "line-width": zoomed(0.8, 16) } },
    { id: "rails", type: "line", source: "land", "source-layer": "transportation", minzoom: 11, filter: isClass("rail", "transit"), paint: { "line-color": "#2a3650", "line-width": zoomed(0.4, 2) } },
    {
      id: "buildings", type: "fill-extrusion", source: "land", "source-layer": "building", minzoom: BUILDINGS_FROM, filter: ["!=", ["get", "hide_3d"], true],
      paint: {
        "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, "#1b212c", 15, "#232b39", 30, "#313d50", 60, "#4d6480", 120, "#7fa3c4"],
        // They rise while the camera comes closer.
        "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], BUILDINGS_FROM, 0, BUILDINGS_FROM + 0.5, ["coalesce", ["get", "render_height"], 8]],
        "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], BUILDINGS_FROM, 0, BUILDINGS_FROM + 0.5, ["coalesce", ["get", "render_min_height"], 0]],
        "fill-extrusion-opacity": 0.92, "fill-extrusion-vertical-gradient": true,
      },
    },
  ],
};

/** Names go above everything else on the ground, also above the network, so they are added last. */
export function addNames(map: MapLibre) {
  map.addLayer({
    id: "names", type: "symbol", source: "land", "source-layer": "place", filter: isClass("city", "town", "village", "suburb", "quarter", "neighbourhood"),
    layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 10, 10, 15, 13], "text-max-width": 8, "text-letter-spacing": 0.02, "text-padding": 14 },
    paint: { "text-color": "#8c9cb8", "text-halo-color": "#07090e", "text-halo-width": 1.5, "text-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0.7, 15, 0.95] },
  });
}

type Line = { code: string; type: LinkType; line: readonly LngLat[] };
const colors = Object.entries(LINK_STYLE).flatMap(([type, s]) => [type, s.color]);
const widths = Object.entries(LINK_STYLE).flatMap(([type, s]) => [type, s.width]);
export const LINK_COLOR = ["match", ["get", "type"], ...colors, "#fff"] as unknown as ExpressionSpecification;
export const LINK_WIDTH = ["match", ["get", "type"], ...widths, 2] as unknown as ExpressionSpecification;

/** The network as light: a wide soft line under a thin bright one. */
export function addNetwork(map: MapLibre, links: readonly Line[]) {
  map.addSource("links", { type: "geojson", promoteId: "code", data: { type: "FeatureCollection", features: links.map((l) => ({ type: "Feature", properties: { code: l.code, type: l.type }, geometry: { type: "LineString", coordinates: l.line as [number, number][] } })) } });
  const cut: ExpressionSpecification = ["boolean", ["feature-state", "cut"], false];
  const color: ExpressionSpecification = ["case", cut, "#f43f5e", LINK_COLOR];
  map.addLayer({ id: "links-glow", type: "line", source: "links", layout: round, paint: { "line-color": color, "line-width": ["*", LINK_WIDTH, 5], "line-blur": 12, "line-opacity": ["case", cut, 0.6, ["match", ["get", "type"], "ARTERIAL_ROAD", 0.1, 0.3]] } });
  map.addLayer({ id: "links-selected", type: "line", source: "links", layout: round, filter: ["==", ["get", "code"], ""], paint: { "line-color": "#ffffff", "line-width": ["+", LINK_WIDTH, 7], "line-opacity": 0.38 } });
  map.addLayer({ id: "links-line", type: "line", source: "links", layout: round, paint: { "line-color": color, "line-width": LINK_WIDTH, "line-opacity": ["case", cut, 1, ["match", ["get", "type"], "ARTERIAL_ROAD", 0.55, 0.9]] } });
}

export const WIDE = "(min-width: 1024px)";
export const CALM = "(prefers-reduced-motion: reduce)";
