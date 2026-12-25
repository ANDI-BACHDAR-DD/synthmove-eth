-- SynthMove-ETH lives in its own two schemas, so it can share a Supabase project with other apps.
--   synthmove          what the app reads and writes
--   synthmove_private  helpers and server-only data
create extension if not exists postgis with schema extensions;
create schema synthmove;
create schema synthmove_private;

create table synthmove.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  full_name  text not null check (length(full_name) between 1 and 80),
  created_at timestamptz not null default now()
);

-- The three tables of the digital twin itself. Everyone who is signed in reads them, only the seeder writes them.

create table synthmove.cities (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique check (code in ('ZRH', 'JOG')),
  name            text not null check (length(name) between 2 and 80),
  time_zone       text not null,
  center_lat      double precision not null check (center_lat between -90 and 90),
  center_lng      double precision not null check (center_lng between -180 and 180),
  zoom_level      double precision not null check (zoom_level between 0 and 22),
  -- Which build of the network and the sample population is in the database. The seeder replaces older ones.
  dataset_version integer not null check (dataset_version > 0)
);

create table synthmove.network_links (
  id                uuid primary key default gen_random_uuid(),
  city_id           uuid not null references synthmove.cities (id) on delete cascade,
  -- Trajectories name links by this number, negative when travelled from to_node to from_node.
  seq               integer not null check (seq > 0),
  code              text not null check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name              text not null check (length(name) between 1 and 120),
  link_type         text not null check (link_type in ('RAIL', 'BRIDGE', 'ARTERIAL_ROAD', 'BIKE_CORRIDOR')),
  access            text[] not null check (cardinality(access) > 0 and access <@ array['MOTOR', 'TRANSIT', 'BIKE', 'WALK']),
  from_node         text not null,
  to_node           text not null check (to_node <> from_node),
  capacity_per_hour integer not null check (capacity_per_hour > 0),
  base_speed_kmh    double precision not null check (base_speed_kmh > 0 and base_speed_kmh <= 200),
  is_severed        boolean not null default false,
  geom              extensions.geometry(LineString, 4326) not null check (extensions.st_isvalid(geom)),
  length_m          double precision generated always as (extensions.st_length(geom::extensions.geography)) stored,
  unique (city_id, seq),
  unique (city_id, code)
);
create index network_links_geom on synthmove.network_links using gist (geom);

create table synthmove.activity_zones (
  id                   uuid primary key default gen_random_uuid(),
  city_id              uuid not null references synthmove.cities (id) on delete cascade,
  -- Position in the city's list, from 0. Stops in a trajectory name their zone by it.
  seq                  integer not null check (seq >= 0),
  code                 text not null check (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                 text not null check (length(name) between 1 and 120),
  zone_type            text not null check (zone_type in ('RESIDENTIAL', 'WORK_EDU', 'TRANSIT_HUB', 'COMMERCIAL', 'LEISURE')),
  node                 text not null,
  population_weight    double precision not null check (population_weight > 0),
  existing_chargers_kw integer not null default 0 check (existing_chargers_kw >= 0),
  geom                 extensions.geometry(Point, 4326) not null,
  unique (city_id, seq),
  unique (city_id, code)
);
create index activity_zones_geom on synthmove.activity_zones using gist (geom);

create table synthmove.simulation_runs (
  id                  uuid primary key default gen_random_uuid(),
  -- Null for the built-in samples, which belong to nobody.
  owner_id            uuid references synthmove.profiles (id) on delete cascade,
  city_id             uuid not null references synthmove.cities (id) on delete cascade,
  name                text not null check (length(name) between 2 and 120),
  agent_count         integer not null check (agent_count between 100 and 2500),
  rho_param           double precision not null check (rho_param between 0.1 and 0.9),
  gamma_param         double precision not null check (gamma_param between 0.1 and 0.9),
  ev_share_pct        integer not null check (ev_share_pct between 10 and 80),
  visitor_share_pct   integer not null check (visitor_share_pct between 0 and 100),
  -- With the parameters, the seed gives the same population again, person by person.
  seed                text not null check (length(seed) between 1 and 80),
  summary             jsonb not null check (jsonb_typeof(summary) = 'object'),
  -- JSD, Wasserstein, mean radius of gyration and the privacy audit. Null until the audit has been run.
  fidelity_metrics    jsonb check (jsonb_typeof(fidelity_metrics) = 'object'),
  -- One entry per agent, see src/lib/mobility/types.ts. Paths are lists of links, not of coordinates.
  trajectories_sample jsonb not null,
  is_sample           boolean not null default false,
  -- Which visitor of the shared demo account made it. Null for everyone else.
  session_key         text check (length(session_key) between 1 and 80),
  created_at          timestamptz not null default now(),
  check (is_sample = (owner_id is null)),
  check (not (is_sample and session_key is not null)),
  check (case when jsonb_typeof(trajectories_sample) = 'array' then jsonb_array_length(trajectories_sample) = agent_count else false end),
  check (octet_length(trajectories_sample::text) <= 6000000)
);
create unique index simulation_runs_one_sample_per_city on synthmove.simulation_runs (city_id) where is_sample;
create index simulation_runs_owner on synthmove.simulation_runs (owner_id, created_at desc);

create table synthmove.trajectory_anomalies (
  id               uuid primary key default gen_random_uuid(),
  run_id           uuid not null references synthmove.simulation_runs (id) on delete cascade,
  agent_code       text not null check (length(agent_code) between 1 and 40),
  anomaly_type     text not null check (anomaly_type in ('GPS_SPOOFING_JUMP', 'COLLECTIVE_BOTTLENECK', 'ROUTE_DETOUR_ANOMALY')),
  severity         text not null check (severity in ('CRITICAL', 'HIGH', 'MEDIUM')),
  observed_value   text not null check (length(observed_value) between 1 and 200),
  detected_at_time text not null check (detected_at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  details          jsonb not null check (jsonb_typeof(details) = 'object'),
  geom             extensions.geometry(Point, 4326) not null,
  unique (run_id, agent_code, anomaly_type)
);
create index trajectory_anomalies_geom on synthmove.trajectory_anomalies using gist (geom);

create table synthmove_private.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (key, window_start)
);
