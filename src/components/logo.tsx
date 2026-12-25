import Link from "next/link";
import { cn } from "@/lib/utils";

/** A path with one link cut: the question the whole twin is built to answer. */
export const Logo = ({ className, short }: { className?: string; short?: boolean }) => (
  <Link prefetch={false} href="/" aria-label="SynthMove-ETH, front page" className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
    <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
      <path d="M6 23 13 12l4 5" fill="none" stroke="var(--color-flow)" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m20.500 14.500 5.500-6.500" fill="none" stroke="var(--color-alert)" strokeWidth="2.8" strokeLinecap="round" />
      <circle cx="6" cy="23" r="2.800" fill="currentColor" /><circle cx="26" cy="8" r="2.800" fill="currentColor" />
    </svg>
    <span className={cn("whitespace-nowrap", short && "max-sm:sr-only lg:max-xl:sr-only")}>SynthMove-ETH</span>
  </Link>
);
