-- Access model:
--   synthmove_app     the server's login role: sign-in and the seeder.
--   synthmove_member  no login. The server switches to it (SET LOCAL ROLE) for every query made for a signed-in user, and
--                     row-level security limits it to that person's own runs, the samples and the digital twin itself.
--   anon, authenticated  Supabase's browser roles get nothing here.
do $$ begin
  if not exists (select from pg_roles where rolname = 'synthmove_member') then create role synthmove_member nologin; end if;
  if not exists (select from pg_roles where rolname = 'synthmove_app') then create role synthmove_app login noinherit; end if;
end $$;
grant synthmove_member to synthmove_app;

revoke all on schema synthmove, synthmove_private from public;
grant usage on schema synthmove, synthmove_private to synthmove_app, synthmove_member;
grant usage on schema extensions to synthmove_app, synthmove_member;

-- Who is asking. Both settings are made by the server, inside the transaction.
create function synthmove_private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
create function synthmove_private.visit() returns text language sql stable set search_path = '' as $$
  select nullif(current_setting('app.session_key', true), '')
$$;

-- The two rules behind the policies on runs. Read: the samples, your own, and in the demo account only what this visitor made.
-- Write: your own, without the samples, and only with this visitor's mark on it.
create function synthmove_private.readable(p_owner uuid, p_session text, p_sample boolean) returns boolean language sql stable set search_path = '' as $$
  select synthmove_private.uid() is not null and (p_sample or (p_owner = synthmove_private.uid() and p_session is not distinct from synthmove_private.visit()))
$$;
create function synthmove_private.writable(p_owner uuid, p_session text, p_sample boolean) returns boolean language sql stable set search_path = '' as $$
  select coalesce(p_owner = synthmove_private.uid(), false) and not p_sample and p_session is not distinct from synthmove_private.visit()
$$;

-- For anomalies, which belong to a run. SECURITY DEFINER, so they do not run the parent's own policy again.
create function synthmove_private.may_read_run(p_run uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from synthmove.simulation_runs r where r.id = p_run and synthmove_private.readable(r.owner_id, r.session_key, r.is_sample))
$$;
create function synthmove_private.may_write_run(p_run uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from synthmove.simulation_runs r where r.id = p_run and synthmove_private.writable(r.owner_id, r.session_key, r.is_sample))
$$;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'synthmove' loop
    execute format('alter table synthmove.%I enable row level security', t);
    execute format('grant select, insert, update, delete on synthmove.%I to synthmove_app', t);
    execute format('create policy server_all on synthmove.%I for all to synthmove_app using (true) with check (true)', t);
  end loop;
end $$;
alter table synthmove_private.rate_limits enable row level security;

grant select, update (full_name) on synthmove.profiles to synthmove_member;
create policy own_read on synthmove.profiles for select to synthmove_member using (id = (select synthmove_private.uid()));
-- The demo account is shared, so a visitor cannot rename it for the next one.
create policy own_update on synthmove.profiles for update to synthmove_member
  using (id = (select synthmove_private.uid()) and (select synthmove_private.visit()) is null) with check (id = (select synthmove_private.uid()));

-- The digital twin is the same for everyone: read, never write. Severed links of an experiment will belong to its run, not here.
do $$ declare t text; begin
  foreach t in array array['cities', 'network_links', 'activity_zones'] loop
    execute format('grant select on synthmove.%I to synthmove_member', t);
    execute format('create policy member_read on synthmove.%I for select to synthmove_member using ((select synthmove_private.uid()) is not null)', t);
  end loop;
end $$;

-- is_sample is in no grant, so only the server can set it. A run is a record of what was generated: its name may change, the rest may not.
grant select, delete, update (name) on synthmove.simulation_runs to synthmove_member;
grant insert (id, owner_id, city_id, name, agent_count, rho_param, gamma_param, ev_share_pct, visitor_share_pct, seed, summary, fidelity_metrics, trajectories_sample, session_key) on synthmove.simulation_runs to synthmove_member;
create policy member_read on synthmove.simulation_runs for select to synthmove_member using (synthmove_private.readable(owner_id, session_key, is_sample));
create policy own_insert on synthmove.simulation_runs for insert to synthmove_member with check (synthmove_private.writable(owner_id, session_key, is_sample));
create policy own_update on synthmove.simulation_runs for update to synthmove_member
  using (synthmove_private.writable(owner_id, session_key, is_sample)) with check (synthmove_private.writable(owner_id, session_key, is_sample));
create policy own_delete on synthmove.simulation_runs for delete to synthmove_member using (synthmove_private.writable(owner_id, session_key, is_sample));

grant select, insert, delete on synthmove.trajectory_anomalies to synthmove_member;
create policy member_read on synthmove.trajectory_anomalies for select to synthmove_member using (synthmove_private.may_read_run(run_id));
create policy own_insert on synthmove.trajectory_anomalies for insert to synthmove_member with check (synthmove_private.may_write_run(run_id));
create policy own_delete on synthmove.trajectory_anomalies for delete to synthmove_member using (synthmove_private.may_write_run(run_id));

-- Counts one hit and says whether the caller is still within the limit.
create function synthmove_private.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  delete from synthmove_private.rate_limits where window_start < now() - interval '1 day';
  insert into synthmove_private.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits <= p_limit;
$$;

-- Makes the profile on the first visit. Auth is shared with other apps, so there is no sign-up trigger.
create function synthmove_private.ensure_profile(p_user uuid, p_email text, p_name text) returns void
language sql security definer set search_path = '' as $$
  insert into synthmove.profiles (id, email, full_name)
  values (p_user, lower(p_email), left(coalesce(nullif(trim(p_name), ''), split_part(p_email, '@', 1)), 80))
  on conflict (id) do nothing;
$$;

-- Everyone who presses the demo button shares one account. Without this, a visitor could change its password or email and lock
-- out the next one.
create function synthmove_private.protect_demo_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(old.raw_app_meta_data ->> 'app', '') = 'synthmove' and coalesce(old.raw_app_meta_data ->> 'demo', '') = 'true' and (
       new.encrypted_password is distinct from old.encrypted_password
    or new.email              is distinct from old.email
    or coalesce(new.email_change, '') <> ''
    or coalesce(new.phone_change, '') <> '') then
    raise exception 'The demo account cannot be changed';
  end if;
  return new;
end $$;
create trigger synthmove_protect_demo_user before update on auth.users
  for each row execute function synthmove_private.protect_demo_user();

-- Functions are executable by everyone unless told otherwise.
revoke execute on all functions in schema synthmove_private, synthmove from public;
grant execute on function synthmove_private.uid(), synthmove_private.visit(), synthmove_private.readable(uuid, text, boolean), synthmove_private.writable(uuid, text, boolean),
  synthmove_private.may_read_run(uuid), synthmove_private.may_write_run(uuid) to synthmove_app, synthmove_member;
grant execute on function synthmove_private.hit_rate_limit(text, integer, integer), synthmove_private.ensure_profile(uuid, text, text) to synthmove_app;
grant usage on schema synthmove_private to supabase_auth_admin;
grant execute on function synthmove_private.protect_demo_user() to supabase_auth_admin;
