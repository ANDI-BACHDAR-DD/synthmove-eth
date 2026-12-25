"use client";

import { cn } from "@/lib/utils";

/** One choice out of a few, all of them visible. */
export const Segments = <T extends string | number>({ label, value, options, onChange, className }: { label: string; value: T; options: readonly { value: T; name: string; hint?: string }[]; onChange: (value: T) => void; className?: string }) => (
  <div role="group" aria-label={label} className={cn("flex rounded-lg border p-0.5", className)}>
    {options.map((o) => <button key={o.value} type="button" title={o.hint} aria-label={o.hint ? `${o.name}, ${o.hint}` : undefined} aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cn("h-8 flex-1 rounded-md px-2.5 text-sm whitespace-nowrap", o.value === value ? "bg-white/14 text-ink" : "text-muted hover:text-ink")}>{o.name}</button>)}
  </div>
);
