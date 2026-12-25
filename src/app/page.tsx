import Image, { type StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { AuthorLinks } from "@/components/author-links";
import { DemoButton } from "@/components/auth-forms";
import { landingCity } from "@/components/landing/data";
import { Hero } from "@/components/landing/hero";
import cutShot from "@/components/landing/shots/cut.webp";
import chargeShot from "@/components/landing/shots/charge.webp";
import exploreShot from "@/components/landing/shots/explore.webp";
import { MODE_STYLE } from "@/components/mode-style";
import { AUTHOR } from "@/lib/author";
import { buildSample } from "@/lib/demo/sample";
import { comparePublished } from "@/lib/fidelity/published";
import { sever } from "@/lib/mobility/disruption";
import { createGenerator } from "@/lib/mobility/population";
import { planChargers } from "@/lib/mobility/siting";
import { MODES } from "@/lib/mobility/types";
import { NETWORKS } from "@/lib/network";
import { cn, formatNumber } from "@/lib/utils";

/** The numbers on this page are worked out when it is built, from the same people the demo shows. */
function findings() {
  const generator = createGenerator(NETWORKS.ZRH);
  const { agents } = buildSample("ZRH");
  const { distributions, averages } = comparePublished("ZRH", agents, generator.router)!;
  const tests = [...distributions.filter((d) => d.use === "test"), ...averages];
  return { cut: sever(NETWORKS.ZRH, agents, new Set(["quaibruecke"]), generator), plan: planChargers(NETWORKS.ZRH, agents, generator, 4, 600, false), passed: tests.filter((t) => t.passes).length, tests: tests.length, way: averages.find((a) => a.id === "commute-minutes")! };
}

const STEPS = [
  { title: "Habits", formula: "P(new) = ρ · S^(−γ)", text: "Everyone first lives through fourteen days. The more places someone knows, the less likely the next one is new. Otherwise they return, most often to where they go most often." },
  { title: "Streets and rails", formula: "cost = travel time on open links", text: "What is attractive depends on how long it takes to get there on the network, and so does the choice of train, car, bike or feet." },
  { title: "Batteries", formula: "0.165 kWh/km + climb", text: "Electric cars use energy for every kilometre and every metre uphill. Below 35 percent they charge where they stop for more than half an hour, if there is a charger." },
  { title: "Trouble, on purpose", formula: "v > 140 km/h, or ≥ 15 people at a crawl", text: "Six anomalies are hidden in each city. A detector looks for them in noisy phone reports, and says what it missed." },
] as const;

const Feature = ({ title, figure, figureText, text, shot, alt, flip }: { title: string; figure: string; figureText: string; text: string; shot: StaticImageData; alt: string; flip?: boolean }) => (
  <section className={cn("grid items-center gap-x-14 gap-y-8", flip ? "lg:grid-cols-[1.5fr_0.8fr]" : "lg:grid-cols-[0.8fr_1.5fr]")}>
    <div className={flip ? "lg:order-last" : undefined}>
      <h2 className="text-3xl sm:text-5xl">{title}</h2>
      <p className="mt-5 max-w-md text-lg text-muted">{text}</p>
      <p className="num mt-8 text-5xl">{figure}</p>
      <p className="mt-2 max-w-xs text-muted">{figureText}</p>
    </div>
    <Image src={shot} alt={alt} placeholder="blur" sizes="(min-width: 1024px) 60rem, 100vw" className="rounded-2xl border border-white/10 shadow-[0_40px_100px_-30px_rgb(0_0_0/0.9)] lg:rounded-3xl" />
  </section>
);
const A = ({ href, children }: { href: string; children: ReactNode }) => <a className="underline decoration-white/30 underline-offset-4 hover:text-ink" href={href}>{children}</a>;

export default function Home() {
  const { cut, plan, passed, tests, way } = findings();
  return (
    <main>
      <Hero cities={{ ZRH: landingCity("ZRH"), JOG: landingCity("JOG") }} action={<DemoButton size="lg" />}>
        <ul className="mt-7 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted">
          {MODES.map((m) => <li key={m} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: MODE_STYLE[m].color }} />{MODE_STYLE[m].name}</li>)}
        </ul>
      </Hero>

      <div className="mx-auto max-w-[88rem] space-y-28 px-4 py-24 sm:px-8 sm:py-36 lg:space-y-44">
        <Feature title="Cut a bridge" shot={cutShot} alt="Zurich without the Quaibrücke: the bridge in red, and the streets that carry more people glowing amber"
          text="Close any street, bridge or tunnel. The same people live the same day, find another way, change to another mode, and slow each other down."
          figure={`+${formatNumber(cut.delay, 1)} min`} figureText={`a day for each of the ${formatNumber(cut.rerouted)} people who have to go around the Quaibrücke.`} />
        <Feature flip title="Place chargers" shot={chargeShot} alt="Four proposed chargers in Zurich with the area that each of them reaches"
          text="Up to ten fast chargers, each put where it reaches the most parked cars that run low and find nothing. The load on the grid follows through the day."
          figure={`${formatNumber((100 * plan.before.served) / plan.before.needs)} → ${formatNumber((100 * plan.after.served) / plan.after.needs)}%`} figureText="of cars parked on a low battery find a charger, with four new ones in the right places." />
        <Feature title="Follow anyone" shot={exploreShot} alt="The centre of Zurich in 3D with synthetic people moving through its streets"
          text="Play the day over the real buildings. Pick a moving light to see whose it is, where they are going, and how much charge is left. Then make a city of your own, with up to 2,500 people."
          figure="4,241" figureText="trips on one day in Zurich, minute by minute." />
      </div>

      <section className="border-t bg-white/[0.015]">
        <div className="mx-auto max-w-5xl px-4 py-20 sm:px-8 sm:py-28">
          <h2 className="max-w-2xl text-3xl sm:text-5xl">How a day is made</h2>
          <dl className="mt-12">
            {STEPS.map((s) => (
              <div key={s.title} className="grid gap-x-10 gap-y-2 border-t py-7 md:grid-cols-[15rem_1fr]">
                <dt className="text-xl font-medium">{s.title}</dt>
                <dd className="max-w-2xl"><p className="num text-sm text-flow">{s.formula}</p><p className="mt-2 text-muted">{s.text}</p></dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="border-t">
        <div className="mx-auto grid max-w-5xl gap-x-14 gap-y-12 px-4 py-20 sm:px-8 md:grid-cols-2">
          <div>
            <h2 className="text-3xl">What holds up</h2>
            <p className="mt-4 text-muted">Streets, bridges, rails and heights are real. People, chargers and road capacities are assumptions, written down in the repository. Held against published statistics of Zurich, {passed} of {tests} independent checks {passed === 1 ? "passes" : "pass"}. The way to work takes {formatNumber(way.model)} minutes where it should take {way.published}, short trips are missing, and too few people take the tram. So compare one day of this twin with another, and do not read either as a forecast. The fidelity lab in the demo shows every one of them.</p>
          </div>
          <div>
            <h2 className="text-3xl">Sources</h2>
            <p className="mt-4 text-muted">Map and network © <A href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</A>, tiles by <A href="https://openfreemap.org">OpenFreeMap</A>. Exploration and preferential return after <A href="https://doi.org/10.1038/nphys1760">Song et al. (2010)</A>. Heights from EU-DEM and SRTM.</p>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="mx-auto grid max-w-5xl items-start gap-x-14 gap-y-8 px-4 py-20 sm:px-8 md:grid-cols-2">
          <div>
            <p className="text-muted">Designed and built by</p>
            <p className="mt-1 text-4xl font-medium tracking-tight">{AUTHOR.name}</p>
            <p className="mt-5 max-w-md text-sm text-muted">An independent project, not affiliated with ETH Zurich or Universitas Gadjah Mada. Its sister, <A href={AUTHOR.sister}>ChronoMove</A>, restores and protects single trajectories. This one makes whole populations.</p>
          </div>
          <AuthorLinks className="-mx-3 divide-y divide-white/8 sm:mx-0" />
        </div>
      </footer>
    </main>
  );
}
