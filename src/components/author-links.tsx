import { ArrowUpRight } from "lucide-react";
import { AUTHOR } from "@/lib/author";
import { cn } from "@/lib/utils";

const LINKS = [["Portfolio", "Other work and contact", AUTHOR.portfolio], ["LinkedIn", "Experience and messages", AUTHOR.linkedin], ["Source code", "Repository on GitHub", AUTHOR.github]] as const;

export const AuthorLinks = ({ className, item }: { className?: string; item?: string }) => (
  <ul className={className}>
    {LINKS.map(([name, what, href]) => (
      <li key={name}>
        <a href={href} target="_blank" rel="noreferrer" className={cn("group flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 transition-colors hover:bg-white/8", item)}>
          <span><span className="block font-medium">{name}</span><span className="block text-sm text-muted">{what}</span></span>
          <ArrowUpRight className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink" aria-hidden />
        </a>
      </li>
    ))}
  </ul>
);
