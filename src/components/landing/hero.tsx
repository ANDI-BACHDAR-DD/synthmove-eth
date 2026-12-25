"use client";

import { Pause, Play } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AUTHOR } from "@/lib/author";
import { CITY_NAMES } from "@/lib/city";
import type { LngLat } from "@/lib/geo";
import { Playback } from "@/lib/mobility/position";
import { clock } from "@/lib/mobility/types";
import { CITIES, type City } from "@/lib/network/types";
import { cn } from "@/lib/utils";
import { DayChart } from "../day-chart";
import { Logo } from "../logo";
import { LINK_STYLE, MODE_STYLE } from "../mode-style";
import { Button } from "../ui/button";
import type { LandingCity } from "./data";

const Stage = dynamic(() => import("./stage"), { ssr: false });

/** Minutes of the city's day that pass in one second. */
const SPEED = 14;
/** What the picture is fitted to: the dense part of each city. */
const FRAME: Record<City, readonly [LngLat, LngLat]> = { ZRH: [[8.476, 47.349], [8.568, 47.413]], JOG: [[110.348, -7.836], [110.436, -7.742]] };

export function Hero({ cities, action, children }: { cities: Record<City, LandingCity>; action: ReactNode; children?: ReactNode }) {
  const [city, setCity] = useState<City>("ZRH");
  const [minute, setMinute] = useState(446);
  const [playing, setPlaying] = useState(false);
  // The 3D city is large, so it comes after the page is there, and only where it fits and may move.
  const [stage, setStage] = useState(false);
  const [live, setLive] = useState<City | null>(null);
  const drawn = useRef(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef(446);
  const data = cities[city];
  const play = useMemo(() => new Playback(data.links), [data]);

  // The day starts by itself, unless someone asked for less motion.
  useEffect(() => {
    const id = requestAnimationFrame(() => setPlaying(!window.matchMedia("(prefers-reduced-motion: reduce)").matches));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!window.matchMedia("(min-width: 1024px)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !document.createElement("canvas").getContext("webgl2")) return;
    const id = setTimeout(() => setStage(true), 900);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => { drawn.current = live !== city; canvas.current?.dispatchEvent(new Event("jump")); }, [live, city]);

  useEffect(() => {
    const el = canvas.current!;
    const context = el.getContext("2d")!;
    const streets = document.createElement("canvas");
    let [frame, last, told, width, height] = [0, 0, 0, 0, 0];
    let project: (p: LngLat) => [number, number] = () => [0, 0];

    const layout = () => {
      const ratio = Math.min(2, window.devicePixelRatio);
      [width, height] = [el.clientWidth, el.clientHeight];
      for (const c of [el, streets]) [c.width, c.height] = [width * ratio, height * ratio];
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const wide = width >= 1024;
      const box = wide ? { x: width * 0.42, y: 50, w: width * 0.55, h: height - 190 } : { x: 14, y: 64, w: width - 28, h: window.innerHeight * 0.4 };
      const [[west, south], [east, north]] = FRAME[city];
      const squeeze = Math.cos((south * Math.PI) / 180);
      const scale = Math.min(box.w / ((east - west) * squeeze), box.h / (north - south));
      const [left, up] = [box.x + (box.w - (east - west) * squeeze * scale) / 2, box.y + (box.h - (north - south) * scale) / 2];
      project = (p) => [left + (p[0] - west) * squeeze * scale, up + (north - p[1]) * scale];
      const s = streets.getContext("2d")!;
      s.setTransform(ratio, 0, 0, ratio, 0, 0);
      s.lineJoin = s.lineCap = "round";
      for (const { type, line } of data.links) {
        s.beginPath();
        line.forEach((p, i) => { const [x, y] = project(p); if (i) s.lineTo(x, y); else s.moveTo(x, y); });
        s.strokeStyle = LINK_STYLE[type].color;
        s.globalAlpha = type === "BRIDGE" ? 0.6 : type === "ARTERIAL_ROAD" ? 0.36 : 0.3;
        s.lineWidth = type === "BRIDGE" ? 2 : 1.1;
        s.stroke();
      }
    };

    const dot = (x: number, y: number, radius: number, alpha: number) => {
      context.globalAlpha = alpha;
      context.beginPath();
      context.arc(x, y, radius, 0, 2 * Math.PI);
      context.fill();
    };
    const draw = () => {
      if (!streets.width || !streets.height || !drawn.current) return;
      context.clearRect(0, 0, width, height);
      context.globalAlpha = 1;
      context.drawImage(streets, 0, 0, width, height);
      const now = time.current;
      for (const agent of data.agents) {
        const here = play.at(agent, now);
        const [x, y] = project(here.at);
        context.fillStyle = MODE_STYLE[agent.mode].color;
        if (!here.moving) { dot(x, y, 0.9, 0.35); continue; }
        // The tail is where the person was during the last minutes.
        for (let k = 7; k > 0; k--) dot(...project(play.at(agent, now - k * 0.55).at), 2.1 * (1 - k / 11), 0.42 * (1 - k / 8));
        dot(x, y, 6, 0.2);
        dot(x, y, 2.4, 1);
      }
    };

    const tick = (at: number) => {
      const passed = last ? Math.min(0.1, (at - last) / 1000) : 0;
      last = at;
      time.current = (time.current + passed * SPEED) % 1440;
      if (at - told > 120) { told = at; setMinute(time.current); }
      draw();
      frame = requestAnimationFrame(tick);
    };
    const redraw = () => { layout(); draw(); };
    redraw();
    const resize = new ResizeObserver(redraw);
    resize.observe(el);
    // Nobody watches when it is scrolled away.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      last = 0;
      if (entry?.isIntersecting && playing) frame = requestAnimationFrame(tick);
    });
    seen.observe(el);
    el.addEventListener("jump", draw);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); seen.disconnect(); el.removeEventListener("jump", draw); };
  }, [city, data, play, playing]);

  const jump = (to: number) => {
    time.current = to;
    setMinute(to);
    canvas.current?.dispatchEvent(new Event("jump"));
  };

  return (
    <section className="relative isolate flex min-h-dvh flex-col overflow-hidden">
      <canvas ref={canvas} className={cn("absolute inset-0 -z-20 size-full transition-opacity duration-1000", live === city && "opacity-0")} role="img" aria-label={`Map of ${CITY_NAMES[city]} with synthetic people on their way`} />
      {stage && <div aria-hidden data-stage={live === city ? "live" : "waiting"} className={cn("absolute inset-0 -z-20 transition-opacity duration-[1600ms]", live === city ? "opacity-100" : "opacity-0")}><Stage key={city} city={city} data={data} time={time} onReady={() => setLive(city)} /></div>}
      <div aria-hidden className="absolute inset-0 -z-10 hidden bg-[linear-gradient(90deg,#07090e_4%,rgb(7_9_14/0.86)_30%,transparent_62%),linear-gradient(0deg,rgb(7_9_14/0.9),transparent_26%)] lg:block" />
      <header className="flex items-center gap-1 px-4 py-4 sm:px-8 sm:py-6">
        <Logo />
        <nav aria-label="Author" className="ml-auto flex items-center gap-1 max-sm:hidden">
          <Button asChild variant="ghost" size="sm"><a href={AUTHOR.portfolio} target="_blank" rel="noreferrer">Portfolio</a></Button>
          <Button asChild variant="ghost" size="sm"><a href={AUTHOR.linkedin} target="_blank" rel="noreferrer">LinkedIn</a></Button>
        </nav>
        <Button asChild variant="outline" size="sm" className="ml-auto sm:ml-2"><Link prefetch={false} href="/login">Log in</Link></Button>
      </header>
      <div className="mt-[42svh] flex flex-1 items-center px-4 pb-8 sm:px-8 lg:mt-0 lg:pb-0">
        <div className="max-w-xl">
          <h1 className="text-[2.6rem] sm:text-7xl">1,500 people who do not exist, one day in {CITY_NAMES[city]}</h1>
          <p className="mt-5 max-w-lg text-lg text-muted">Each has a home, a job or a lecture, habits, and a way to get there. Cut a bridge or place a charger, and see what their day becomes. Nobody real was followed for it.</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">{action}<Button asChild variant="outline" size="lg"><Link href="/signup">Create an account</Link></Button></div>
          {children}
        </div>
      </div>
      <div className="glass flex flex-col gap-3 px-4 py-3 max-sm:border-x-0 max-sm:border-b-0 sm:mx-6 sm:mb-6 sm:rounded-3xl sm:px-5 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause the day" : "Play the day"}>{playing ? <Pause /> : <Play />}</Button>
          <span className="num w-[5ch] text-2xl">{clock(minute)}</span>
          <div role="group" aria-label="City" className="ml-auto flex rounded-xl bg-white/6 p-0.5 lg:ml-3">
            {CITIES.map((c) => <button key={c} type="button" aria-pressed={c === city} onClick={() => setCity(c)} className={cn("h-8 rounded-[0.6rem] px-3 text-sm", c === city ? "bg-white/14 text-ink" : "text-muted hover:text-ink")}>{CITY_NAMES[c]}</button>)}
          </div>
        </div>
        <DayChart moving={data.moving} minute={minute} onMinute={jump} className="h-12 lg:flex-1" />
      </div>
    </section>
  );
}
