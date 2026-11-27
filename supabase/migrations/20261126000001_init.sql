-- Forma Revenue Agent — core schema with strict multi-tenant isolation (Row Level Security).
-- Every tenant table carries workspace_id; every policy goes through membership helpers.
-- Secrets are stored encrypted (AES-256-GCM, app-side) and are not selectable by client roles.

create extension if not exists pgcrypto;

-- ───────────────────────────── enums ─────────────────────────────
create type member_role as enum ('owner', 'admin', 'operator', 'viewer');
create type consent_status as enum ('opt_in', 'unknown', 'opt_out');
create type campaign_status as enum ('rascunho','aguardando_aprovacao','aguardando_meta','agendada','em_andamento','pausada','concluida','falhou','cancelada');
create type delivery_status as enum ('pendente','enviada','entregue','lida','falhou');
create type execution_mode as enum ('manual','assistido','automatico');
create type template_status as enum ('aprovado','pendente','rejeitado','nao_enviado');

-- ───────────────────────────── tenancy ─────────────────────────────
create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  industry text,
  status text not null default 'active' check (status in ('active','paused','suspended')),
  agent_paused boolean not null default false,
  is_demo boolean not null default false,
  features jsonb not null default '{"inbox": true, "automations": true, "real_sending": false}',
  limits jsonb not null default '{"monthly_messages": 2000, "monthly_ai_tokens": 2000000}',
  retention_days int not null default 730 check (retention_days between 30 and 3650),
  brand_voice text,
  created_at timestamptz not null default now()
);

create table workspace_members (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null,
  role member_role not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

-- Forma agency staff. Membership here grants NO access to customer data by itself.
create table agency_staff (
  user_id uuid primary key,
  role text not null default 'support' check (role in ('support','admin')),
  created_at timestamptz not null default now()
);

-- Explicit, time-boxed, revocable authorization from a workspace owner/admin.
create table agency_access_grants (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  granted_to uuid not null references agency_staff(user_id),
  granted_by uuid not null,
  scope text not null check (scope in ('customer_data')),
  reason text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '30 days')
);

-- ───────────────────────────── helper functions ─────────────────────────────
create or replace function is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m where m.workspace_id = ws and m.user_id = auth.uid());
$$;

create or replace function has_role(ws uuid, roles member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members m where m.workspace_id = ws and m.user_id = auth.uid() and m.role = any(roles));
$$;

create or replace function is_agency_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from agency_staff s where s.user_id = auth.uid());
$$;

create or replace function agency_has_grant(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from agency_access_grants g
    where g.workspace_id = ws and g.granted_to = auth.uid() and g.revoked_at is null and g.expires_at > now()
  ) and is_agency_staff();
$$;

-- ───────────────────────────── audit (append-only) ─────────────────────────────
create table audit_logs (
  id bigint generated always as identity primary key,
  workspace_id uuid references workspaces(id) on delete set null,
  actor_id uuid,
  actor_type text not null check (actor_type in ('user','agency','agent','system')),
  action text not null,
  target text,
  data jsonb not null default '{}',
  at timestamptz not null default now()
);
create index on audit_logs (workspace_id, at desc);

create or replace function log_audit(ws uuid, p_action text, p_target text, p_data jsonb default '{}', p_actor_type text default 'user')
returns void language plpgsql security definer set search_path = public as $$
begin
  if ws is not null and not (is_member(ws) or is_agency_staff() or auth.role() = 'service_role') then
    raise exception 'not allowed';
  end if;
  insert into audit_logs (workspace_id, actor_id, actor_type, action, target, data)
  values (ws, auth.uid(), p_actor_type, p_action, p_target, coalesce(p_data, '{}'));
end $$;

create or replace function forbid_mutation() returns trigger language plpgsql as $$
begin raise exception 'audit_logs is append-only'; end $$;
create trigger audit_logs_immutable before update or delete on audit_logs for each row execute function forbid_mutation();

-- ───────────────────────────── business data ─────────────────────────────
create table customers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  consent consent_status not null default 'unknown',
  consent_source text,
  consent_at timestamptz,
  opt_out_at timestamptz,
  tags text[] not null default '{}',
  imported_stats jsonb,
  created_at timestamptz not null default now(),
  unique (workspace_id, phone_e164)
);
create index on customers (workspace_id);

-- Consent ledger: every change of consent is recorded with its evidence (LGPD accountability).
create table consent_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  status consent_status not null,
  source text not null,
  evidence text,
  at timestamptz not null default now()
);

create or replace function guard_consent() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- an opt-out is sticky: only a fresh, explicit opt-in by the customer on WhatsApp may reverse it
  if tg_op = 'UPDATE' and old.consent = 'opt_out' and new.consent = 'opt_in' and coalesce(new.consent_source, '') <> 'whatsapp' then
    raise exception 'opt-out can only be reversed by the customer via WhatsApp';
  end if;
  if new.consent = 'opt_out' and new.opt_out_at is null then new.opt_out_at := now(); end if;
  return new;
end $$;
create trigger customers_consent_guard before insert or update on customers for each row execute function guard_consent();

create or replace function track_consent() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.consent is distinct from old.consent then
    insert into consent_events (workspace_id, customer_id, status, source, evidence)
    values (new.workspace_id, new.id, new.consent, coalesce(new.consent_source, 'desconhecida'), lower(tg_op));
  end if;
  return null;
end $$;
create trigger customers_consent_ledger after insert or update on customers for each row execute function track_consent();

create table products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  category text not null,
  price numeric(10,2) not null,
  is_new boolean not null default false
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  external_id text,
  ordered_at timestamptz not null,
  total numeric(12,2) not null check (total >= 0),
  items jsonb not null default '[]',
  attributed_campaign_id uuid,
  simulated boolean not null default false,
  unique (workspace_id, external_id)
);
create index on orders (workspace_id, customer_id, ordered_at desc);

create table segments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  description text,
  rule jsonb not null,
  created_at timestamptz not null default now()
);

create table message_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  meta_name text not null,
  meta_template_id text,
  language text not null default 'pt_BR',
  category text not null check (category in ('marketing','utility')),
  status template_status not null default 'nao_enviado',
  body text not null,
  variables text[] not null default '{}',
  footer text,
  buttons jsonb,
  rejection_reason text,
  synced_at timestamptz,
  unique (workspace_id, meta_name, language)
);

create table campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,
  objective text not null,
  status campaign_status not null default 'rascunho',
  created_by text not null check (created_by in ('agente','usuario','automacao')),
  created_by_user uuid,
  segment_rule jsonb not null,
  excluded_customer_ids uuid[] not null default '{}',
  template_id uuid references message_templates(id),
  message_body text not null,
  variables text[] not null default '{}',
  coupon text,
  scheduled_at timestamptz,
  estimated_cost numeric(10,2) not null default 0,
  actual_cost numeric(10,2),
  approved_by uuid,
  approved_at timestamptz,
  simulated boolean not null default false,
  created_at timestamptz not null default now()
);
create index on campaigns (workspace_id, status);

create table campaign_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  campaign_id uuid not null references campaigns(id) on delete cascade,
  from_status campaign_status,
  to_status campaign_status not null,
  actor_id uuid,
  note text,
  at timestamptz not null default now()
);

-- Approval requires owner/admin; status changes are logged; real sends require the feature flag.
create or replace function guard_campaign() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status = 'aguardando_aprovacao' and new.status in ('agendada','aguardando_meta')
       and auth.role() <> 'service_role' and not has_role(new.workspace_id, array['owner','admin']::member_role[]) then
      raise exception 'only owners or admins can approve campaigns';
    end if;
    if new.status in ('agendada','em_andamento') and not new.simulated
       and not coalesce((select (features->>'real_sending')::boolean from workspaces where id = new.workspace_id), false) then
      raise exception 'real sending is disabled for this workspace';
    end if;
    if new.status = 'agendada' and old.status = 'aguardando_aprovacao' then
      new.approved_by := auth.uid(); new.approved_at := now();
    end if;
    insert into campaign_events (workspace_id, campaign_id, from_status, to_status, actor_id)
    values (new.workspace_id, new.id, old.status, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger campaigns_guard before update on campaigns for each row execute function guard_campaign();

-- One delivery per campaign+customer (idempotency). wamid unique to dedupe webhooks.
create table deliveries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  campaign_id uuid not null references campaigns(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  idempotency_key text not null unique,
  status delivery_status not null default 'pendente',
  wamid text unique,
  attempts int not null default 0,
  retry_at timestamptz,
  cost numeric(8,4) not null default 0,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  responded_at timestamptz,
  opted_out boolean not null default false,
  failure_reason text,
  simulated boolean not null default false,
  unique (campaign_id, customer_id)
);
create index on deliveries (campaign_id, status);

create table suppression_list (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  phone_e164 text not null,
  reason text not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, phone_e164)
);

create table sending_rules (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  execution_mode execution_mode not null default 'assistido',
  quiet_start smallint not null default 21 check (quiet_start between 0 and 23),
  quiet_end smallint not null default 9 check (quiet_end between 0 and 23),
  allow_sunday boolean not null default false,
  frequency_max int not null default 2 check (frequency_max between 1 and 14),
  frequency_window_days int not null default 7 check (frequency_window_days between 1 and 60),
  monthly_budget numeric(10,2) not null default 600,
  per_campaign_budget numeric(10,2) not null default 250,
  emergency_stop boolean not null default false,
  autonomous_replies boolean not null default false,
  timezone text not null default 'America/Sao_Paulo',
  updated_at timestamptz not null default now()
);

create table automation_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  objective text not null,
  enabled boolean not null default false,
  cadence text not null default 'semanal' check (cadence in ('diaria','semanal')),
  authorized_for_automatic boolean not null default false,
  authorized_by uuid,
  max_cost_per_run numeric(10,2) not null default 50,
  min_audience int not null default 10,
  last_run_at timestamptz,
  unique (workspace_id, objective)
);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  assigned_to uuid,
  agent_paused boolean not null default false,
  escalated boolean not null default false,
  escalation_reason text,
  unread_count int not null default 0,
  last_inbound_at timestamptz,
  last_message_at timestamptz,
  unique (workspace_id, customer_id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  wamid text unique,
  body text not null,
  sent_by text check (sent_by in ('cliente','humano','agente','campanha')),
  ai_suggestion boolean not null default false,
  at timestamptz not null default now()
);
create index on messages (conversation_id, at);

-- Non-secret config is readable by members; the secret column is never granted to client roles.
create table integrations (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null check (provider in ('whatsapp','openai','anthropic')),
  config jsonb not null default '{}',        -- waba_id, phone_number_id, model… (no secrets)
  secret_ciphertext text,                    -- AES-256-GCM envelope, decrypted only server-side
  status text not null default 'desconectado' check (status in ('desconectado','conectado','erro')),
  last_checked_at timestamptz,
  last_error text,
  primary key (workspace_id, provider)
);

create table ai_usage (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null,
  model text not null,
  input_tokens int not null,
  output_tokens int not null,
  purpose text not null,
  at timestamptz not null default now()
);

-- Webhook dedupe: Meta retries deliveries; process each event once.
create table webhook_events (
  event_key text primary key,
  workspace_id uuid references workspaces(id) on delete cascade,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- Durable job queue (scheduled campaigns, retries, automation runs). Workers use service_role.
create table job_queue (
  id bigint generated always as identity primary key,
  workspace_id uuid references workspaces(id) on delete cascade,
  kind text not null,
  payload jsonb not null default '{}',
  idempotency_key text unique,
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  max_attempts int not null default 8,
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  locked_at timestamptz,
  locked_by text,
  last_error text
);
create index on job_queue (status, run_at);

create or replace function claim_jobs(p_worker text, p_limit int default 10) returns setof job_queue
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and current_user not in ('postgres','service_role') then raise exception 'workers only'; end if;
  return query
  update job_queue j set status = 'running', locked_at = now(), locked_by = p_worker, attempts = j.attempts + 1
  where j.id in (
    select id from job_queue
    where (status = 'queued' and run_at <= now())
       or (status = 'running' and locked_at < now() - interval '10 minutes') -- recover crashed workers
    order by run_at
    for update skip locked
    limit p_limit
  )
  returning j.*;
end $$;

-- ───────────────────────────── RLS ─────────────────────────────
alter table workspaces enable row level security;
alter table workspace_members enable row level security;
alter table agency_staff enable row level security;
alter table agency_access_grants enable row level security;
alter table audit_logs enable row level security;
alter table customers enable row level security;
alter table consent_events enable row level security;
alter table products enable row level security;
alter table orders enable row level security;
alter table segments enable row level security;
alter table message_templates enable row level security;
alter table campaigns enable row level security;
alter table campaign_events enable row level security;
alter table deliveries enable row level security;
alter table suppression_list enable row level security;
alter table sending_rules enable row level security;
alter table automation_rules enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table integrations enable row level security;
alter table ai_usage enable row level security;
alter table webhook_events enable row level security; -- no client policies: service role only
alter table job_queue enable row level security;      -- no client policies: service role only

-- workspaces: members see theirs; agency staff see metadata of all (for administration)
create policy ws_select on workspaces for select using (is_member(id) or is_agency_staff());
create policy ws_update on workspaces for update using (has_role(id, array['owner','admin']::member_role[]));

create policy members_select on workspace_members for select using (is_member(workspace_id));
create policy members_write on workspace_members for all
  using (has_role(workspace_id, array['owner']::member_role[])) with check (has_role(workspace_id, array['owner']::member_role[]));

create policy staff_self on agency_staff for select using (user_id = auth.uid());

create policy grants_select on agency_access_grants for select using (is_member(workspace_id) or granted_to = auth.uid());
create policy grants_insert on agency_access_grants for insert
  with check (has_role(workspace_id, array['owner','admin']::member_role[]) and granted_by = auth.uid());
create policy grants_revoke on agency_access_grants for update using (has_role(workspace_id, array['owner','admin']::member_role[]));

create policy audit_select on audit_logs for select
  using (has_role(workspace_id, array['owner','admin']::member_role[]) or is_agency_staff());

-- Customer data: members only. Agency staff NEVER read these tables directly; they use the audited
-- function agency_read_customers(), which requires an active grant from the workspace.
do $$
declare t text;
begin
  foreach t in array array['customers','consent_events','orders','deliveries','conversations','messages','suppression_list'] loop
    execute format('create policy %I on %I for select using (is_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on %I for insert with check (has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]))', t || '_insert', t);
    execute format('create policy %I on %I for update using (has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]))', t || '_update', t);
    execute format('create policy %I on %I for delete using (has_role(workspace_id, array[''owner'',''admin'']::member_role[]))', t || '_delete', t);
  end loop;
  foreach t in array array['products','segments','message_templates','campaigns','campaign_events','automation_rules','ai_usage'] loop
    execute format('create policy %I on %I for select using (is_member(workspace_id))', t || '_select', t);
    execute format('create policy %I on %I for insert with check (has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]))', t || '_insert', t);
    execute format('create policy %I on %I for update using (has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]))', t || '_update', t);
    execute format('create policy %I on %I for delete using (has_role(workspace_id, array[''owner'',''admin'']::member_role[]))', t || '_delete', t);
  end loop;
end $$;

-- Budget, quiet hours, emergency stop and execution mode: owners/admins only.
create policy rules_select on sending_rules for select using (is_member(workspace_id));
create policy rules_write on sending_rules for all
  using (has_role(workspace_id, array['owner','admin']::member_role[])) with check (has_role(workspace_id, array['owner','admin']::member_role[]));
-- Automatic-mode authorization of a rule is owner-only.
create or replace function guard_automation() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.authorized_for_automatic and (tg_op = 'INSERT' or not old.authorized_for_automatic) then
    if not has_role(new.workspace_id, array['owner']::member_role[]) and auth.role() <> 'service_role' then
      raise exception 'only the owner can authorize automatic execution';
    end if;
    new.authorized_by := auth.uid();
  end if;
  return new;
end $$;
create trigger automation_guard before insert or update on automation_rules for each row execute function guard_automation();

create policy integ_select on integrations for select using (has_role(workspace_id, array['owner','admin']::member_role[]));
create policy integ_write on integrations for all
  using (has_role(workspace_id, array['owner','admin']::member_role[])) with check (has_role(workspace_id, array['owner','admin']::member_role[]));

-- Column-level protection for secrets (on top of RLS).
revoke all on integrations from anon, authenticated;
grant select (workspace_id, provider, config, status, last_checked_at, last_error) on integrations to authenticated;
grant insert (workspace_id, provider, config, status), update (config, status) on integrations to authenticated;
revoke all on webhook_events, job_queue from anon, authenticated;
revoke update, delete on audit_logs from anon, authenticated;
revoke insert on audit_logs from anon, authenticated; -- inserts only through log_audit()

-- ───────────────────────────── agency functions (audited) ─────────────────────────────
create or replace function agency_read_customers(ws uuid)
returns table (id uuid, name text, phone_e164 text, consent consent_status, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not agency_has_grant(ws) then raise exception 'no active authorization from this workspace'; end if;
  insert into audit_logs (workspace_id, actor_id, actor_type, action, target) values (ws, auth.uid(), 'agency', 'agency_read_customers', ws::text);
  return query select c.id, c.name, c.phone_e164, c.consent, c.created_at from customers c where c.workspace_id = ws;
end $$;

create or replace function agency_pause_agent(ws uuid, p_paused boolean, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'agency staff only'; end if;
  update workspaces set agent_paused = p_paused where id = ws;
  insert into audit_logs (workspace_id, actor_id, actor_type, action, data)
  values (ws, auth.uid(), 'agency', case when p_paused then 'agency_paused_agent' else 'agency_resumed_agent' end, jsonb_build_object('reason', p_reason));
end $$;

create or replace function agency_set_limits(ws uuid, p_limits jsonb, p_features jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from agency_staff where user_id = auth.uid() and role = 'admin') then raise exception 'agency admins only'; end if;
  update workspaces set limits = coalesce(p_limits, limits), features = coalesce(p_features, features) where id = ws;
  insert into audit_logs (workspace_id, actor_id, actor_type, action, data)
  values (ws, auth.uid(), 'agency', 'agency_set_limits', jsonb_build_object('limits', p_limits, 'features', p_features));
end $$;

-- ───────────────────────────── LGPD ─────────────────────────────
-- Export everything held about one customer (data subject access request).
create or replace function lgpd_export_customer(p_customer uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ws uuid; result jsonb;
begin
  select workspace_id into ws from customers where id = p_customer;
  if ws is null or not has_role(ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  select jsonb_build_object(
    'cliente', to_jsonb(c) - 'workspace_id',
    'consentimentos', coalesce((select jsonb_agg(to_jsonb(e) - 'workspace_id') from consent_events e where e.customer_id = c.id), '[]'),
    'pedidos', coalesce((select jsonb_agg(to_jsonb(o) - 'workspace_id') from orders o where o.customer_id = c.id), '[]'),
    'mensagens', coalesce((select jsonb_agg(jsonb_build_object('direcao', m.direction, 'texto', m.body, 'em', m.at))
                  from messages m join conversations cv on cv.id = m.conversation_id where cv.customer_id = c.id), '[]'),
    'envios', coalesce((select jsonb_agg(jsonb_build_object('campanha', d.campaign_id, 'status', d.status, 'em', d.sent_at)) from deliveries d where d.customer_id = c.id), '[]')
  ) into result from customers c where c.id = p_customer;
  insert into audit_logs (workspace_id, actor_id, actor_type, action, target) values (ws, auth.uid(), 'user', 'lgpd_export', p_customer::text);
  return result;
end $$;

-- Erase a customer: personal data is deleted; the phone stays hashed in the suppression list so
-- the person is never messaged again (legitimate interest), and aggregate counts remain.
create or replace function lgpd_delete_customer(p_customer uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare ws uuid; ph text;
begin
  select workspace_id, phone_e164 into ws, ph from customers where id = p_customer;
  if ws is null or not has_role(ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  insert into suppression_list (workspace_id, phone_e164, reason)
  values (ws, 'sha256:' || encode(digest(ph, 'sha256'), 'hex'), 'lgpd_exclusao') on conflict do nothing;
  delete from customers where id = p_customer; -- cascades to orders, deliveries, conversations, messages, consent_events
  insert into audit_logs (workspace_id, actor_id, actor_type, action, target) values (ws, auth.uid(), 'user', 'lgpd_delete', p_customer::text);
end $$;

-- Retention: run daily by the job worker. Deletes message bodies and webhook payloads past retention.
create or replace function apply_retention() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from messages m using workspaces w
   where m.workspace_id = w.id and m.at < now() - make_interval(days => w.retention_days);
  get diagnostics n = row_count;
  delete from webhook_events where received_at < now() - interval '30 days';
  return n;
end $$;
revoke execute on function apply_retention() from public, anon, authenticated;
revoke execute on function claim_jobs(text, int) from public, anon, authenticated;
