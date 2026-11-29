-- Forma Rights — Phase 1 of the product redesign.
-- Catalog fields on assets, review decisions on findings (with reasons and history), richer discovery runs
-- (Google Vision web + logo detection summary, request units), investigation case fields, evidence files and an
-- event timeline. Existing rows are preserved; nothing is deleted.

-- ───────────── assets: catalog fields + archiving ─────────────
alter table rights_assets
  add column if not exists sku text check (sku is null or char_length(sku) <= 80),
  add column if not exists category text check (category is null or char_length(category) <= 80),
  add column if not exists brand text check (brand is null or char_length(brand) <= 80),
  add column if not exists official_url text check (official_url is null or official_url ~* '^https?://'),
  add column if not exists archived_at timestamptz;

-- ───────────── findings (candidates) ─────────────
alter table rights_candidates drop constraint if exists rights_candidates_status_check;
alter table rights_candidates add constraint rights_candidates_status_check
  check (status in ('new','dismissed','investigating','confirmed','authorized','later'));
alter table rights_candidates
  add column if not exists match_type text check (match_type in ('full','partial','similar','page','listing','manual')),
  add column if not exists asset_id uuid references rights_assets(id) on delete set null,
  add column if not exists asset_image_id uuid references rights_asset_images(id) on delete set null,
  add column if not exists domain text generated always as (lower(substring(url from '^[a-zA-Z]+://(?:www\.)?([^/:?#]+)'))) stored,
  add column if not exists last_seen_at timestamptz,
  add column if not exists review_reason text check (review_reason is null or char_length(review_reason) <= 500),
  add column if not exists reviewed_by uuid,
  add column if not exists reviewed_at timestamptz,
  add column if not exists investigation_id uuid references rights_investigations(id) on delete set null,
  add column if not exists logo jsonb;   -- server-written: Google Vision logo detection on the found image
create index if not exists rights_candidates_domain on rights_candidates (workspace_id, domain);
update rights_candidates set match_type = case
    when source = 'google_vision' then coalesce(nullif(raw ->> 'match', ''), 'page')
    when source = 'mercadolivre' then 'listing' else 'manual' end
  where match_type is null;
update rights_candidates set match_type = 'page' where match_type not in ('full','partial','similar','page','listing','manual');

-- ───────────── discovery runs: what was searched, provider summary, request units ─────────────
alter table rights_discovery_runs
  add column if not exists asset_id uuid references rights_assets(id) on delete set null,
  add column if not exists source_kind text check (source_kind in ('asset_image','upload','image_url','keywords','logo_check')),
  add column if not exists summary jsonb not null default '{}'::jsonb,   -- entities, best guess, similar images, logos, counts
  add column if not exists units int not null default 1 check (units >= 0);

-- ───────────── investigations: case fields ─────────────
alter table rights_investigations drop constraint if exists rights_investigations_status_check;
alter table rights_investigations add constraint rights_investigations_status_check check (status in ('open','in_review','waiting','closed'));
alter table rights_investigations
  add column if not exists case_number int,
  add column if not exists title text check (title is null or char_length(title) <= 160),
  add column if not exists priority text not null default 'medium' check (priority in ('high','medium','low')),
  add column if not exists assigned_to uuid,
  add column if not exists updated_at timestamptz not null default now();
with n as (select id, row_number() over (partition by workspace_id order by created_at) as k from rights_investigations where case_number is null)
update rights_investigations i set case_number = n.k + coalesce((select max(case_number) from rights_investigations x where x.workspace_id = i.workspace_id), 0)
  from n where n.id = i.id;
create unique index if not exists rights_investigations_case on rights_investigations (workspace_id, case_number);
create or replace function rights_case_number() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('rights_case_' || new.workspace_id::text));
  new.case_number := coalesce((select max(case_number) from rights_investigations where workspace_id = new.workspace_id), 0) + 1;
  return new;
end $$;
drop trigger if exists rights_investigations_case_number on rights_investigations;
create trigger rights_investigations_case_number before insert on rights_investigations for each row execute function rights_case_number();
create or replace function rights_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); if new.case_number is distinct from old.case_number then new.case_number := old.case_number; end if; return new; end $$;
drop trigger if exists rights_investigations_touch on rights_investigations;
create trigger rights_investigations_touch before update on rights_investigations for each row execute function rights_touch();

-- ───────────── evidence (user-collected; never edited or deleted by users, to preserve it) ─────────────
create table if not exists rights_evidence (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  investigation_id uuid not null references rights_investigations(id) on delete cascade,
  kind text not null check (kind in ('screenshot','file','link','note')),
  storage_path text,
  url text check (url is null or url ~* '^https?://'),
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  mime text,
  bytes int check (bytes is null or bytes between 1 and 10485760),
  note text check (note is null or char_length(note) <= 2000),
  created_by uuid,
  created_at timestamptz not null default now(),
  check ((kind in ('screenshot','file') and storage_path is not null and sha256 is not null) or (kind = 'link' and url is not null) or (kind = 'note' and note is not null))
);
alter table rights_evidence enable row level security;
create policy rights_evidence_select on rights_evidence for select using (agent_enabled(workspace_id, 'rights'));
create policy rights_evidence_insert on rights_evidence for insert with check (
  agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[])
  and exists (select 1 from rights_investigations i where i.id = investigation_id and i.workspace_id = rights_evidence.workspace_id));
create or replace function guard_rights_evidence() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  new.created_by := auth.uid(); new.created_at := now();
  if new.storage_path is not null and (split_part(new.storage_path, '/', 1) <> new.workspace_id::text or split_part(new.storage_path, '/', 2) <> 'rights') then raise exception 'invalid storage path'; end if;
  return new;
end $$;
create trigger rights_evidence_guard before insert on rights_evidence for each row execute function guard_rights_evidence();

-- ───────────── timeline (written only by triggers) ─────────────
create table if not exists rights_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  candidate_id uuid references rights_candidates(id) on delete cascade,
  investigation_id uuid references rights_investigations(id) on delete cascade,
  kind text not null,
  detail jsonb not null default '{}'::jsonb,
  actor uuid,
  actor_type text not null default 'user',
  at timestamptz not null default now()
);
create index if not exists rights_events_cand on rights_events (candidate_id, at);
create index if not exists rights_events_inv on rights_events (investigation_id, at);
alter table rights_events enable row level security;
create policy rights_events_select on rights_events for select using (agent_enabled(workspace_id, 'rights'));

create or replace function rights_log(p_ws uuid, p_cand uuid, p_inv uuid, p_kind text, p_detail jsonb) returns void
language sql security definer set search_path = public as $$
  insert into rights_events (workspace_id, candidate_id, investigation_id, kind, detail, actor, actor_type)
  values (p_ws, p_cand, p_inv, p_kind, coalesce(p_detail, '{}'::jsonb), auth.uid(), case when auth.role() = 'service_role' then 'system' else 'user' end)
$$;
revoke execute on function rights_log(uuid, uuid, uuid, text, jsonb) from anon, authenticated, public;

-- Findings: user may change only the review decision (status, reason) and the investigation link.
create or replace function guard_user_updates() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if tg_table_name = 'rights_candidates' then
    if (new.source, new.url, new.title, new.seller, new.price, new.image_url, new.storage_path, new.sha256, new.pdq, new.embedding, new.raw, new.workspace_id,
        new.match_type, new.asset_id, new.asset_image_id, new.last_seen_at, new.logo, new.discovery_run_id, new.created_at)
       is distinct from (old.source, old.url, old.title, old.seller, old.price, old.image_url, old.storage_path, old.sha256, old.pdq, old.embedding, old.raw, old.workspace_id,
        old.match_type, old.asset_id, old.asset_image_id, old.last_seen_at, old.logo, old.discovery_run_id, old.created_at)
    then raise exception 'only the review decision of a finding can be changed'; end if;
    if new.investigation_id is distinct from old.investigation_id and new.investigation_id is not null
       and not exists (select 1 from rights_investigations i where i.id = new.investigation_id and i.workspace_id = new.workspace_id)
    then raise exception 'investigation not found'; end if;
    if (new.status, new.review_reason) is distinct from (old.status, old.review_reason) then new.reviewed_by := auth.uid(); new.reviewed_at := now();
    else new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at; end if;
  elsif tg_table_name = 'rights_drafts' then
    if (new.investigation_id, new.workspace_id, new.model, new.created_at) is distinct from (old.investigation_id, old.workspace_id, old.model, old.created_at)
    then raise exception 'draft origin cannot be changed'; end if;
    if new.model is not null and new.body is distinct from old.body and new.status <> 'draft' then raise exception 'edit the draft before approving it'; end if;
    if new.status = 'approved' and old.status <> 'approved' then new.approved_by := auth.uid(); new.approved_at := now(); end if;
    if new.status = 'sent_manually' and old.status <> 'approved' then raise exception 'a draft must be approved first'; end if;
  elsif tg_table_name = 'ci_documents' then
    if (new.storage_path, new.sha256, new.bytes, new.mime, new.workspace_id, new.extraction_status, new.extraction_method, new.pages)
       is distinct from (old.storage_path, old.sha256, old.bytes, old.mime, old.workspace_id, old.extraction_status, old.extraction_method, old.pages)
    then raise exception 'only the title of a document can be changed'; end if;
  elsif tg_table_name = 'rights_investigations' then
    if (new.candidate_id, new.workspace_id, new.opened_by, new.created_at) is distinct from (old.candidate_id, old.workspace_id, old.opened_by, old.created_at)
    then raise exception 'the origin of an investigation cannot be changed'; end if;
    if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
       and not exists (select 1 from workspace_members m where m.workspace_id = new.workspace_id and m.user_id = new.assigned_to)
    then raise exception 'assignee must be a member of this workspace'; end if;
  end if;
  return new;
end $$;
drop trigger if exists rights_investigations_guard on rights_investigations;
create trigger rights_investigations_guard before update on rights_investigations for each row execute function guard_user_updates();

create or replace function rights_events_trigger() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'rights_candidates' then
    if tg_op = 'INSERT' then perform rights_log(new.workspace_id, new.id, null, 'detected', jsonb_build_object('source', new.source, 'match', new.match_type));
    else
      if new.status is distinct from old.status or new.review_reason is distinct from old.review_reason then
        perform rights_log(new.workspace_id, new.id, new.investigation_id, 'review', jsonb_build_object('from', old.status, 'to', new.status, 'reason', new.review_reason)); end if;
      if new.investigation_id is distinct from old.investigation_id and new.investigation_id is not null then
        perform rights_log(new.workspace_id, new.id, new.investigation_id, 'linked', '{}'::jsonb); end if;
      if new.last_seen_at is distinct from old.last_seen_at then perform rights_log(new.workspace_id, new.id, null, 'seen_again', '{}'::jsonb); end if;
      if new.logo is distinct from old.logo and new.logo is not null then perform rights_log(new.workspace_id, new.id, new.investigation_id, 'logo_checked', jsonb_build_object('logos', new.logo -> 'logos')); end if;
    end if;
  elsif tg_table_name = 'rights_investigations' then
    if tg_op = 'INSERT' then perform rights_log(new.workspace_id, new.candidate_id, new.id, 'case_opened', jsonb_build_object('priority', new.priority));
    else
      if (new.status, new.priority, new.assigned_to, new.title) is distinct from (old.status, old.priority, old.assigned_to, old.title) then
        perform rights_log(new.workspace_id, null, new.id, 'case_updated', jsonb_build_object('status', new.status, 'priority', new.priority, 'assigned_to', new.assigned_to, 'title', new.title)); end if;
      if new.notes is distinct from old.notes then perform rights_log(new.workspace_id, null, new.id, 'notes_saved', '{}'::jsonb); end if;
    end if;
  elsif tg_table_name = 'rights_evidence' then
    perform rights_log(new.workspace_id, null, new.investigation_id, 'evidence_added', jsonb_build_object('kind', new.kind, 'sha256', new.sha256, 'url', new.url));
  elsif tg_table_name = 'rights_drafts' then
    if tg_op = 'INSERT' then perform rights_log(new.workspace_id, null, new.investigation_id, 'notice_drafted', jsonb_build_object('ai', new.model is not null));
    elsif new.status is distinct from old.status then perform rights_log(new.workspace_id, null, new.investigation_id, 'notice_' || new.status, '{}'::jsonb); end if;
  end if;
  return new;
end $$;
drop trigger if exists rights_candidates_events on rights_candidates;
create trigger rights_candidates_events after insert or update on rights_candidates for each row execute function rights_events_trigger();
drop trigger if exists rights_investigations_events on rights_investigations;
create trigger rights_investigations_events after insert or update on rights_investigations for each row execute function rights_events_trigger();
drop trigger if exists rights_evidence_events on rights_evidence;
create trigger rights_evidence_events after insert on rights_evidence for each row execute function rights_events_trigger();
drop trigger if exists rights_drafts_events on rights_drafts;
create trigger rights_drafts_events after insert or update on rights_drafts for each row execute function rights_events_trigger();

grant select, insert on rights_evidence to authenticated;
grant select on rights_events to authenticated;

-- Manual findings: users cannot pre-fill server-owned fields.
create or replace function guard_rights_insert() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if tg_table_name = 'rights_candidates' then
    new.status := 'new'; new.match_type := 'manual'; new.logo := null; new.last_seen_at := null;
    new.review_reason := null; new.reviewed_by := null; new.reviewed_at := null; new.investigation_id := null;
    if new.asset_id is not null and not exists (select 1 from rights_assets a where a.id = new.asset_id and a.workspace_id = new.workspace_id) then raise exception 'asset not found'; end if;
    new.asset_image_id := null;
  end if;
  if new.storage_path is not null and (split_part(new.storage_path, '/', 1) <> new.workspace_id::text or split_part(new.storage_path, '/', 2) <> 'rights') then raise exception 'invalid storage path'; end if;
  new.created_by := auth.uid();
  return new;
end $$;

-- Investigations: the linked finding must belong to the same workspace (it already must via RLS select, keep it explicit).
create or replace function guard_rights_investigation_insert() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if not exists (select 1 from rights_candidates c where c.id = new.candidate_id and c.workspace_id = new.workspace_id) then raise exception 'finding not found'; end if;
  if new.asset_id is not null and not exists (select 1 from rights_assets a where a.id = new.asset_id and a.workspace_id = new.workspace_id) then raise exception 'asset not found'; end if;
  new.status := 'open'; new.assigned_to := coalesce(new.assigned_to, auth.uid());
  if not exists (select 1 from workspace_members m where m.workspace_id = new.workspace_id and m.user_id = new.assigned_to) then raise exception 'assignee must be a member of this workspace'; end if;
  return new;
end $$;
drop trigger if exists rights_investigations_insert_guard on rights_investigations;
create trigger rights_investigations_insert_guard before insert on rights_investigations for each row execute function guard_rights_investigation_insert();

-- Best PDQ match per finding, for lists (the per-finding rights_matches stays the detailed view).
create or replace function rights_best_matches(p_ws uuid) returns table (
  candidate_id uuid, asset_id uuid, asset_name text, asset_image_id uuid, pdq_distance int, verdict text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  select distinct on (c.id) c.id, i.asset_id, a.name, i.id, pdq_best(c.pdq, i.pdq, i.pdq_variants),
    case when c.sha256 is not null and c.sha256 = i.sha256 then 'exact_copy'
         when pdq_best(c.pdq, i.pdq, i.pdq_variants) <= 31 and least(coalesce(c.pdq_quality, 0), i.pdq_quality) >= 50 then 'same_image'
         when pdq_best(c.pdq, i.pdq, i.pdq_variants) <= 63 then 'possible'
         else 'different' end
  from rights_candidates c
  join rights_asset_images i on i.workspace_id = c.workspace_id
  join rights_assets a on a.id = i.asset_id
  where c.workspace_id = p_ws and c.pdq is not null
  order by c.id, (c.sha256 is not null and c.sha256 = i.sha256) desc, pdq_best(c.pdq, i.pdq, i.pdq_variants) asc;
end $$;
revoke execute on function rights_best_matches(uuid) from anon, public;
grant execute on function rights_best_matches(uuid) to authenticated;

-- Discovery consumption this month against the workspace limit (same default as the server: 100 runs).
create or replace function rights_usage(p_ws uuid) returns table (runs int, units int, run_limit int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  select count(*)::int, coalesce(sum(r.units), 0)::int,
    coalesce((select (oa.limits ->> 'monthly_discovery_runs')::int from organization_agents oa where oa.workspace_id = p_ws and oa.agent_id = 'rights'), 100)
  from rights_discovery_runs r where r.workspace_id = p_ws and r.started_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
end $$;
revoke execute on function rights_usage(uuid) from anon, public;
grant execute on function rights_usage(uuid) to authenticated;

-- People who can be assigned to a case (members of this workspace), with the caller flagged.
create or replace function rights_reviewers(p_ws uuid) returns table (user_id uuid, name text, is_me boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  select m.user_id, coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), u.email, 'membro')::text, m.user_id = auth.uid()
  from workspace_members m left join auth.users u on u.id = m.user_id
  where m.workspace_id = p_ws order by 3 desc, 2;
end $$;
revoke execute on function rights_reviewers(uuid) from anon, public;
grant execute on function rights_reviewers(uuid) to authenticated;

-- Trigger functions are never called directly.
revoke execute on function rights_case_number(), rights_events_trigger(), rights_touch(), guard_rights_evidence(), guard_rights_investigation_insert() from anon, authenticated, public;
