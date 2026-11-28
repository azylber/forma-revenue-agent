-- Phase 2: Rights + Contract Intelligence as real agents inside Forma Workspace.
--
-- Tenancy: every row carries workspace_id; reading requires membership AND the agent being ACTIVE for that
-- workspace (agent_enabled). Users can create/edit their own inputs (assets, candidates they upload, notes,
-- document uploads). Anything produced by an external provider or by the AI (embeddings, discovery results,
-- extracted text, AI explanations, drafts) is written only by the server with the service role, after the
-- server has checked the caller's access with the caller's own token (agent_access). So a customer cannot
-- forge an "AI answer" or a "discovery result".
--
-- Nothing here sends anything anywhere: enforcement drafts can only be approved and then sent manually.

-- ───────────────────────────── access helper ─────────────────────────────
-- Returns the caller's role when they may use the agent in this workspace; raises otherwise.
create or replace function agent_access(p_ws uuid, p_agent text) returns text
language plpgsql stable security definer set search_path = public as $$
declare r text;
begin
  if not agent_enabled(p_ws, p_agent) then raise exception 'agent not enabled for this workspace'; end if;
  select m.role::text into r from workspace_members m where m.workspace_id = p_ws and m.user_id = auth.uid();
  return r;
end $$;
revoke execute on function agent_access(uuid, text) from anon, public;
grant execute on function agent_access(uuid, text) to authenticated;

-- PDQ hashes are 256-bit strings; distance = number of differing bits.
create or replace function pdq_distance(a bit(256), b bit(256)) returns int
language sql immutable parallel safe as $$ select bit_count(a # b)::int $$;

-- Smallest distance to the image or any of its mirrored/rotated versions.
create or replace function pdq_best(c bit(256), img bit(256), variants bit(256)[]) returns int
language sql immutable parallel safe as $$
  select case when c is null then null else (select min(bit_count(c # v))::int from unnest(coalesce(variants, array[img])) v) end
$$;

-- Cosine similarity for embeddings stored as real[] (small per-customer sets; no index needed yet).
create or replace function cosine_sim(a real[], b real[]) returns real
language sql immutable parallel safe as $$
  select case when a is null or b is null or array_length(a, 1) is distinct from array_length(b, 1) then null
    else (select sum(x * y) / nullif(sqrt(sum(x * x)) * sqrt(sum(y * y)), 0) from unnest(a, b) as t(x, y))::real end
$$;

-- ───────────────────────────── Rights ─────────────────────────────
create table rights_assets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (length(name) between 1 and 160),
  kind text not null default 'product' check (kind in ('product','logo','artwork','photo')),
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table rights_asset_images (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  asset_id uuid not null references rights_assets(id) on delete cascade,
  storage_path text not null,
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  pdq bit(256) not null,
  pdq_quality int not null check (pdq_quality between 0 and 100),
  pdq_variants bit(256)[] check (pdq_variants is null or array_length(pdq_variants, 1) = 8), -- mirrored/rotated versions
  width int, height int,
  embedding real[],          -- server-written
  embedding_model text,      -- server-written
  created_at timestamptz not null default now()
);

create table rights_candidates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  source text not null check (source in ('manual_upload','manual_link','mercadolivre','google_vision')),
  url text check (url is null or url ~* '^https?://'),
  title text,
  seller text,
  price numeric(12,2),
  currency text,
  image_url text check (image_url is null or image_url ~* '^https://'),
  storage_path text,
  sha256 text check (sha256 is null or sha256 ~ '^[0-9a-f]{64}$'),
  pdq bit(256),
  pdq_quality int check (pdq_quality between 0 and 100),
  embedding real[],
  embedding_model text,
  raw jsonb not null default '{}',     -- provider metadata (server-written for discovery sources)
  discovery_run_id uuid,
  status text not null default 'new' check (status in ('new','dismissed','investigating','confirmed')),
  created_by uuid,
  created_at timestamptz not null default now()
);
create index on rights_candidates (workspace_id, created_at desc);
create unique index on rights_candidates (workspace_id, source, url) where url is not null and source in ('mercadolivre','google_vision');

create table rights_discovery_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null check (provider in ('mercadolivre','google_vision')),
  query text,
  asset_image_id uuid references rights_asset_images(id) on delete set null,
  status text not null default 'running' check (status in ('running','done','error')),
  results int not null default 0,
  error text,
  started_by uuid,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table rights_investigations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  candidate_id uuid not null references rights_candidates(id) on delete cascade,
  asset_id uuid references rights_assets(id) on delete set null,
  notes text,
  status text not null default 'open' check (status in ('open','closed')),
  opened_by uuid,
  created_at timestamptz not null default now(),
  unique (candidate_id)
);

create table rights_drafts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  investigation_id uuid not null references rights_investigations(id) on delete cascade,
  channel text not null default 'marketplace_report' check (channel in ('marketplace_report','email','other')),
  body text not null,
  model text,                      -- null = written by a person
  status text not null default 'draft' check (status in ('draft','approved','sent_manually','discarded')),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

-- Matches between one candidate and the workspace's asset images (PDQ always; embeddings when both exist).
-- Lower PDQ distance = closer. PDQ <= 31 on decent-quality images is Meta's suggested "same image" threshold.
create or replace function rights_matches(p_ws uuid, p_candidate uuid) returns table (
  asset_id uuid, asset_name text, asset_image_id uuid, pdq_distance int, embedding_similarity real, verdict text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not agent_enabled(p_ws, 'rights') then raise exception 'agent not enabled for this workspace'; end if;
  return query
  with m as (
    select a.id as aid, a.name as aname, i.id as iid, pdq_best(c.pdq, i.pdq, i.pdq_variants) as d, cosine_sim(c.embedding, i.embedding) as sim,
      (c.sha256 is not null and c.sha256 = i.sha256) as exact, least(coalesce(c.pdq_quality, 0), i.pdq_quality) as q
    from rights_candidates c
    join rights_asset_images i on i.workspace_id = c.workspace_id
    join rights_assets a on a.id = i.asset_id
    where c.id = p_candidate and c.workspace_id = p_ws)
  select aid, aname, iid, d, sim,
    case when exact then 'exact_copy'
         when d <= 31 and q >= 50 then 'same_image'
         when sim >= 0.9 then 'visually_similar'
         when d <= 63 then 'possible'
         else 'different' end
  from m order by exact desc, d asc nulls last, sim desc nulls last;
end $$;
revoke execute on function rights_matches(uuid, uuid) from anon, public;
grant execute on function rights_matches(uuid, uuid) to authenticated;

-- ───────────────────────────── Contract Intelligence ─────────────────────────────
create table ci_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null check (length(title) between 1 and 200),
  storage_path text not null,
  mime text not null check (mime in ('application/pdf','text/plain')),
  bytes int not null check (bytes > 0 and bytes <= 33554432),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  pages int,
  extraction_status text not null default 'pending' check (extraction_status in ('pending','running','done','error')),
  extraction_method text check (extraction_method in ('text_layer','claude_ocr','plain_text')),
  extraction_error text,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);

create table ci_pages (
  document_id uuid not null references ci_documents(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  page int not null check (page >= 1),
  text text not null,
  method text not null check (method in ('text_layer','claude_ocr','plain_text')),
  primary key (document_id, page)
);

create table ci_comparisons (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  base_document_id uuid not null references ci_documents(id) on delete cascade,
  revised_document_id uuid not null references ci_documents(id) on delete cascade,
  side text not null default 'supplier' check (side in ('supplier','client')),
  result jsonb not null,           -- deterministic comparison (stats + findings); the source of truth
  explanation text,                -- AI explanation, null when not requested / not configured
  citations jsonb not null default '[]',
  model text,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table ci_questions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  document_ids uuid[] not null,
  question text not null check (length(question) between 2 and 2000),
  answer text not null,
  citations jsonb not null default '[]',
  model text not null,
  created_by uuid,
  created_at timestamptz not null default now()
);

-- ───────────────────────────── RLS ─────────────────────────────
alter table rights_assets enable row level security;
alter table rights_asset_images enable row level security;
alter table rights_candidates enable row level security;
alter table rights_discovery_runs enable row level security;
alter table rights_investigations enable row level security;
alter table rights_drafts enable row level security;
alter table ci_documents enable row level security;
alter table ci_pages enable row level security;
alter table ci_comparisons enable row level security;
alter table ci_questions enable row level security;

do $$
declare t text; ag text;
begin
  foreach t in array array['rights_assets','rights_asset_images','rights_candidates','rights_discovery_runs','rights_investigations','rights_drafts',
                           'ci_documents','ci_pages','ci_comparisons','ci_questions'] loop
    ag := case when t like 'rights_%' then 'rights' else 'contract-intelligence' end;
    execute format('create policy %I on %I for select using (agent_enabled(workspace_id, %L))', t || '_select', t, ag);
  end loop;
  -- User-editable inputs.
  foreach t in array array['rights_assets','rights_investigations','ci_documents'] loop
    ag := case when t like 'rights_%' then 'rights' else 'contract-intelligence' end;
    execute format('create policy %I on %I for insert with check (agent_enabled(workspace_id, %L) and has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]))', t || '_insert', t, ag);
    execute format('create policy %I on %I for update using (agent_enabled(workspace_id, %L) and has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]))', t || '_update', t, ag);
    execute format('create policy %I on %I for delete using (agent_enabled(workspace_id, %L) and has_role(workspace_id, array[''owner'',''admin'']::member_role[]))', t || '_delete', t, ag);
  end loop;
end $$;

-- Asset images and manual candidates: users insert the hash they computed in the browser, never embeddings.
create policy rights_asset_images_insert on rights_asset_images for insert with check (
  agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[])
  and embedding is null and embedding_model is null
  and exists (select 1 from rights_assets a where a.id = asset_id and a.workspace_id = rights_asset_images.workspace_id));
create policy rights_asset_images_delete on rights_asset_images for delete using (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin']::member_role[]));
create policy rights_candidates_insert on rights_candidates for insert with check (
  agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[])
  and source in ('manual_upload','manual_link') and embedding is null and raw = '{}'::jsonb and discovery_run_id is null);
-- Status changes only (dismiss / investigate / confirm); content columns are protected by the trigger below.
create policy rights_candidates_update on rights_candidates for update using (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[]));
-- Drafts: people may write their own drafts and approve/discard; AI drafts are inserted by the server.
create policy rights_drafts_insert on rights_drafts for insert with check (
  agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[]) and model is null and status = 'draft');
create policy rights_drafts_update on rights_drafts for update using (agent_enabled(workspace_id, 'rights') and has_role(workspace_id, array['owner','admin','operator']::member_role[]));

create or replace function guard_user_updates() returns trigger
language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if tg_table_name = 'rights_candidates' then
    if (new.source, new.url, new.title, new.seller, new.price, new.image_url, new.storage_path, new.sha256, new.pdq, new.embedding, new.raw, new.workspace_id)
       is distinct from (old.source, old.url, old.title, old.seller, old.price, old.image_url, old.storage_path, old.sha256, old.pdq, old.embedding, old.raw, old.workspace_id)
    then raise exception 'only the status of a candidate can be changed'; end if;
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
  end if;
  return new;
end $$;
create trigger rights_candidates_guard before update on rights_candidates for each row execute function guard_user_updates();
create trigger rights_drafts_guard before update on rights_drafts for each row execute function guard_user_updates();
create trigger ci_documents_guard before update on ci_documents for each row execute function guard_user_updates();

-- created_by / uploaded_by columns differ per table; keep it simple with per-table triggers.
create or replace function set_uploaded_by() returns trigger language plpgsql set search_path = public as $$
begin if auth.role() <> 'service_role' then new.uploaded_by := auth.uid(); end if; return new; end $$;
create trigger ci_documents_insert_guard before insert on ci_documents for each row execute function set_uploaded_by();
create or replace function guard_ci_insert() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  new.extraction_status := 'pending'; new.extraction_method := null; new.pages := null; new.extraction_error := null;
  if split_part(new.storage_path, '/', 1) <> new.workspace_id::text or split_part(new.storage_path, '/', 2) <> 'ci' then raise exception 'invalid storage path'; end if;
  return new;
end $$;
create trigger ci_documents_insert_guard2 before insert on ci_documents for each row execute function guard_ci_insert();
create or replace function guard_rights_insert() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if tg_table_name = 'rights_candidates' then new.status := 'new'; end if;
  if new.storage_path is not null and (split_part(new.storage_path, '/', 1) <> new.workspace_id::text or split_part(new.storage_path, '/', 2) <> 'rights') then raise exception 'invalid storage path'; end if;
  new.created_by := auth.uid();
  return new;
end $$;
create trigger rights_candidates_insert_guard before insert on rights_candidates for each row execute function guard_rights_insert();
create or replace function guard_asset_image_insert() returns trigger language plpgsql set search_path = public as $$
begin
  if auth.role() = 'service_role' then return new; end if;
  if split_part(new.storage_path, '/', 1) <> new.workspace_id::text or split_part(new.storage_path, '/', 2) <> 'rights' then raise exception 'invalid storage path'; end if;
  return new;
end $$;
create trigger rights_asset_images_insert_guard before insert on rights_asset_images for each row execute function guard_asset_image_insert();
create or replace function set_created_by() returns trigger language plpgsql set search_path = public as $$
begin if auth.role() <> 'service_role' then new.created_by := auth.uid(); end if; return new; end $$;
create trigger rights_assets_created_by before insert on rights_assets for each row execute function set_created_by();
create or replace function set_opened_by() returns trigger language plpgsql set search_path = public as $$
begin if auth.role() <> 'service_role' then new.opened_by := auth.uid(); end if; return new; end $$;
create trigger rights_investigations_opened_by before insert on rights_investigations for each row execute function set_opened_by();

-- Audit: user actions on these agents.
create or replace function audit_agent_rows() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_audit(new.workspace_id, tg_argv[0], new.id::text, '{}'::jsonb, case when auth.role() = 'service_role' then 'system' else 'user' end);
  return new;
end $$;
create trigger rights_drafts_audit after insert on rights_drafts for each row execute function audit_agent_rows('rights.draft_created');
create trigger rights_investigations_audit after insert on rights_investigations for each row execute function audit_agent_rows('rights.investigation_opened');
create trigger ci_documents_audit after insert on ci_documents for each row execute function audit_agent_rows('ci.document_uploaded');

-- ───────────────────────────── Storage (private bucket, folder = workspace/agent) ─────────────────────────────
-- Path = <workspace uuid>/<rights|ci>/<file>. Parsed inside a function so a malformed path never errors.
create or replace function agent_file_access(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare ws text := split_part(p_name, '/', 1); folder text := split_part(p_name, '/', 2); ag text;
begin
  if ws !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then return false; end if;
  ag := case folder when 'rights' then 'rights' when 'ci' then 'contract-intelligence' end;
  if ag is null or not agent_enabled(ws::uuid, ag) then return false; end if;
  return not p_write or has_role(ws::uuid, array['owner','admin','operator']::member_role[]);
end $$;
revoke execute on function agent_file_access(text, boolean) from anon, public;
grant execute on function agent_file_access(text, boolean) to authenticated;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('agent-files', 'agent-files', false, 33554432, array['application/pdf','text/plain','image/jpeg','image/png','image/webp'])
      on conflict (id) do nothing;
    execute $p$create policy agent_files_select on storage.objects for select to authenticated using (bucket_id = 'agent-files' and agent_file_access(name, false))$p$;
    execute $p$create policy agent_files_insert on storage.objects for insert to authenticated with check (bucket_id = 'agent-files' and agent_file_access(name, true))$p$;
  end if;
end $$;

-- ───────────────────────────── catalog ─────────────────────────────
-- Both agents now run inside the app. Early access: Forma activates them per customer; health stays
-- "not operational" until the providers are configured and verified.
update agent_catalog set availability = 'early_access', app_url = '#/rights/{workspace}', version = '0.2.0',
  capabilities = '["Protected assets","PDQ image matching","Visual embeddings (when configured)","Mercado Livre and Google Vision discovery","Investigations","AI enforcement drafts for human approval"]',
  required_integrations = '["mercadolivre","google_vision","anthropic"]'
  where id = 'rights';
update agent_catalog set availability = 'early_access', app_url = '#/ci/{workspace}', version = '0.2.0',
  capabilities = '["PDF and scanned PDF extraction","Deterministic contract comparison","AI explanations with page citations","Questions with sources"]',
  required_integrations = '["anthropic"]'
  where id = 'contract-intelligence';
