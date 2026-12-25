"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { formatNumber } from "@/lib/utils";

/** Counts from the number it showed before to the new one. The server sends the real number, so nothing is lost without scripts. */
export function AnimatedNumber({ value, digits = 0 }: { value: number; digits?: number }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const calm = useReducedMotion();
  useEffect(() => {
    if (calm || shown.current === value) { shown.current = value; return; }
    const run = animate(shown.current, value, { type: "spring", stiffness: 320, damping: 40, onUpdate: (v) => { shown.current = v; if (el.current) el.current.textContent = formatNumber(v, digits); } });
    return () => run.stop();
  }, [value, digits, calm]);
  return <span ref={el}>{formatNumber(value, digits)}</span>;
}
