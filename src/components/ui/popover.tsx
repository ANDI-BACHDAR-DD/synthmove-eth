"use client";

import { Popover as P } from "radix-ui";
import type { ReactNode } from "react";

export const Popover = ({ trigger, label, side = "bottom", align = "end", children }: { trigger: ReactNode; label: string; side?: "top" | "bottom"; align?: "start" | "center" | "end"; children: ReactNode }) => (
  <P.Root>
    <P.Trigger asChild>{trigger}</P.Trigger>
    <P.Portal><P.Content aria-label={label} side={side} align={align} sideOffset={10} collisionPadding={12} className="glass-solid z-30 w-64 rounded-2xl p-4 outline-none">{children}</P.Content></P.Portal>
  </P.Root>
);
