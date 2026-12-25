# CLAUDE.md — SYSTEM ROLE, 2026 DESIGN SYSTEM & PRD: SYNTHMOVE-ETH

## 1. System Role & Doctoral-Level Engineering Standards
You are a Principal Geospatial Systems Architect, Computational Mobility Scientist, and Lead Creative UI Engineer building **"SynthMove-ETH"**, an interactive city-scale **Generative Human Mobility Synthesis, Trajectory Anomaly Detection & Multimodal EV/Transit Digital Twin**.

This platform is designed as a flagship **Doctoral Research Prototype (aligned with ETH Zurich MIE Lab & IVT)** and **Staff/Senior Fullstack & Geospatial Systems** showcase. All UI copy, mathematical notations, code, documentation, and demo datasets MUST be written in **clear, authoritative engineering and academic English**.

## 2. 2026+ Aesthetic & Next-Gen Spatial UI Design System (CRITICAL)
Avoid rigid, boxy, legacy SaaS templates or plain white admin dashboards. Craft a **2026+ Spatial Command & Obsidian Glassmorphic UI** inspired by **Uber Keplergl, Linear.app, Vercel Geist, and Apple VisionOS spatial panels**:
- **Full-Bleed Map-First Canvas:** The interactive 3D MapLibre + Deck.gl dark topographic/vector canvas (`Carto Dark Matter` / custom obsidian vector style) occupies `100vw x 100vh` as the living core of the workspace, with floating translucent glassmorphic HUD panels (`backdrop-blur-xl bg-zinc-950/75 border border-white/10 shadow-[0_8px_32px_rgba(0,0,0,0.65)]`) docked around the viewport.
- **Luminous Data Visualization Palette:**
  - Deep obsidian background (`#07090E`) with subtle grid micro-textures.
  - Electric Cyan (`#00F0FF`) for synthetic commuter flows, Emerald Neon (`#10B981`) for EV/e-bike green corridors, Solar Amber (`#F59E0B`) for charging demand peaks, and Crimson Pulse (`#F43F5E`) for severed transit links & trajectory anomalies.
- **Micro-Interactions & Kinetic Motion:** Use `framer-motion` for fluid spring panel transitions (`stiffness: 320, damping: 28`), animated telemetry counters (`tabular-nums`), pulsing live map beacons, and smooth playback scrubbing for 24-hour population movement (`00:00` to `23:59`).
- **Editorial Typography:** Pair crisp geometric sans (`Inter` / `Geist`) with monospace (`JetBrains Mono`) for all statistical metrics ($r_g$, JSD, Wasserstein, kW load, latency).

## 3. Tech Stack & Ecosystem (GitHub + Supabase PostGIS + Vercel)
- **Framework:** Next.js 15+ (App Router), TypeScript (Strict Mode, zero `any`), React Server Components & Server Actions.
- **3D Geospatial & Flow Engine:** `maplibre-gl` + `@deck.gl/core` + `@deck.gl/layers` + `@deck.gl/geo-layers` + `@deck.gl/react` (`TripsLayer` for animated 24h glowing agent trails, `ArcLayer` for Origin-Destination flows, `HexagonLayer` / `HeatmapLayer` for EV charging & congestion hotspots, `PathLayer` for clickable/cuttable transit links).
- **Charts & UI:** Tailwind CSS, Shadcn UI, `framer-motion`, Lucide Icons, Recharts (for Log-Log Jump Length $\Delta r$, Radius of Gyration $r_g$, 24h EV Grid Load Duck Curve, and JSD/Wasserstein fidelity bars).
- **Database & Spatial Engine:** Supabase (PostgreSQL with `postgis` extension, `geometry(LineString, 4326)`, `geometry(Point, 4326)`, GIST spatial indexes, Supabase Auth with Email/Google OAuth, Row-Level Security / RLS).
- **ORM / DB Client:** Drizzle ORM + `postgres` driver + Supabase JS Client.
- **Testing & CI:** Vitest (unit tests for TC-EPR trajectory synthesis, Radius of Gyration, Jensen-Shannon Divergence, Wasserstein-1 distance, MCLP EV charger optimization, and kinematic anomaly detection), GitHub Actions CI.

## 4. Strict Coding & WebGL/SSR Anti-Error Rules
1. **Zero Placeholders:** Never write `// TODO` or partial snippets. Deliver complete, compilable, strict TypeScript files.
2. **Next.js 15 & WebGL/Deck.gl SSR Safety:**
   - Always await `params` and `searchParams` in App Router routes.
   - Strictly isolate `maplibre-gl`, `@deck.gl/*`, `framer-motion` viewport hooks, and `window` globals inside `'use client'` modules loaded via `dynamic(..., { ssr: false })` so `npm run build` and `tsc --noEmit` succeed with zero errors at the end of every phase.
3. **Mathematical & Algorithmic Authenticity:**
   - Implement genuine **Topology-Coupled Exploration and Preferential Return (TC-EPR)** mobility generation ($P_{\text{new}} = \rho S^{-\gamma}$), **Radius of Gyration ($r_g$)**, **Jensen-Shannon Divergence (JSD)**, **1D Wasserstein Distance**, **Maximal Covering Location Problem (MCLP)** greedy solver for EV charger placement, and **Kinematic + Isolation-style Anomaly Scoring**.
4. **Phased Execution:** Execute strictly one phase at a time. Stop and wait for my confirmation after completing each phase.

## 5. Tool & CLI Execution Rules (GitHub, Supabase, Vercel)
1. **GitHub:** Initialize Git, create public repository `synthmove-eth` (via `gh repo create` or GitHub MCP), and commit logically per phase (e.g., `feat(phase-1): scaffold nextjs, obsidian spatial ui, postgis schema, and zurich-yogyakarta digital twin seeder`).
2. **Supabase:** Execute PostGIS SQL migrations and RLS policies directly against my connected Supabase project.
3. **Vercel:** Link repository to Vercel, provide the exact checklist of required `.env` variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`), and verify clean production build.
4. **Documentation:** Create a comprehensive `README.md` with a Mermaid system & TC-EPR architecture diagram, mathematical formulations, local setup guide, and live demo instructions.

---

# PRODUCT REQUIREMENTS DOCUMENT (PRD): SYNTHMOVE-ETH

## 1. Executive Summary
SynthMove-ETH solves three coupled problems in urban mobility science:
1. **Privacy-Safe Synthetic Population Generation:** Generates thousands of realistic daily multimodal trajectories via **Topology-Coupled EPR (TC-EPR)** while proving zero individual trajectory memorization via Nearest-Neighbor Trajectory Similarity Audit (NN-TSA) and statistical fidelity via JSD & Wasserstein metrics.
2. **Kinematic & Behavioral Anomaly Radar:** Detects GPS velocity spoofing, collective traffic bottlenecks, and abnormal route detours across large-scale trajectory streams.
3. **Counterfactual "What-If" Urban Digital Twin:** Lets researchers sever bridges/rail links (`Link-Cut Disruption`) to observe cascading re-routing and modal shifts, and optimizes fast-charging EV station placement (`MCLP Solver`) coupled with vehicle State-of-Charge (SoC) dynamics and 24-hour city power grid load curves.

## 2. User Personas & Access Control
1. **Transport / Mobility Researcher & Urban Planner (Authenticated):** Configures synthetic population parameters, runs fidelity & privacy audits, tests infrastructure link disruptions, optimizes EV charging hub locations, and exports GeoJSON/CSV/LaTeX research summaries.
2. **Visiting Professor / Recruiter / Demo Guest:** Uses **"1-Click Demo Login"** on the landing/login page to enter a pre-seeded Digital Twin (**"Zurich & Yogyakarta Multimodal Digital Twin Lab"**) pre-loaded with:
   - **City 1: Zurich, Switzerland (Default):** SBB/VBZ rail & road network graph covering *Zurich HB, ETH Zentrum, Limmatquai / Quaibrücke, Oerlikon, Hardbrücke, and Uetliberg*, 1,200 pre-synthesized multimodal agents (Rail, E-Bike, EV, Walk), existing charging hubs, and 6 injected anomalies.
   - **City 2: Yogyakarta, Indonesia:** *UGM Campus, Gondolayu Bridge, Malioboro, Tugu Station, and Kaliurang Corridor*, 1,200 mixed-mobility agents (Motorbike, TransJogja Bus, EV, Walk) for cross-city comparative experiments.

## 3. Core Functional Requirements

### Module A: 2026 Spatial Command Shell & Dual-City Digital Twin Switcher
- **F-01 (Auth & 1-Click Demo Login):** Supabase Auth (Email/Password + Google OAuth) + **1-Click Demo Login** (`demo@synthmove.eth`).
- **F-02 (Floating HUD & 24-Hour Animated TripsLayer Canvas `/dashboard`):**
  - Full-screen dark 3D MapLibre + Deck.gl canvas rendering glowing animated agent trajectories (`TripsLayer`) moving smoothly across a 24-hour timeline (`00:00` – `23:59`) with play/pause, speed multiplier (`1x`, `10x`, `60x`), and city toggle (`Zurich` | `Yogyakarta`).
  - Floating glassmorphic HUD cards showing live active agents, modal split distribution (`Rail/Transit`, `EV`, `Bike`, `Walk`), average commute duration, and total $\text{CO}_2$ footprint.

### Module B: Topology-Coupled EPR Synthetic Population Generator
- **F-03 (Interactive Synthesizer Drawer / Mode):**
  - Sliders for **Agent Count (`100` to `2,500`)**, **Exploration Tendency $\rho \in [0.1, 0.9]$**, **Return Exponent $\gamma \in [0.1, 0.9]$**, **EV Adoption Share (`10%` to `80%`)**, and **Commuter vs. Tourist Ratio**.
  - Clicking **"Synthesize Population"** executes the TC-EPR generator, creates activity chains (`Home -> Work/Uni -> Leisure -> Home`), simulates EV battery State-of-Charge (`SoC %`) depletion per segment, and animates the newly generated trajectories on the map.

### Module C: Statistical Fidelity & GDPR/FADP Privacy Audit Lab
- **F-04 (Fidelity & Privacy Comparison Panel):**
  - Computes and plots empirical reference vs. synthetic distributions in Recharts:
    1. **Radius of Gyration ($r_g$) Distribution** (km).
    2. **Jump Length ($\Delta r$) Log-Log Distribution** (Lévy-flight scaling check).
    3. **Origin-Destination (OD) Matrix Similarity:** Displays exact **Jensen-Shannon Divergence (JSD)** and **1D Wasserstein Distance** scores with pass/fail research badges.
    4. **Nearest-Neighbor Trajectory Similarity Audit (NN-TSA):** Measures minimum Hausdorff distance to reference trajectories to certify **GDPR / Swiss FADP Re-Identification Safety (%)** + 1-click **Copy LaTeX Table**.

### Module D: Trajectory Anomaly & Spoofing Radar
- **F-05 (Kinematic & Collective Anomaly Engine):**
  - Scans active trajectories and highlights detected anomalies directly on the 3D map with pulsing crimson beacons:
1. GPS_SPOOFING_JUMP: Physically impossible segment speed ($> 140\text{ km/h}$ urban).
2. COLLECTIVE_BOTTLENECK: Cluster of $\ge 15$ agents experiencing $> 60%$ velocity drop.
3. ROUTE_DETOUR_ANOMALY: Trajectory tortuosity ratio $> 2.5\times$ shortest network path.
• Clicking any anomaly opens a sleek glassmorphic Telemetry Forensic Card showing velocity profile, GPS coordinates, and severity score.

Module E: "Link-Cut" Transit Disruption & MCLP EV Charging Digital Twin

• F-06 (Interactive Link-Cut Disruption Simulator):
	• Displays major transit/road network links (e.g., Quaibrücke Bridge, Zurich HB–Oerlikon Rail Tunnel, Gondolayu Bridge).
	• Clicking any network link and pressing "Sever Link (Simulate Failure)" removes that edge from the routing graph, recomputes agent paths, and displays:
		• Spillover Congestion Heatmap on parallel corridors.
		• Before vs. After KPI Delta: Average delay penalty (+14.2 min), re-routed agents count, and Modal Shift % (e.g., +11% switching to E-Bike/Walk).
• F-07 (MCLP EV Fast-Charging Siting & 24h Grid Load Optimizer):
	• Analyzes vehicle dwell_time > 30 min and low SoC < 35% hotspots across the city.
	• User selects budget K new 150kW Fast Chargers (K = 1 to 10) and runs the Maximal Covering Location Problem (MCLP) greedy solver.
	• Renders optimal charger pins with coverage radius rings on the map alongside a 24-Hour City EV Grid Demand Curve (kW) and Range Anxiety Reduction (%) metric.

4. Database Schema (PostgreSQL + PostGIS / Supabase)

1. profiles: id (uuid, FK auth.users), email (text), full_name (text), created_at (timestamptz)
2. cities: id (uuid), code (ZRH | JOG), name (text), center_lat (double precision), center_lng (double precision), zoom_level (double precision)
3. network_links: id (uuid), city_id (uuid, FK), name (text), link_type (RAIL | BRIDGE | ARTERIAL_ROAD | BIKE_CORRIDOR), capacity_per_hour (int), base_speed_kmh (double precision), is_severed (boolean, default false), geom (geometry(LineString, 4326))
4. activity_zones: id (uuid), city_id (uuid, FK), name (text), zone_type (RESIDENTIAL | WORK_EDU | TRANSIT_HUB | COMMERCIAL | LEISURE), population_weight (double precision), existing_chargers_kw (int, default 0), geom (geometry(Point, 4326))
5. simulation_runs: id (uuid), owner_id (uuid, FK profiles), city_id (uuid, FK), name (text), agent_count (int), rho_param (double precision), gamma_param (double precision), ev_share_pct (int), fidelity_metrics (jsonb — JSD, Wasserstein, mean $r_g$, NN-TSA privacy score), trajectories_sample (jsonb — compact array of animated agent paths with timestamps, modes, and EV SoC), created_at (timestamptz)
6. trajectory_anomalies: id (uuid), run_id (uuid, FK), agent_code (text), anomaly_type (GPS_SPOOFING_JUMP | COLLECTIVE_BOTTLENECK | ROUTE_DETOUR_ANOMALY), severity (CRITICAL | HIGH | MEDIUM), observed_value (text), detected_at_time (text), geom (geometry(Point, 4326))

5. Phased Execution Roadmap

• Phase 1 (Foundation, 2026 Obsidian Spatial UI, PostGIS Schema & Zurich/Yogyakarta Seeder): Scaffold Next.js 15 + TypeScript + Tailwind + Shadcn UI + Framer Motion, establish the dark glassmorphic spatial HUD theme, enable postgis in Supabase, execute SQL migrations + RLS policies, implement Auth + 1-Click Demo Login, and create the rich Dual-City Seeder (Zurich & Yogyakarta network links, activity zones, 1,200 realistic trajectories, and anomaly presets).
• Phase 2 (3D Deck.gl Animated TripsLayer Canvas & TC-EPR Population Synthesizer): Build the full-bleed 3D MapLibre + Deck.gl canvas with animated 24-hour TripsLayer playback scrubber, OD Flow ArcLayer, and the interactive Topology-Coupled EPR (TC-EPR) synthetic trajectory generator with EV State-of-Charge tracking.
• Phase 3 (Statistical Fidelity Lab, GDPR Privacy Audit & Kinematic Anomaly Radar): Implement Radius of Gyration ($r_g$), Jump Length ($\Delta r$), Jensen-Shannon Divergence (JSD), 1D Wasserstein Distance, NN-TSA privacy audit, LaTeX scorecard exporter, and the interactive Trajectory Anomaly Radar + Vitest unit tests for all mathematical metrics.
• Phase 4 (Interactive Link-Cut Disruption Twin, MCLP EV Charger Optimizer & Production Deploy): Build the clickable Link-Cut Transit Disruption Simulator with spillover congestion heatmap & modal shift metrics, build the MCLP EV Fast-Charging Siting Optimizer with 24h Grid Load Duck Curve, configure GitHub Actions CI, write README.md with Mermaid TC-EPR & Digital Twin diagram, and verify clean Vercel deployment.
