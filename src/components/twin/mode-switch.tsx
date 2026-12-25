"use client";

import { motion } from "framer-motion";
import { Compass, Unplug, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

export const WORKSPACES = {
  explore: { name: "Explore", icon: Compass },
  disrupt: { name: "Cut a link", icon: Unplug },
  charge: { name: "Place chargers", icon: Zap },
} as const;
export type Workspace = keyof typeof WORKSPACES;

/** The three things one can do with the twin. */
export const ModeSwitch = ({ value, onChange, className }: { value: Workspace; onChange: (w: Workspace) => void; className?: string }) => (
  <div role="group" aria-label="Workspace" className={cn("glass pointer-events-auto flex rounded-2xl p-1", className)}>
    {(Object.keys(WORKSPACES) as Workspace[]).map((w) => {
      const { name, icon: Icon } = WORKSPACES[w];
      const on = w === value;
      return (
        <button key={w} type="button" aria-pressed={on} onClick={() => onChange(w)} className={cn("relative flex h-10 flex-1 items-center justify-center gap-2 rounded-xl px-3 text-sm whitespace-nowrap transition-colors sm:px-4", on ? "text-ink" : "text-muted hover:text-ink")}>
          {on && <motion.span layoutId="workspace" className="absolute inset-0 rounded-xl bg-white/12 shadow-[inset_0_1px_0_rgb(255_255_255/0.14)]" />}
          <Icon className={cn("relative size-4", on && (w === "explore" ? "text-flow" : w === "disrupt" ? "text-alert" : "text-charge"))} aria-hidden /><span className="relative">{name}</span>
        </button>
      );
    })}
  </div>
);
