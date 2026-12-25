# SynthMove-ETH

A digital twin with people who do not exist. It generates one day in the life of 1,500 synthetic residents and visitors of Zurich, and of 1,500 in Yogyakarta, on a real multimodal network: rail, trams and buses, cars, motorbikes, bicycles and feet. The aim is to test infrastructure without following anyone.

**Status: phase 3 of 4.** The network, the population model, the animated 3D map, the generator, the fidelity and privacy audit and the anomaly radar are in place. Next comes closing links and siting chargers (phase 4).

**The main result so far is a negative one.** The model reproduces the mode shares it was fitted to, and fails all five independent checks against published statistics of Zurich. It sends 51% of workers to the city centre, where 15% work. See [Fidelity](#fidelity).

**Try this** on the live site, no sign-up needed:
- Press "Open the live demo". The day starts at 07:00. Switch to 60× to see it pass in 24 seconds, or drag over the chart.
- Tick "Flows" to see where the trips of the hour lead. Point at an arc for its number.
- Colour people by battery. Click a moving green, amber or red dot: its day, its route and its battery open beside the map.
- Press "Open the fidelity lab" to see what the model gets right and wrong. Copy the scorecard as a LaTeX table.
- Open an anomaly in the list on the right: its speeds, its positions, and in red what the phone reported.
- Press "Synthesize", set the electric share to 80%, and compare the new city with the one before. Save it if you want to keep it.

**Live:** https://synthmove-eth.vercel.app

An independent project. It is not affiliated with or endorsed by ETH Zurich or Universitas Gadjah Mada.

## How it fits together

```mermaid
flowchart LR
  O[OpenStreetMap geometry<br/>16 routed chains, 8 rail and bike lines] --> N[Network as a graph<br/>nodes, links, zones]
  H[Heights: EU-DEM, SRTM] --> N
  N --> R[Router<br/>open links only]
  R --> E[Topology-coupled EPR<br/>homes, anchors, outings]
  E --> M[Mode choice<br/>calibrated logit]
  M --> T[Trips as lists of links<br/>with times]
  T --> A[Six injected anomalies]
  A --> B[Batteries and charging]
  B --> F[Fidelity lab<br/>JSD, Wasserstein, nearest neighbours]
  S[Published statistics<br/>of Zurich] --> F
  B --> D[Radar<br/>noisy phone reports only]
  B -->|seeder| P[(PostgreSQL + PostGIS<br/>row-level security)]
  P --> C[Command view<br/>MapLibre and deck.gl]
  G[Generator: the same code<br/>in a web worker] --> C
  G -->|only the settings| V[Server makes them again] --> P
```

## The model

**Exploration and preferential return**, after [Song et al. (2010)](https://doi.org/10.1038/nphys1760). Someone who knows $S$ places goes somewhere new with probability

$$P_{\text{new}} = \rho\, S^{-\gamma}$$

and otherwise returns to a known place, in proportion to how often they were there. Everyone lives through 14 days before the day that is kept. A test checks the growth this implies, $S(n) \sim n^{1/(1+\gamma)}$.

**Coupled to the topology.** A new place $j$ is drawn from $i$ with weight $w_j\, e^{-t_{ij}/\tau}$, where $t_{ij}$ is the travel time by the faster of car and public transport over the links that are open. Closing a link changes $t_{ij}$, and with it workplaces, outings, modes and routes. What cannot be reached is not chosen.

**One main mode per day**, by a multinomial logit on the mean minutes per trip, $V_m = c_m - 0.07\,\bar t_m$. The constants $c_m$ are fitted to target shares with `npm run calibrate`.

**Batteries.** A link of length $d$ that climbs $\Delta h$ costs

$$E = 0.165\,d_{\text{km}} + \begin{cases} m g \Delta h / 0.9 & \Delta h > 0 \\ 0.6\, m g \Delta h & \Delta h < 0 \end{cases} \quad [\text{kWh}],\qquad m = 1900\ \text{kg}$$

Drivers plug in below 35% at stops of more than 30 minutes where a charger is. Those with a charger at home plug in there below a level of their own, between 35 and 70%. Every car lives its day 40 to 100 times before the day that is kept, so that nobody charges every night. Over many draws a city charges 83 to 87% of what it drives. The rest is charged by people who pass no charger on their usual day.

**Anomalies.** Two of each kind per city, really present in the data and described by numbers calculated from it: positions that jump faster than 140 km/h, at least 15 people slowed by more than 60% on one link, and drives of more than 2.5 times the shortest path.

Everything is drawn from seeds. The same parameters give the same people, minute by minute.

## Fidelity

**Against published statistics.** A distribution passes up to a Jensen-Shannon divergence of 0.05 bit, an average within 15%. Both limits were set before the first comparison. Only residents are compared.

| Zurich | The twin | Published | Result |
|---|---|---|---|
| Car trips up to 5 km: under 1, 1 to 3, 3 to 5 km | 2, 38, 60% | 12, 57, 31% ([Städtevergleich 2021](https://www.stadt-zuerich.ch/content/dam/web/de/aktuell/publikationen/2023/staedtevergleich-mobilitaet-2021/staedtevergleich-mobilitaet-2021.pdf), table 4) | JSD 0.075, fails |
| Residents who work in Kreis 1, Enge, Altstetten, Escher Wyss, elsewhere | 51, 11, 0, 19, 19% | 15, 7, 7, 7, 64% ([Statistik Stadt Zürich, 2020](https://www.stadt-zuerich.ch/artikel/de/statistik-und-daten/wandel-der-pendlermobilitaet-mehr-zupendelnde-mehr-oev.html)) | JSD 0.224, fails |
| To work by tram and bus, bicycle, on foot, other | 19, 9, 29, 43% | 50, 20, 12, 18% (same) | JSD 0.131, fails |
| Way to work, mean | 23.8 min | 29 min (same) | fails |
| Trips per person who goes out | 2.63 | 3.24 (2.69 per resident, 83% go out) | fails |
| Main mode of all trips | | | JSD 0.000, fitted, so no evidence |

The likely cause is the assumed weight of the zones: too many workplaces in the centre, none in Altstetten, no short trips within a neighbourhood. They have not been adjusted since, because a number that was used to tune a model no longer tests it. For **Yogyakarta** no open survey with comparable numbers was found. That city is not validated.

**Against the reference population.** For any other population the lab compares radius of gyration, jump length and origin-destination matrix with the built-in one, by Jensen-Shannon divergence and Wasserstein-1 distance. Two draws of the same city differ too, so eight redraws give the bound that a redraw stays below in 99% of cases. Vuong's test compares a power law with an exponential for jumps above 1 km. The exponential wins clearly: this is not a Lévy flight, and one city is too small to show one.

**Privacy.** Each day gets the distance to the most similar day of the reference: the larger of the Hausdorff distances between their stops and between their routes. People on one network resemble each other anyway, so the share of near twins is compared with the share within the reference, and the excess is scaled as in [Anonymeter (Giomi et al., 2023)](https://doi.org/10.56553/popets-2023-0055). A population from the same seed is caught as 1,498 copies out of 1,500. No real person's movements went into the model, so this demonstrates the instrument. It is no certificate under the GDPR or the Swiss FADP.

## The anomaly radar

The radar does not see the truth. It gets a phone report every 30 seconds, about 12 m off in each direction, and the times on each link. It applies three rules (faster than 140 km/h, at least 15 people more than 60% below free speed within 30 minutes, more than 2.5 times the shortest path) and an [isolation forest](https://doi.org/10.1109/ICDM.2008.17) that says how odd a trip is among all others.

Over 24 populations with 144 hidden anomalies and 104,000 trips it found 133 and raised no false alarm. All it missed were detours just above the limit: reports every 30 seconds cut corners, so the way looks shorter. In the Yogyakarta sample it misses two of six, and says so. Real data are messier, so read this as an upper bound.

## The map and the generator

- **People** are drawn with deck.gl over MapLibre: a `TripsLayer` for the trails of the last seven minutes, an `ArcLayer` for the 70 largest flows of the hour, and dots that can be clicked. Trips are grouped by half hours, and only groups with someone on their way are drawn.
- **Time** is kept outside React. A frame redraws the map and nothing else, the panels follow eight times a second. At 1× a minute passes every second, at 10× ten, at 60× an hour.
- **The generator** runs in a web worker. Between 100 and 2,500 people, ρ and γ from 0.1 to 0.9, 10 to 80% electric cars, up to 60% visitors. Adding people keeps the ones who were there before.
- **Saved populations are the server's.** The browser sends the settings and never the people. The server makes them again from the same code and seed, so a saved run is always what its settings give. A test compares both.
- **Without WebGL** there is a flat plan on which people move as well.

## The samples

| | Zurich | Yogyakarta |
|---|---|---|
| Nodes, links, kilometres of network | 26, 47, 90 | 26, 38, 91 |
| People, trips | 1,500, 4,241 | 1,500, 4,407 |
| Largest mode by trips | Rail and transit, 36% | Motorbike, 64% |
| Way to work or study, mean | 23.4 min | 18.0 min |
| Radius of gyration over stops, mean | 1.52 km | 2.71 km |
| Electric cars | 169 | 66 |
| Energy driven, charged | 335, 358 kWh | 240, 155 kWh |

These describe the simulation. They are not findings about either city.

## What is assumed

- **The network holds the main links, not every street.** Capacities and free speeds are planning-level assumptions by type of link.
- **Zone weights and charging power are invented.** The chargers are not an inventory of real stations.
- **Mode shares.** Zurich: car 28.5%, public transport 33%, bicycle 9%, on foot 29.5% (City of Zurich, Swiss microcensus 2021). Yogyakarta: from persons counted at four crossings ([Risdiyanto et al., 2021](https://e-journal.janabadra.ac.id/index.php/TS/article/download/1365/926)), with 12% on foot and more buses and bicycles assumed.
- **CO₂ counts driving only.** Cars and motorbikes per vehicle: 138 g/km in Zurich (new cars, 2019), 246 and 86 g/km in Yogyakarta (WRI Indonesia, 2020). Electricity: 110 g/kWh in Switzerland, 870 g/kWh on the Java-Madura-Bali grid. The two cities use different sources, so compare them with care.
- **No real trajectories are used.** What can be compared with the real city is limited to published shares and averages.

## The database

| Table | What it holds |
|---|---|
| `cities`, `network_links`, `activity_zones` | The twin itself. Everyone signed in reads it, only the seeder writes it |
| `simulation_runs` | Parameters, seed, summary, fidelity metrics and the whole population as JSON |
| `trajectory_anomalies` | What was injected or found, with a point |

A trajectory is a list of links with times, not of coordinates. That keeps 1,500 days at about 0.6 MB, and lets a path be routed again when a link closes.

The server connects as `synthmove_app` and switches to `synthmove_member` for each signed-in person. Row-level security filters every query. Visitors of the demo share one account, and the same policies keep them out of each other's work.

## Different from the spec

| Spec | Here | Why |
|---|---|---|
| Tables in `public` | A schema of their own, `synthmove` | The Supabase project is shared with other apps |
| `SUPABASE_SERVICE_ROLE_KEY` | Not used | That key skips row-level security, for every app in the project |
| Next.js 15 | Next.js 16 | The current stable version, within "15+" |
| Carto Dark Matter | An obsidian style on [OpenFreeMap](https://openfreemap.org) tiles | No key, no limits on use |
| 1,200 agents per city | 1,500 | The later request |
| Rail, e-bike, EV, walk | Combustion cars as well, motorbikes in Yogyakarta | An EV share needs cars that are not electric |
| `@deck.gl/react` | deck.gl's own overlay for MapLibre | MapLibre keeps the map, and one component less has to match versions |
| GDPR / FADP certificate | An audit against the reference population, without a certificate | Nothing in the model comes from a real person, so there is nothing to certify |
| Fidelity against empirical trajectories | Against published statistics, for Zurich only | No open trajectories of either city were used |
| `is_severed` set by a click | Read-only for members | One visitor must not cut the bridge for everyone. Experiments will belong to their run |

## Run it yourself

You need Node.js 22, PostgreSQL 16 or later with PostGIS for the tests, and a Supabase project for the app.

```bash
npm install
cp .env.example .env.local    # then fill it in
npm run dev
npm test                      # against a throwaway database built from the real migrations
npm run network               # rebuild the graph from data/ and the definitions
```

1. Run the files in `supabase/migrations` in order.
2. Give the app's role a password: `alter role synthmove_app password '…'`, and put it in `DATABASE_URL`.
3. For the demo button, run `supabase/demo.sql` with a bcrypt hash of a password, and set that password as `DEMO_PASSWORD`. The first demo login fills both cities.

| Variable | Needed | What for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Sign-in |
| `DATABASE_URL` | yes | The `synthmove_app` role, through the transaction pooler |
| `DEMO_PASSWORD` | for the demo | The shared demo account |
| `APP_URL`, `NEXT_PUBLIC_GOOGLE_LOGIN` | no | A domain of your own, Google sign-in |

## Data and credits

Streets, rails and bridges: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, through [routing.openstreetmap.de](https://routing.openstreetmap.de), [BRouter](https://brouter.de) and [Transitous](https://transitous.org). Heights: EU-DEM (Copernicus) and SRTM (NASA), through [Open Topo Data](https://www.opentopodata.org).

## Author

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app). [ChronoMove](https://github.com/ANDI-BACHDAR-DD/chronomove-mie) is the sister project: it restores and protects single trajectories, this one makes whole populations.
