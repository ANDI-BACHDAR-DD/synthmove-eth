"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { Layer } from "@deck.gl/core";
import { TripsLayer } from "@deck.gl/geo-layers";
import { ScatterplotLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef, type RefObject } from "react";
import type { LngLat } from "@/lib/geo";
import { Playback, type TripPath } from "@/lib/mobility/position";
import type { City } from "@/lib/network/types";
import { addNetwork, CITY_STYLE } from "../map/city-style";
import { MODE_STYLE } from "../mode-style";
import type { LandingCity } from "./data";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const COLORS = Object.fromEntries(Object.entries(MODE_STYLE).map(([m, s]) => [m, rgb(s.color)]));
const SHOT: Record<City, { center: [number, number]; zoom: number; bearing: number }> = { ZRH: { center: [8.5405, 47.3745], zoom: 14.75, bearing: -32 }, JOG: { center: [110.3668, -7.7905], zoom: 14.5, bearing: 14 } };
const TRAIL = 6;

/** The city itself behind the headline, turning slowly while its people move. It is decoration: nothing here reacts to a pointer. */
export default function Stage({ city, data, time, onReady }: { city: City; data: LandingCity; time: RefObject<number>; onReady: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const ready = useRef(onReady);
  useEffect(() => { ready.current = onReady; });
  useEffect(() => {
    const { center, zoom, bearing } = SHOT[city];
    const map = new maplibregl.Map({ container: box.current!, style: CITY_STYLE, center, zoom, pitch: 63, bearing, interactive: false, attributionControl: { compact: true, customAttribution: "Network © OpenStreetMap contributors" }, canvasContextAttributes: { antialias: true } });
    // The headline has the left half.
    map.setPadding({ left: window.innerWidth * 0.42, right: 0, top: 60, bottom: 90 });
    map.jumpTo({ center });
    map.on("error", () => {});
    const deck = new MapboxOverlay({ interleaved: false, layers: [], parameters: { depthCompare: "always", depthWriteEnabled: false } });
    const play = new Playback(data.links);
    const paths = play.paths(data.agents);
    let [frame, last, turning] = [0, 0, false];
    const draw = (now: number) => {
      const minute = time.current;
      if (last && turning) map.setBearing(map.getBearing() + Math.min(0.1, (now - last) / 1000) * 1.6);
      last = now;
      const heads: { at: LngLat; color: Rgb }[] = [];
      for (const a of data.agents) { const here = play.at(a, minute); if (here.moving) heads.push({ at: here.at, color: COLORS[a.mode]! }); }
      const near = paths.filter((p) => p.times[0]! <= minute && p.times.at(-1)! + TRAIL >= minute);
      const dots = { data: heads, getPosition: (h: (typeof heads)[number]) => [...h.at] as [number, number], radiusUnits: "pixels" as const, billboard: true };
      const layers: Layer[] = [
        new TripsLayer<TripPath>({ id: "trails", data: near, positionFormat: "XY", getPath: (p) => p.path, getTimestamps: (p) => p.times, currentTime: minute, trailLength: TRAIL, fadeTrail: true, getColor: (p) => COLORS[p.mode]!, widthUnits: "pixels", getWidth: 4, capRounded: true, jointRounded: true, opacity: 0.85 }),
        new ScatterplotLayer({ ...dots, id: "halos", getRadius: 12, getFillColor: (h) => [...h.color, 40] as [number, number, number, number] }),
        new ScatterplotLayer({ ...dots, id: "heads", getRadius: 4.5, getFillColor: (h) => h.color }),
        new ScatterplotLayer({ ...dots, id: "cores", getRadius: 1.8, getFillColor: [255, 255, 255] }),
      ];
      deck.setProps({ layers });
      frame = requestAnimationFrame(draw);
    };
    map.on("style.load", () => { addNetwork(map, data.links); map.addControl(deck); });
    // It starts to turn when the first full picture is there. While it turns, it never comes to rest.
    map.once("idle", () => { turning = true; ready.current(); });
    // Nobody watches when it is scrolled away.
    const watch = new IntersectionObserver(([entry]) => { cancelAnimationFrame(frame); last = 0; if (entry?.isIntersecting) frame = requestAnimationFrame(draw); });
    watch.observe(box.current!);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); map.remove(); };
  }, [city, data, time]);
  return <div ref={box} className="size-full" />;
}
