import { DemoButton } from "@/components/auth-forms";
import { landingCity, SHOWN } from "@/components/landing/data";
import { Hero } from "@/components/landing/hero";
import { MODE_STYLE } from "@/components/mode-style";
import { MODES } from "@/lib/mobility/types";

const STEPS: readonly { title: string; formula?: string; text: string }[] = [
  { title: "Habits", formula: "P(new) = ρ · S^(−γ)", text: "Everyone first lives through fourteen days. The more places someone knows, the less likely the next one is new. Otherwise they return, most often to where they go most often." },
  { title: "Streets and rails", formula: "cost = travel time on open links", text: "What is attractive depends on how long it takes to get there on the network, and so does the choice of train, car, bike or feet. Close a link, and the workplaces, outings, routes and modes that depended on it change too." },
  { title: "Batteries", formula: "0.165 kWh/km + climb", text: "Electric cars use energy for every kilometre and every metre uphill. Below 35 percent they charge where they stop for more than half an hour, if there is a charger." },
  { title: "Trouble, on purpose", formula: "v > 140 km/h, or ≥ 15 cars at a crawl", text: "Six anomalies are hidden in each city: phones that jump across town, streets where traffic stops, and drives that take far too long a way. A detector has to find them." },
];

export default function Home() {
  return (
    <main>
      <Hero cities={{ ZRH: landingCity("ZRH"), JOG: landingCity("JOG") }} action={<DemoButton size="lg" />}>
        <ul className="mt-7 flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-muted">
          {MODES.map((m) => <li key={m} className="flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: MODE_STYLE[m].color }} />{MODE_STYLE[m].name}</li>)}
        </ul>
      </Hero>

      <section className="mx-auto max-w-5xl px-4 py-20 sm:px-8 sm:py-28">
        <h2 className="max-w-2xl text-3xl sm:text-4xl">How a day is made</h2>
        <dl className="mt-10">
          {STEPS.map((s) => (
            <div key={s.title} className="grid gap-x-10 gap-y-2 border-t py-7 md:grid-cols-[15rem_1fr]">
              <dt className="text-xl font-medium">{s.title}</dt>
              <dd className="max-w-2xl">
                <p className="num text-sm text-flow">{s.formula}</p>
                <p className="mt-2 text-muted">{s.text}</p>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="border-t">
        <div className="mx-auto grid max-w-5xl gap-10 px-4 py-16 sm:px-8 md:grid-cols-2">
          <div>
            <h2 className="text-2xl">What is real and what is not</h2>
            <p className="mt-4 text-muted">Streets, bridges, rails and heights are real. People, chargers and road capacities are not: they are assumptions, written down in the repository. The network holds the main links of each city, 47 in Zurich and 38 in Yogyakarta, not every street. The picture above draws {SHOWN} of the 1,500.</p>
          </div>
          <div>
            <h2 className="text-2xl">Sources</h2>
            <p className="mt-4 text-muted">Network © <a className="underline underline-offset-4" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Exploration and preferential return after <a className="underline underline-offset-4" href="https://doi.org/10.1038/nphys1760">Song et al. (2010)</a>. Heights from EU-DEM and SRTM. An independent project by <a className="underline underline-offset-4" href="https://andi-bachdar-dd.vercel.app">Andi Bachdar DD</a>, not affiliated with ETH Zurich or Universitas Gadjah Mada.</p>
          </div>
        </div>
      </section>
    </main>
  );
}
