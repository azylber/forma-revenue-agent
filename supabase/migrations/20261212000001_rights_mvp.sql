-- Forma Rights — brand-protection MVP (additive; nothing is deleted or rewritten).
--   • catalog fields for imported products (description, priority, official price, source)
--   • violation type: a rules-based SUGGESTION (server) and the person's DECISION (user); never automatic enforcement
--   • open-source signals written by the browser (CLIP similarity) and by the server (page metadata, HTTP checks)
--   • scan settings per workspace: weekly schedule, providers, monthly budget in USD (default 30)
--   • provider cache (no repeated paid calls for the same image/query within the TTL)
--   • authorized sellers / domains list
--   • enforcement status on cases, with removal verified by the server kept apart from a person's statement
--   • analytics per provider (unique findings, overlap, precision, cost, cost per confirmed violation)

-- ───────────── assets ─────────────
alter table rights_assets
  add column if not exists description text check (description is null or char_length(description) <= 2000),
  add column if not exists priority text not null default 'normal' check (priority in ('high','normal','low')),
  add column if not exists official_price numeric(12,2) check (official_price is null or official_price >= 0),
  add column if not exists currency text not null default 'BRL' check (currency ~ '^[A-Z]{3}$'),
  add column if not exists source_url text check (source_url is null or source_url ~* '^https?://'),
  add column if not exists last_scanned_at timestamptz;   -- server-written
alter table rights_asset_images add column if not exists source_url text check (source_url is null or source_url ~* '^https?://');

-- ───────────── findings ─────────────
alter table rights_candidates drop constraint if exists rights_candidates_source_check;
alter table rights_candidates add constraint rights_candidates_source_check
  check (source in ('manual_upload','manual_link','mercadolivre','google_vision','apify'));
alter table rights_candidates
  add column if not exists suggested_type text check (suggested_type in ('copyright','counterfeit','copycat','impersonation','unauthorized_seller','unclear')),
  add column if not exists signals jsonb not null default '{}'::jsonb,          -- server: why the suggestion was made
  add column if not exists confidence int check (confidence between 0 and 100), -- server: strength of the signals, not a probability of infringement
  add column if not exists violation_type text check (violation_type in ('copyright','counterfeit','copycat','impersonation','unauthorized_seller')), -- person's decision
  add column if not exists clip_similarity real check (clip_similarity between -1 and 1), -- browser: open-source CLIP cosine vs best asset image
  add column if not exists clip_model text check (clip_model is null or char_length(clip_model) <= 80),
  add column if not exists page_meta jsonb,                                       -- server: public page title/price/seller/image (no login, robots respected)
  add column if not exists page_checked_at timestamptz,
  add column if not exists http_status int,                                       -- server: last HTTP status of the page
  add column if not exists removed_verified_at timestamptz;                       -- server: page/listing observed gone (404/410) after a case was filed
create unique index if not exists rights_candidates_apify_url on rights_candidates (workspace_id, source, url) where url is not null and source = 'apify';

-- Server-owned fields stay server-owned (the older guard covers the original columns).
create or replace function guard_rights_candidate_signals() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if tg_op = 'INSERT' then
    new.suggested_type := null; new.signals := '{}'::jsonb; new.confidence := null; new.page_meta := null; new.page_checked_at := null;
    new.http_status := null; new.removed_verified_at := null; new.violation_type := null;
    return new;
  end if;
  if (new.suggested_type, new.signals, new.confidence, new.page_meta, new.page_checked_at, new.http_status, new.removed_verified_at)
     is distinct from (old.suggested_type, old.signals, old.confidence, old.page_meta, old.page_checked_at, old.http_status, old.removed_verified_at)
  then raise exception 'detection signals are written by the server'; end if;
  return new;
end $$;
drop trigger if exists rights_candidates_signals_guard on rights_candidates;
create trigger rights_candidates_signals_guard before insert or update on rights_candidates for each row execute function guard_rights_candidate_signals();

-- ───────────── discovery runs ─────────────
alter table rights_discovery_runs drop constraint if exists rights_discovery_runs_provider_check;
alter table rights_discovery_runs add constraint rights_discovery_runs_provider_check check (provider in ('mercadolivre','google_vision','apify'));
alter table rights_discovery_runs
  add column if not exists trigger_kind text not null default 'manual' check (trigger_kind in ('manual','scheduled')),
  add column if not exists cost_usd numeric(10,4) check (cost_usd is null or cost_usd >= 0),
  add column if not exists cost_measured boolean not null default false,   -- true = cost reported by the provider; false = estimate from configured price
  add column if not exists cached boolean not null default false;
-- Runs stuck in "running" for over an hour are failures, not work in progress.
update rights_discovery_runs set status = 'error', error = coalesce(error, 'did not finish'), finished_at = coalesce(finished_at, now())
  where status = 'running' and started_at < now() - interval '1 hour';

-- ───────────── scan settings ─────────────
create table if not exists rights_settings (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  weekly_scan boolean not null default false,
  scan_weekday int not null default 1 check (scan_weekday between 0 and 6),        -- 0 = Sunday (UTC)
  images_per_scan int not null default 20 check (images_per_scan between 1 and 200),
  monthly_budget_usd numeric(8,2) not null default 30 check (monthly_budget_usd between 0 and 1000),
  use_google_vision boolean not null default true,
  use_apify boolean not null default false,
  apify_marketplaces text[] not null default '{}' check (array_length(apify_marketplaces, 1) is null or array_length(apify_marketplaces, 1) <= 6),
  cache_days int not null default 7 check (cache_days between 1 and 60),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
alter table rights_settings enable row level security;
create policy rights_settings_select on rights_settings for select using (agent_enabled(workspace_id, 'rights'));
create policy rights_settings_insert on rights_settings for insert with check (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin']::member_role[]));
create policy rights_settings_update on rights_settings for update using (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin']::member_role[]));
create or replace function guard_rights_settings() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  new.updated_by := auth.uid(); new.updated_at := now();
  if tg_op = 'UPDATE' and new.workspace_id is distinct from old.workspace_id then raise exception 'workspace cannot change'; end if;
  return new;
end $$;
drop trigger if exists rights_settings_guard on rights_settings;
create trigger rights_settings_guard before insert or update on rights_settings for each row execute function guard_rights_settings();
grant select, insert, update on rights_settings to authenticated;

-- ───────────── provider cache (server only) ─────────────
create table if not exists rights_cache (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null,
  key text not null check (char_length(key) <= 300),     -- sha256 of the image, or normalized query
  result jsonb not null,
  units int not null default 0,
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, provider, key)
);
alter table rights_cache enable row level security;   -- no policies: only the server reads and writes it
revoke all on rights_cache from anon, authenticated;

-- ───────────── authorized sellers and domains ─────────────
create table if not exists rights_authorized (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('domain','seller')),
  value text not null check (char_length(value) between 2 and 160),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (workspace_id, kind, value)
);
alter table rights_authorized enable row level security;
create policy rights_authorized_select on rights_authorized for select using (agent_enabled(workspace_id, 'rights'));
create policy rights_authorized_insert on rights_authorized for insert with check (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[]));
create policy rights_authorized_delete on rights_authorized for delete using (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[]));
create or replace function guard_rights_authorized() returns trigger language plpgsql set search_path = public as $$
begin
  new.value := lower(trim(new.value));
  if new.kind = 'domain' then new.value := regexp_replace(regexp_replace(new.value, '^[a-z]+://', ''), '^www\.|/.*$', '', 'g'); end if;
  if auth.role() <> 'service_role' then new.created_by := auth.uid(); new.created_at := now(); end if;
  return new;
end $$;
drop trigger if exists rights_authorized_guard on rights_authorized;
create trigger rights_authorized_guard before insert on rights_authorized for each row execute function guard_rights_authorized();
grant select, insert, delete on rights_authorized to authenticated;

-- Is this finding on the authorized list? (domain match includes subdomains; seller match is case-insensitive)
create or replace function rights_is_authorized(p_ws uuid, p_domain text, p_seller text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from rights_authorized a where a.workspace_id = p_ws and (
    (a.kind = 'domain' and p_domain is not null and (lower(p_domain) = a.value or lower(p_domain) like '%.' || a.value)) or
    (a.kind = 'seller' and p_seller is not null and lower(trim(p_seller)) = a.value)))
$$;
revoke execute on function rights_is_authorized(uuid, text, text) from anon, authenticated, public;

-- ───────────── enforcement on cases ─────────────
alter table rights_investigations
  add column if not exists platform text check (platform is null or platform in ('mercadolivre','shopee','amazon','magalu','instagram','facebook','tiktok','google','website','other')),
  add column if not exists enforcement_status text not null default 'none'
    check (enforcement_status in ('none','drafted','approved','filed','removed','rejected','no_response')),
  add column if not exists filed_at timestamptz,
  add column if not exists resolved_at timestamptz,
  add column if not exists removal_check jsonb;   -- server: last automated check of the page (status, at)
create or replace function guard_rights_enforcement() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if new.removal_check is distinct from old.removal_check then raise exception 'removal checks are written by the server'; end if;
  if new.enforcement_status is distinct from old.enforcement_status then
    if new.enforcement_status = 'filed' then new.filed_at := coalesce(new.filed_at, now()); end if;
    if new.enforcement_status in ('removed','rejected','no_response') then new.resolved_at := now(); end if;
    if new.enforcement_status in ('filed','removed','rejected','no_response') and old.enforcement_status in ('none','drafted') then
      raise exception 'a notice must be approved before it is filed'; end if;
  end if;
  return new;
end $$;
drop trigger if exists rights_investigations_enforcement on rights_investigations;
create trigger rights_investigations_enforcement before update on rights_investigations for each row execute function guard_rights_enforcement();

alter table rights_drafts add column if not exists platform text check (platform is null or char_length(platform) <= 40);

-- Timeline for the new decisions.
create or replace function rights_mvp_events() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'rights_candidates' then
    if new.violation_type is distinct from old.violation_type then perform rights_log(new.workspace_id, new.id, new.investigation_id, 'type_set', jsonb_build_object('type', new.violation_type)); end if;
    if new.removed_verified_at is distinct from old.removed_verified_at and new.removed_verified_at is not null then
      perform rights_log(new.workspace_id, new.id, new.investigation_id, 'removal_verified', jsonb_build_object('http_status', new.http_status)); end if;
  elsif tg_table_name = 'rights_investigations' then
    if new.enforcement_status is distinct from old.enforcement_status then
      perform rights_log(new.workspace_id, null, new.id, 'enforcement', jsonb_build_object('from', old.enforcement_status, 'to', new.enforcement_status, 'platform', new.platform)); end if;
  end if;
  return new;
end $$;
drop trigger if exists rights_candidates_mvp_events on rights_candidates;
create trigger rights_candidates_mvp_events after update on rights_candidates for each row execute function rights_mvp_events();
drop trigger if exists rights_investigations_mvp_events on rights_investigations;
create trigger rights_investigations_mvp_events after update on rights_investigations for each row execute function rights_mvp_events();

-- ───────────── spend this month (USD) against the budget ─────────────
create or replace function rights_spend(p_ws uuid) returns table (spent_usd numeric, measured_usd numeric, estimated_usd numeric, budget_usd numeric, runs int, cached_runs int)
language plpgsql stable security definer set search_path = public as $$
declare m timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  select coalesce(sum(r.cost_usd), 0), coalesce(sum(r.cost_usd) filter (where r.cost_measured), 0), coalesce(sum(r.cost_usd) filter (where not r.cost_measured), 0),
    coalesce((select s.monthly_budget_usd from rights_settings s where s.workspace_id = p_ws), 30),
    count(*)::int, (count(*) filter (where r.cached))::int
  from rights_discovery_runs r where r.workspace_id = p_ws and r.started_at >= m;
end $$;
revoke execute on function rights_spend(uuid) from anon, public;
grant execute on function rights_spend(uuid) to authenticated;

-- ───────────── detection analytics per provider ─────────────
-- unique = URLs only this provider found; overlap = URLs also found by another provider.
-- precision = confirmed / (confirmed + dismissed) among decided findings (authorized counts as not-a-violation).
create or replace function rights_provider_stats(p_ws uuid) returns table (
  provider text, findings int, unique_findings int, overlap int, confirmed int, dismissed int, decided int, precision_pct numeric, cost_usd numeric, cost_per_confirmed numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  with c as (select source, url, status from rights_candidates where workspace_id = p_ws and source in ('google_vision','mercadolivre','apify')),
  multi as (select url from c where url is not null group by url having count(distinct source) > 1),
  costs as (select r.provider p, coalesce(sum(r.cost_usd), 0) usd from rights_discovery_runs r where r.workspace_id = p_ws group by r.provider)
  select x.source, count(*)::int,
    (count(*) filter (where x.url is null or x.url not in (select url from multi)))::int,
    (count(*) filter (where x.url in (select url from multi)))::int,
    (count(*) filter (where x.status in ('confirmed','investigating')))::int,
    (count(*) filter (where x.status in ('dismissed','authorized')))::int,
    (count(*) filter (where x.status in ('confirmed','investigating','dismissed','authorized')))::int,
    case when count(*) filter (where x.status in ('confirmed','investigating','dismissed','authorized')) = 0 then null
      else round(100.0 * count(*) filter (where x.status in ('confirmed','investigating')) / count(*) filter (where x.status in ('confirmed','investigating','dismissed','authorized')), 1) end,
    coalesce((select usd from costs where p = x.source), 0),
    case when count(*) filter (where x.status in ('confirmed','investigating')) = 0 then null
      else round(coalesce((select usd from costs where p = x.source), 0) / count(*) filter (where x.status in ('confirmed','investigating')), 4) end
  from c x group by x.source;
end $$;
revoke execute on function rights_provider_stats(uuid) from anon, public;
grant execute on function rights_provider_stats(uuid) to authenticated;

revoke execute on function guard_rights_candidate_signals(), guard_rights_settings(), guard_rights_authorized(), guard_rights_enforcement(), rights_mvp_events() from anon, authenticated, public;
