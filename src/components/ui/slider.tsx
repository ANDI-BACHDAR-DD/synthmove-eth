"use client";

import { useId, type CSSProperties } from "react";

export function Slider({ label, hint, value, min, max, step, format, onChange }: { label: string; hint: string; value: number; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3"><label htmlFor={id} className="text-sm font-medium">{label}</label><output htmlFor={id} className="num text-sm text-flow">{format(value)}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-valuetext={format(value)} aria-describedby={`${id}-hint`}
        className="slider block w-full" style={{ "--filled": `${((value - min) / (max - min)) * 100}%` } as CSSProperties} />
      <p id={`${id}-hint`} className="-mt-0.5 text-xs text-muted">{hint}</p>
    </div>
  );
}
