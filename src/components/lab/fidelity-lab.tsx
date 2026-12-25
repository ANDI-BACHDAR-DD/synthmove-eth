"use client";

import { Check, Copy, Minus, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState, type ReactNode } from "react";
import type { Audit } from "@/lib/fidelity/audit";
import { toLatex } from "@/lib/fidelity/latex";
import { LARGEST_GAP, LARGEST_JSD, SOURCES, type SourceKey } from "@/lib/fidelity/published";
import { formatNumber } from "@/lib/utils";
import type { Work } from "../twin/use-people";
import { Button } from "../ui/button";
import { ClassBars, Legend, LogLog, Outlines } from "./charts";

type Verdict = "good" | "bad" | "none";
const Badge = ({ is, children }: { is: Verdict; children: ReactNode }) => {
  const Icon = is === "good" ? Check : is === "bad" ? X : Minus;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Icon className="size-4 shrink-0" style={{ color: is === "good" ? "var(--color-green)" : is === "bad" ? "var(--color-alert)" : "var(--color-muted)" }} aria-hidden />{children}</span>;
};
const Source = ({ of }: { of: SourceKey }) => <a href={SOURCES[of].url} target="_blank" rel="noreferrer" className="underline decoration-white/30 underline-offset-2 hover:text-ink">{SOURCES[of].name}</a>;

function Section({ title, lead, children }: { title: string; lead: ReactNode; children: ReactNode }) {
  return <section className="border-t py-8"><h3 className="text-2xl">{title}</h3><div className="mt-2 max-w-[70ch] space-y-2 text-muted">{lead}</div>{children}</section>;
}

/** A chart with its verdict above, and its numbers as a table for whoever wants them exact or cannot see it. */
function Figure({ title, verdict, numbers, table, note, children }: { title: string; verdict?: ReactNode; numbers?: ReactNode; table: { head: readonly string[]; rows: readonly (readonly string[])[] }; note?: ReactNode; children: ReactNode }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-3"><span className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-medium">{title}</span>{verdict && <span className="text-sm">{verdict}</span>}</span>{numbers && <span className="block text-sm text-muted">{numbers}</span>}</figcaption>
      {children}
      {note && <p className="mt-2 text-sm text-muted">{note}</p>}
      <details className="mt-2 text-sm text-muted"><summary className="w-fit hover:text-ink">Show the numbers</summary><div className="overflow-x-auto"><Table {...table} /></div></details>
    </figure>
  );
}
const Table = ({ head, rows }: { head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) => (
  <table className="mt-2 w-full text-sm">
    <thead><tr className="text-muted">{head.map((h, i) => <th key={h} scope="col" className={`py-1.5 font-normal ${i ? "pl-4 text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, k) => <tr key={k} className="border-t text-ink">{r.map((c, i) => (i ? <td key={i} className="num py-2 pl-4 text-right whitespace-nowrap">{c}</td> : <th key={i} scope="row" className="py-2 text-left font-normal">{c}</th>))}</tr>)}</tbody>
  </table>
);

const Against = ({ value, chance, digits }: { value: number; chance: number; digits: number }) => <>{value.toFixed(digits)} <span className="text-muted max-sm:block">({chance.toFixed(digits)})</span></>;
const share = (n: number) => `${formatNumber(100 * n, 1)}%`;
const bits = (n: number, digits = 4) => `${n.toFixed(digits)} bit`;

function Published({ audit, city }: { audit: Audit; city: string }) {
  const { published } = audit;
  if (!published) return (
    <Section title="Against published statistics" lead={<><p className="text-lg text-ink">Not validated.</p><p>No open travel survey of {city} with comparable numbers was found. The mode shares follow counts at four crossings, and the rest of this city is an assumption. What follows can show that two populations differ. It cannot show that either is right.</p></>}>{null}</Section>
  );
  const { distributions, averages } = published;
  const tests = [...distributions.filter((d) => d.use === "test"), ...averages];
  const passed = tests.filter((t) => t.passes).length;
  const names = { model: "The twin", other: "Published" };
  return (
    <Section title="Against published statistics" lead={<>
      <p className="text-lg text-ink">{passed === tests.length ? `All ${tests.length} independent checks pass.` : `${passed} of ${tests.length} independent checks ${passed === 1 ? "passes" : "pass"}.`}</p>
      <p>Independent means that the number was not used to build the model. A distribution passes up to a Jensen-Shannon divergence of {LARGEST_JSD} bit, an average within {100 * LARGEST_GAP}%. Both limits were set before the first comparison. Visitors are left out where the numbers are about residents.</p>
    </>}>
      <div className="mt-6 mb-5"><Legend {...names} /></div>
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        {distributions.map((d) => (
          <Figure key={d.id} title={d.name} verdict={<Badge is={d.use !== "test" ? "none" : d.passes ? "good" : "bad"}>{d.use === "fitted" ? "Fitted, not a test" : d.use === "context" ? "Other scope, not a test" : d.passes ? "Passes" : "Fails"}</Badge>}
            numbers={<span className="num">JSD {bits(d.jsd, 3)}{d.wasserstein !== null && `, W₁ ${formatNumber(d.wasserstein, 2)} km`}</span>} note={<>{d.note} Source: <Source of={d.source} />.</>}
            table={{ head: ["Class", names.model, names.other], rows: d.classes.map((c, i) => [c, share(d.model[i]!), share(d.published[i]!)]) }}>
            <ClassBars label={`${d.name}: ${d.classes.map((c, i) => `${c} ${share(d.model[i]!)} in the twin, ${share(d.published[i]!)} published`).join("; ")}`} classes={d.classes} model={d.model} other={d.published} names={names} />
          </Figure>
        ))}
      </div>
      <div className="mt-10 overflow-x-auto">
        <Table head={["Average", "The twin", "Published", "Result"]} rows={averages.map((a) => [a.name, `${formatNumber(a.model, a.digits)} ${a.unit}`, `${formatNumber(a.published, a.digits)} ${a.unit}`, <Badge key="r" is={a.passes ? "good" : "bad"}>{a.passes ? "Passes" : "Fails"}</Badge>])} />
      </div>
      <div className="mt-3 max-w-[80ch] space-y-1 text-sm text-muted">{averages.map((a) => <p key={a.id}>{a.name}: {a.note} Source: <Source of={a.source} />.</p>)}</div>
    </Section>
  );
}

function Reference({ audit }: { audit: Audit }) {
  const { measures, gyration, jump, scaling, standIn, referenceLuck } = audit;
  const names = { model: standIn ? "Second draw" : "This population", other: "Reference population" };
  const same = measures.every((m) => m.withinChance);
  const classes = (edges: readonly number[], digits: number) => edges.slice(0, -1).map((e, i) => `${formatNumber(e, digits)} to ${formatNumber(edges[i + 1]!, digits)} km`);
  return (
    <Section title="Against the reference population" lead={<>
      <p className="text-lg text-ink">{standIn ? (same ? "Two draws of the same settings agree." : "Two draws of the same settings differ more than expected.") : same ? "It moves like the reference population." : "It moves differently from the reference population."}</p>
      <p>{standIn ? "This is the reference itself, so a second draw of the same settings, with other random numbers, takes its place here. " : ""}The bracket is what two draws of one city stay below, in 99 of 100 cases for all five numbers together. It comes from shuffling the people between both populations 999 times. Anything under it can be chance. Between zones there is no order, so the matrix has no W₁.</p>
      {Math.abs(referenceLuck) > 2 && <p>Read this one with care: the reference is itself an unusual draw. Its mean radius of gyration lies {formatNumber(Math.abs(referenceLuck), 1)} standard deviations {referenceLuck < 0 ? "below" : "above"} that of 300 others, so more than 1 in 100 new draws differ from it. Its seed was kept as it was.</p>}
    </>}>
      <div className="mt-5 overflow-x-auto">
        <Table head={["Measure", "JSD in bit", "W₁ in km", "Result"]} rows={measures.map((m) => [m.name, <Against key="j" value={m.jsd} chance={m.jsdByChance} digits={4} />, m.wasserstein === null ? "none" : <Against key="w" value={m.wasserstein} chance={m.wassersteinByChance!} digits={3} />, <Badge key="r" is={m.withinChance ? "good" : "none"}>{m.withinChance ? "Same" : "Differs"}</Badge>])} />
      </div>
      <div className="mt-8 mb-5"><Legend {...names} /></div>
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Figure title="Radius of gyration" numbers={<span className="num">Mean {gyration.means[1].toFixed(2)} km, reference {gyration.means[0].toFixed(2)} km</span>} table={{ head: ["Radius", names.model, names.other], rows: classes(gyration.edges, 1).map((c, i) => [c, share(gyration.population[i]!), share(gyration.reference[i]!)]) }}>
          <Outlines label="Share of people by radius of gyration" shape={gyration} unit="km" digits={1} names={names} />
        </Figure>
        <Figure title="Jump length, both axes logarithmic" numbers="Share of trips per kilometre of length" table={{ head: ["Length", names.model, names.other], rows: classes(jump.edges, 2).map((c, i) => [c, share(jump.population[i]!), share(jump.reference[i]!)]) }}
          note={scaling && <>{scaling.z < -2 ? "Not a Lévy flight: above 1 km an exponential describes the lengths better than a power law" : scaling.z > 2 ? "Above 1 km a power law describes the lengths better than an exponential" : "Above 1 km neither a power law nor an exponential describes the lengths better"} (Vuong z = {scaling.z.toFixed(1)}, β = {scaling.beta.toFixed(2)}, {formatNumber(scaling.n)} trips). Within one city, no trip is longer than {formatNumber(scaling.to)} km, too short a range for a scaling law.</>}>
          <LogLog label="Density of trips by straight-line length on logarithmic axes" shape={jump} names={names} />
        </Figure>
      </div>
    </Section>
  );
}

function PrivacyPart({ audit }: { audit: Audit }) {
  const { privacy: p, standIn, people } = audit;
  const names = { model: standIn ? "Second draw to reference" : "This population to reference", other: "Within the reference" };
  const classes = p.edges.slice(0, -1).map((e, i) => (i === p.edges.length - 2 ? `${e} m and more` : `${e} to ${p.edges[i + 1]} m`));
  return (
    <Section title="Nearest-neighbour privacy audit" lead={<>
      <p className="text-lg text-ink">{p.copies > 0 ? `${formatNumber(p.copies)} of ${formatNumber(people)} people are copies of someone in the reference.` : p.passes ? "Nobody is a copy, and near twins are no more common than chance." : "Near twins are more common than chance."}</p>
      <p>{p.copies > 0 ? "That is what the same seed does: it draws the same people. Draw a new seed for independent ones. " : ""}Everyone gets the distance to the most similar day in the reference: the larger of the Hausdorff distances between their stops and between their routes. Under {formatNumber(p.threshold)} m is too close. Within the reference, 5% are.</p>
    </>}>
      <div className="mt-6 grid gap-x-12 gap-y-8 md:grid-cols-[1fr_1.4fr]">
        <dl className="grid content-start gap-y-5">
          <div><dt className="text-muted">Re-identification safety</dt><dd className="num text-5xl">{formatNumber(100 * p.safety, 1)}%</dd><dd className="mt-1 text-sm text-muted">100% minus the excess of near twins over chance.</dd></div>
          <div className="flex gap-10"><div><dt className="text-sm text-muted">Too close</dt><dd className="num text-xl">{share(p.tooClose)}</dd></div><div><dt className="text-sm text-muted">Exact copies</dt><dd className="num text-xl">{formatNumber(p.copies)}</dd></div></div>
        </dl>
        <Figure title="Distance to the most similar day" table={{ head: ["Distance", "This population", "Reference"], rows: classes.map((c, i) => [c, share(p.population[i]!), share(p.reference[i]!)]) }}>
          <div className="mb-3"><Legend {...names} /></div>
          <Outlines label="Share of people by distance to the most similar day in the reference" shape={p} unit="m" digits={0} names={names} limit={{ at: p.threshold, name: `Too close, ${formatNumber(p.threshold)} m` }} />
        </Figure>
      </div>
      <p className="mt-6 max-w-[80ch] text-sm text-muted">What this does not show: compliance with the GDPR or the Swiss FADP. No real person&apos;s movements went into this model, so there is nobody in it to identify. The audit is the instrument for the day when real trajectories are used, and copies from the same seed show that it catches them.</p>
    </Section>
  );
}

export default function FidelityLab({ work, city, population, onClose }: { work: Work<Audit>; city: string; population: string; onClose: () => void }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const audit = work.state === "ready" ? work.result : null;
  const copy = async () => {
    if (!audit) return;
    try { await navigator.clipboard.writeText(toLatex(audit, city, population)); setCopied("yes"); } catch { setCopied("failed"); }
    setTimeout(() => setCopied(null), 2500);
  };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-20 bg-obsidian/70" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 top-3 z-20 mx-auto flex max-w-6xl flex-col overflow-hidden rounded-t-2xl border bg-obsidian shadow-glass lg:inset-y-6 lg:rounded-2xl">
          <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-3 lg:px-8">
            <div className="min-w-0 flex-1"><Dialog.Title className="text-xl">Fidelity lab</Dialog.Title><p className="truncate text-sm text-muted">{population}, {city}</p></div>
            <Button variant="outline" size="sm" disabled={!audit} onClick={() => void copy()}>{copied === "yes" ? <Check /> : <Copy />}<span aria-live="polite">{copied === "yes" ? "Copied" : copied === "failed" ? "Copying was blocked" : <><span className="max-sm:sr-only">Copy </span>LaTeX<span className="max-sm:sr-only"> table</span></>}</span></Button>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Close the fidelity lab"><X /></Button></Dialog.Close>
          </header>
          <div className="quiet-scroll flex-1 overflow-y-auto px-4 lg:px-8 [&>section:first-child]:border-t-0">
            {audit ? <><Published audit={audit} city={city} /><Reference audit={audit} /><PrivacyPart audit={audit} /></>
              : <p role="status" className="grid min-h-60 place-items-center text-muted">{work.state === "failed" ? "The audit could not be made in this browser. Reload the page and try again." : "Comparing the population, shuffling its people 999 times"}</p>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
