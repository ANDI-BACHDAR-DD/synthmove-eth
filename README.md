# SynthMove-ETH

A digital twin with people who do not exist. It generates one day in the life of 1,500 synthetic residents and visitors of Zurich, and of 1,500 in Yogyakarta, on a real multimodal network: rail, trams and buses, cars, motorbikes, bicycles and feet. The aim is to test infrastructure without following anyone: cut a bridge or place a charger, and see what becomes of their day.

![Central Zurich in 3D with synthetic people on their way](docs/zurich.webp)

**Status: all four phases are in place.** The network, the population model, the animated 3D map, the generator, the fidelity and privacy audit, the anomaly radar, the link-cut simulator and the charger siting.

**How far to trust it.** The model passes one of four independent checks against published statistics of Zurich. It has too few short car trips, too few people on trams and bicycles to work, and too few trips per person. Its experiments compare one synthetic day with another. They are not forecasts. See [Fidelity](#fidelity).

**Try this** on the live site, no sign-up needed:
- Press "Open the live demo". Choose "Street" under the map, then press H to clear the panels. The day starts at 07:00, and at 60× it passes in 24 seconds.
- Press "Cut a link" and cut Quaibrücke. Switch between "Normal day" and "With the cut" to see where people go instead.
- Press "Place chargers", raise the number from 4 to 10, and tick "Charge at home after 23:00". The load curve moves.
- Click a moving dot: its day, its route and its battery open beside the map, and the camera can follow it.
- Press "Open the fidelity lab" to see what the model gets right and wrong. Copy the scorecard as a LaTeX table.
- Press "Synthesize", set the electric share to 80%, and run the same experiments on the new city.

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
  C --> X[Cut links<br/>reroute, reconsider the mode, congest]
  X -->|closed links| R
  X --> K[Before and after<br/>delay, modes, spillover]
  C --> Y[Place chargers<br/>greedy MCLP] --> L[24 h load curve<br/>and range anxiety]
  B --> Y
```

## The model

**Exploration and preferential return**, after [Song et al. (2010)](https://doi.org/10.1038/nphys1760). Someone who knows $S$ places goes somewhere new with probability

$$P_{\text{new}} = \rho\, S^{-\gamma}$$

and otherwise returns to a known place, in proportion to how often they were there. Everyone lives through 14 days before the day that is kept. A test checks the growth this implies, $S(n) \sim n^{1/(1+\gamma)}$.

**Coupled to the topology.** A new place $j$ is drawn from $i$ with weight $w_j\, e^{-t_{ij}/\tau}$, where $t_{ij}$ is the travel time by the faster of car and public transport over the links that are open. Closing a link changes $t_{ij}$, and with it workplaces, outings, modes and routes. What cannot be reached is not chosen.

**One main mode per day**, by a multinomial logit on the mean minutes per trip, $V_m = c_m - 0.07\,\bar t_m$. The constants $c_m$ are fitted to target shares with `npm run calibrate`.

**Batteries.** A link of length $d$ that climbs $\Delta h$ costs

$$E = 0.165\,d_{\text{km}} + \begin{cases} m g \Delta h / 0.9 & \Delta h > 0 \\ 0.6\, m g \Delta h & \Delta h < 0 \end{cases} \quad [\text{kWh}],\qquad m = 1900\ \text{kg}$$

Drivers plug in below 35% at stops of more than 30 minutes where a charger is. Those with a charger at home plug in there below a level of their own, between 35 and 70%. Every car lives its day 40 to 100 times before the day that is kept, so that nobody charges every night. Over many draws a city charges 82 to 83% of what it drives. The rest is charged by people who pass no charger on their usual day.

**Anomalies.** Two of each kind per city, really present in the data and described by numbers calculated from it: positions that jump faster than 140 km/h, at least 15 people slowed by more than 60% on one link, and drives of more than 2.5 times the shortest path.

Everything is drawn from seeds. The same parameters give the same people, minute by minute.

## Fidelity

**Against published statistics.** A distribution passes up to a Jensen-Shannon divergence of 0.05 bit, an average within 15%. Both limits were set before the first comparison. Only residents are compared.

| Zurich | The twin | Published | Result |
|---|---|---|---|
| Car trips up to 5 km: under 1, 1 to 3, 3 to 5 km | 1, 34, 65% | 12, 57, 31% ([Städtevergleich 2021](https://www.stadt-zuerich.ch/content/dam/web/de/aktuell/publikationen/2023/staedtevergleich-mobilitaet-2021/staedtevergleich-mobilitaet-2021.pdf), table 4) | JSD 0.106, fails |
| To work by tram and bus, bicycle, on foot, other | 19, 7, 27, 47% | 50, 20, 12, 18% ([Statistik Stadt Zürich, 2020](https://www.stadt-zuerich.ch/artikel/de/statistik-und-daten/wandel-der-pendlermobilitaet-mehr-zupendelnde-mehr-oev.html)) | JSD 0.144, fails |
| Way to work, mean | 25.1 min | 29 min (same) | passes |
| Trips per person who goes out | 2.63 | 3.24 (2.69 per resident, 83% go out) | fails |
| Residents who work in Kreis 1, Enge, Altstetten, Escher Wyss, elsewhere | 16, 6, 7, 6, 64% | 15, 7, 7, 7, 64% (same) | JSD 0.000, fitted, so no evidence |
| Main mode of all trips | | | JSD 0.002, fitted, so no evidence |

**What was changed after the first comparison.** At first all five independent checks failed, among them the workplaces: 51% were in Kreis 1, where 15% are. The workplaces were then fitted to the published shares, which took that check out of the test. The way to work passes since. The two distributions that still fail got slightly worse (0.075 to 0.106 and 0.131 to 0.144), and nothing was tuned to hide it. The likely cause is the network: with main links only, there are few short trips within a neighbourhood. For **Yogyakarta** no open survey with comparable numbers was found. That city is not validated.

**Against the reference population.** For any other population the lab compares radius of gyration, jump length and origin-destination matrix with the built-in one, by Jensen-Shannon divergence and Wasserstein-1 distance. Two draws of the same city differ too, so a permutation test gives the bound: the people of both populations are shuffled between them 999 times, with a Bonferroni correction for five numbers. Over 300 independent pairs it raised a false alarm in 4 (1.3%, nominal 1%). The Zurich reference happens to be an unusual draw (mean radius 2.2 standard deviations below 300 others), so 5 of 60 new draws differ from it, and the lab says so. Its seed was not changed. Vuong's test compares a power law with an exponential for jumps above 1 km. The exponential wins clearly: this is not a Lévy flight, and one city is too small to show one.

**Privacy.** Each day gets the distance to the most similar day of the reference: the larger of the Hausdorff distances between their stops and between their routes. People on one network resemble each other anyway, so the share of near twins is compared with the share within the reference, and the excess is scaled as in [Anonymeter (Giomi et al., 2023)](https://doi.org/10.56553/popets-2023-0055). A population from the same seed is caught as 1,498 copies out of 1,500. No real person's movements went into the model, so this demonstrates the instrument. It is no certificate under the GDPR or the Swiss FADP.

## The anomaly radar

The radar does not see the truth. It gets a phone report every 30 seconds, about 12 m off in each direction, and the times on each link. It applies three rules (faster than 140 km/h, at least 15 people more than 60% below free speed within 30 minutes, more than 2.5 times the shortest path) and an [isolation forest](https://doi.org/10.1109/ICDM.2008.17) that says how odd a trip is among all others.

Over 24 populations with 144 hidden anomalies and 104,000 trips it found 135 and raised no false alarm. All it missed were detours just above the limit: reports every 30 seconds cut corners, so the way looks shorter. In the Yogyakarta sample it misses two of six, and says so. Real data are messier, so read this as an upper bound.

## Cutting a link

The same people live the same day without the link. Each keeps their home, places and times of departure.

1. **Another way.** Whoever used the link takes the fastest open path of their mode.
2. **Another mode.** People have tastes the model does not see. They are drawn once per person, given what that person chose before (Gumbel errors, truncated so that the mode in use was the best). Then the new travel times decide. So nobody switches without a reason, and over many people the shares become those of the logit for the new times. A test checks both.
3. **Congestion.** Roads slow down with their volume $v$ and capacity $c$, after the function of the Bureau of Public Roads:

$$t = t_0\left(1 + 0.15\,(v/c)^4\right)$$

The sample is 1,500 people, so volumes are scaled until the busiest road of the normal day runs at its capacity in the peak hour. That is an assumption, and it sets how strong the spillover is. The hidden jams and detours are left out of both days.

| Cut | Used it | Another way | Another mode | Cannot get there | Extra time of those who take another way | Lost by everyone |
|---|---|---|---|---|---|---|
| Quaibrücke, Zurich | 283 | 261 | 22 | 0 | 13.7 min a day | 65 h |
| Limmat crossing at Wipkingen, Zurich | 488 | 410 | 78 | 0 | 11.6 min a day | 124 h |
| Uetliberg line, Zurich | 141 | 0 | 0 | 141 | | |
| Gondolayu Bridge, Yogyakarta | 591 | 550 | 41 | 0 | 8.3 min a day | 93 h |

Every link of both cities is cut once in the tests, and nobody ever gains time. What the model leaves out: people do not leave earlier, stay at home or choose another place, and trams do not get full. So read the numbers as a comparison between links, more than as the delay of a real closure.

## Placing chargers

Demand is where a car is parked for more than 30 minutes below 35% and finds no charger, averaged over 60 days. Candidates lie every 250 m or so along main roads. With $K$ chargers, the maximal covering location problem ([Church and ReVelle, 1974](https://doi.org/10.1007/BF01942293)) is

$$\max \sum_i w_i\, y_i \quad \text{s.t.} \quad y_i \le \sum_{j:\, d_{ij} \le R} x_j,\quad \sum_j x_j = K,\quad x_j, y_i \in \{0, 1\}$$

The greedy choice covers at least $1 - 1/e = 63\%$ of what the best one could. On small random cases a test compares it with every possible choice. Then the cars live their 60 days again with the new chargers. Range anxiety is the share of days on which a battery falls below 20%.

| Within 600 m | Low batteries that find a charger | Days below 20% | Peak per 1,000 electric cars |
|---|---|---|---|
| Zurich, today | 33% | 2.5% | 386 kW |
| Zurich, 4 more | 65% | 0.8% | 508 kW |
| Zurich, 10 more | 98% | 0.0% | 600 kW |
| Yogyakarta, today | 37% | 3.0% | 926 kW |
| Yogyakarta, 4 more | 91% | 0.2% | 1,589 kW |

"Today" means the invented chargers of the twin. A car takes 100 kW on average from a 150 kW charger. Queues are not modelled, and Yogyakarta has only 66 electric cars, so its peak is a rough number.

## The map and the generator

- **The city** is a dark model with real building outlines and heights from OpenStreetMap, and shaded relief. Where no height is mapped, a default is used. The camera shows the network, the city or the street, turns around it, or follows a person.
- **People** are drawn with deck.gl over MapLibre: a `TripsLayer` for the trails of the last seven minutes, an `ArcLayer` for the 70 largest flows of the hour, and dots that can be clicked. Trips are grouped by half hours, and only groups with someone on their way are drawn.
- **Time** is kept outside React. A frame redraws the map and nothing else, the panels follow eight times a second. At 1× a minute passes every second, at 10× ten, at 60× an hour.
- **The generator** runs in a web worker. Between 100 and 2,500 people, ρ and γ from 0.1 to 0.9, 10 to 80% electric cars, up to 60% visitors. Adding people keeps the ones who were there before.
- **Saved populations are the server's.** The browser sends the settings and never the people. The server makes them again from the same code and seed, so a saved run is always what its settings give. A test compares both.
- **The experiments** run in the browser in less than a tenth of a second, so they follow every move of a control. They are not saved.
- **Without WebGL** there is a flat plan on which people move as well.

## The samples

| | Zurich | Yogyakarta |
|---|---|---|
| Nodes, links, kilometres of network | 26, 47, 90 | 26, 38, 91 |
| People, trips | 1,500, 4,241 | 1,500, 4,407 |
| Largest mode by trips | Rail and transit, 35% | Motorbike, 64% |
| Way to work or study, mean | 24.6 min | 18.0 min |
| Radius of gyration over stops, mean | 1.59 km | 2.71 km |
| Electric cars | 188 | 66 |
| Energy driven, charged | 393, 524 kWh | 240, 155 kWh |

On a single day a city can charge more or less than it drives. These describe the simulation. They are not findings about either city.

## What is assumed

- **The network holds the main links, not every street.** Capacities and free speeds are planning-level assumptions by type of link.
- **Zone weights and charging power are invented.** The chargers are not an inventory of real stations.
- **Mode shares.** Zurich: car 28.5%, public transport 33%, bicycle 9%, on foot 29.5% (City of Zurich, Swiss microcensus 2021). Yogyakarta: from persons counted at four crossings ([Risdiyanto et al., 2021](https://e-journal.janabadra.ac.id/index.php/TS/article/download/1365/926)), with 12% on foot and more buses and bicycles assumed.
- **Congestion** uses a volume scale that makes the busiest road run at capacity in the peak hour.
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
| `is_severed` set by a click | Read-only for members | One visitor must not cut the bridge for everyone. Cuts live in the browser of whoever makes them |
| Whole-city electricity as a duck curve | The load of electric cars alone, per 1,000 cars | No open hourly load of the two cities was used, and the sample is 1,500 people |
| Charging "dwell over 30 min and SoC below 35%" on one day | The same rule over 60 days | One day of 66 to 188 cars has too few sessions for a map or a curve |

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

Streets, rails and bridges: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, through [routing.openstreetmap.de](https://routing.openstreetmap.de), [BRouter](https://brouter.de) and [Transitous](https://transitous.org). Heights: EU-DEM (Copernicus) and SRTM (NASA), through [Open Topo Data](https://www.opentopodata.org). Base map and buildings: [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org), data from OpenStreetMap. Relief: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) on AWS.

## Author

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app), on [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380). [ChronoMove](https://github.com/ANDI-BACHDAR-DD/chronomove-mie) is the sister project: it restores and protects single trajectories, this one makes whole populations.
