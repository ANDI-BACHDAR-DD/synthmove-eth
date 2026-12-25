import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-xl font-medium whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-flow text-obsidian shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_0_24px_-6px_var(--color-flow)] hover:bg-[#7af7ff]",
        outline: "border border-edge text-ink hover:border-ink hover:bg-white/5",
        danger: "bg-alert/90 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25)] hover:bg-alert",
        ghost: "text-muted hover:bg-white/8 hover:text-ink",
      },
      size: { default: "h-11 px-5", sm: "h-9 px-3 text-sm", lg: "h-13 px-7 text-lg", icon: "size-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export function Button({ className, variant, size, asChild, ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
