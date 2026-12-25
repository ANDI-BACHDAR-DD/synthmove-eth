# SynthMove-ETH

A digital twin with people who do not exist. It generates one day in the life of 1,500 synthetic residents and visitors of Zurich, and of 1,500 in Yogyakarta, on a real multimodal network: rail, trams and buses, cars, motorbikes, bicycles and feet. The aim is to test infrastructure without following anyone: cut a bridge or place a charger, and see what becomes of their day.

![Central Zurich in 3D with synthetic people on their way](docs/zurich.webp)

**Status: all four phases are in place.** The network, the population model, the animated 3D map, the generator, the fidelity and privacy audit, the anomaly radar, the link-cut simulator and the charger siting.

**How far to trust it.** The model passes none of four independent checks against published statistics of Zurich, one of them by a hair. It has too few short car trips, too few people on trams and bicycles to work, too few trips per person, and a way to work that is 4 minutes too short. Its experiments compare one synthetic day with another. They are not forecasts. See [Fidelity](#fidelity).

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

Drivers plug in below 35% at stops of more than 30 minutes where a charger is. Those with a charger at home plug in there below a level of their own, between 35 and 70%. Every car lives its day 40 to 100 times before the day that is kept, so that nobody charges every night. Over many draws a city charges about 83% of what it drives. The rest is charged by people who pass no charger on their usual day.

**Anomalies.** Two of each kind per city, really present in the data and described by numbers calculated from it: positions that jump faster than 140 km/h, at least 15 people slowed by more than 60% on one link, and drives of more than 2.5 times the shortest path.

Everything is drawn from seeds. The same parameters give the same people, minute by minute.

## Fidelity

**Against published statistics.** A distribution passes up to a Jensen-Shannon divergence of 0.05 bit, an average within 15%. Both limits were set before the first comparison. Visitors count only where a row says so.

| Zurich | The twin | Published | Source | Result |
|---|---|---|---|---|
| Car trips of residents up to 5 km: under 1, 1 to 3, 3 to 5 km | 1, 34, 65% | 12, 57, 31% | [A], table 4, p. 17 | JSD 0.102, fails |
| Residents to work by tram and bus, bicycle, on foot, other | 17, 8, 26, 48% | 50, 20, 12, 18% | [B] | JSD 0.150, fails |
| Way of residents to work, mean | 24.6 min | 29 min | [B] | 15.1% off, fails narrowly |
| Trips per resident who goes out | 2.63 | 3.23 | [A], figure 17, p. 15, and [C], G3.1.1, p. 17 | 18% off, fails |
| Where residents work: Kreis 1, Enge, Altstetten, Escher Wyss, elsewhere | 16, 6, 7, 6, 64% | 15, 7, 7, 7, 64% | [B] | JSD 0.000, fitted, so no evidence |
| Trips in the city, whoever makes them, by car, public transport, bicycle, on foot | 31, 33, 8, 28% | 28, 33, 9, 29% | [A], figure 21, p. 19 | JSD 0.001, fitted, so no evidence |
| Trips of residents, by car, public transport, bicycle, on foot | 36, 29, 8, 28% | 25, 25, 11, 38% | [A], figure 20, p. 18 | JSD 0.015, other scope, not a test |

- **[A]** Städtekonferenz Mobilität (2023): [Städtevergleich Mobilität 2021](https://www.stadt-zuerich.ch/content/dam/web/de/aktuell/publikationen/2023/staedtevergleich-mobilitaet-2021/staedtevergleich-mobilitaet-2021.pdf).
- **[B]** City of Zurich: [Wandel der Pendlermobilität](https://www.stadt-zuerich.ch/artikel/de/statistik-und-daten/wandel-der-pendlermobilitaet-mehr-zupendelnde-mehr-oev.html), from the structural survey 2020 of the Federal Statistical Office.
- **[C]** Federal Statistical Office and Federal Office for Spatial Development (2023): [Mobilitätsverhalten der Bevölkerung. Ergebnisse des Mikrozensus Mobilität und Verkehr 2021](https://www.are.admin.ch/dam/de/sd-web/tyvYsyXwxXbT/mzmv-hauptbericht2021.pdf). ISBN 978-3-303-11271-7, number 840-2100.

**What is worked out here, and not printed there.** Car trips: 5, 24 and 13% of all car trips, scaled to 100% without the 59% above 5 km. Trips: 2.69 per resident, divided by the 83.4% of the Swiss population who leave home on a day. Main modes: 1% by other means is left out. To work: "other" is what the three named modes leave. The report of [C] has no numbers for the city itself, only for the canton and the agglomeration.

**Two scopes of the main mode.** The city publishes two. One counts trips that start or end in the city, whoever makes them, commuters from outside included. The other counts trips of residents, anywhere in Switzerland. The twin holds everyone who is in the city and nothing outside it, so it is fitted to the first, trip by trip. An earlier version fitted the share of people instead of trips, and compared it with residents only.

**2021 was a year of the pandemic.** [The city itself advises](https://www.stadt-zuerich.ch/de/aktuell/medienmitteilungen/2023/06/230605a.html) against reading long-term trends from these data. Public transport had 41% of the trips in the city in 2015 and 33% in 2021 ([A], figure 21).

**What was changed after the first comparison.** At first all five independent checks failed, among them the workplaces: 51% were in Kreis 1, where 15% are. The workplaces were then fitted to the published shares, which took that check out of the test. Later the main modes were fitted to trips instead of people. In between, the way to work passed at 25.1 minutes. It now misses the limit of 15% by 0.1 points. Neither the limit nor the model was moved to win it back. The likely cause of the other failures is the network: with main links only, there are few short trips within a neighbourhood. For **Yogyakarta** no open survey with comparable numbers was found. That city is not validated.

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
| Quaibrücke, Zurich | 287 | 266 | 21 | 0 | 13.6 min a day | 65 h |
| Limmat crossing at Wipkingen, Zurich | 491 | 414 | 77 | 0 | 11.3 min a day | 122 h |
| Uetliberg line, Zurich | 141 | 0 | 0 | 141 | | |
| Gondolayu Bridge, Yogyakarta | 593 | 553 | 40 | 0 | 8.2 min a day | 93 h |

Every link of both cities is cut once in the tests, and nobody ever gains time. What the model leaves out: people do not leave earlier, stay at home or choose another place, and trams do not get full. So read the numbers as a comparison between links, more than as the delay of a real closure.

## Placing chargers

Demand is where a car is parked for more than 30 minutes below 35% and finds no charger, averaged over 60 days. Candidates lie every 250 m or so along main roads. With $K$ chargers, the maximal covering location problem ([Church and ReVelle, 1974](https://doi.org/10.1007/BF01942293)) is

$$\max \sum_i w_i\, y_i \quad \text{s.t.} \quad y_i \le \sum_{j:\, d_{ij} \le R} x_j,\quad \sum_j x_j = K,\quad x_j, y_i \in \{0, 1\}$$

The greedy choice covers at least $1 - 1/e = 63\%$ of what the best one could. On small random cases a test compares it with every possible choice. Then the cars live their 60 days again with the new chargers. Range anxiety is the share of days on which a battery falls below 20%.

| Within 600 m | Low batteries that find a charger | Days below 20% | Peak per 1,000 electric cars |
|---|---|---|---|
| Zurich, today | 32% | 2.6% | 387 kW |
| Zurich, 4 more | 63% | 0.9% | 511 kW |
| Zurich, 10 more | 98% | 0.0% | 648 kW |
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
| Largest mode by trips | Rail and transit, 33% | Motorbike, 65% |
| Way to work or study, mean | 24.2 min | 18.0 min |
| Radius of gyration over stops, mean | 1.59 km | 2.71 km |
| Electric cars | 207 | 66 |
| Energy driven, charged | 434, 524 kWh | 240, 155 kWh |

On a single day a city can charge more or less than it drives. These describe the simulation. They are not findings about either city.

## What is assumed

- **The network holds the main links, not every street.** Capacities and free speeds are planning-level assumptions by type of link.
- **Zone weights and charging power are invented.** The chargers are not an inventory of real stations.
- **Mode shares.** Shares of trips, not of people. Zurich: car 28%, public transport 33%, bicycle 9%, on foot 29% of all trips that start or end in the city (see [Fidelity](#fidelity)). Yogyakarta: from persons counted at four crossings ([Risdiyanto et al., 2021](https://e-journal.janabadra.ac.id/index.php/TS/article/download/1365/926)), with 12% on foot and more buses and bicycles assumed.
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
| Charging "dwell over 30 min and SoC below 35%" on one day | The same rule over 60 days | One day of 66 to 207 cars has too few sessions for a map or a curve |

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

## Author and use of AI

[Andi Bachdar DD](https://andi-bachdar-dd.vercel.app), on [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380). [ChronoMove](https://github.com/ANDI-BACHDAR-DD/chronomove-mie) is the sister project: it restores and protects single trajectories, this one makes whole populations.

Andi Bachdar DD defined the research questions, the specification and the scope, and is responsible for the results. The code was written with an AI coding assistant (Claude), checked with 119 automated tests and compared with published statistics.
