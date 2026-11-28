-- Forma Workspace (customer portal) + Forma Control (internal admin).
-- Extends the existing multi-tenant schema: `workspaces` are the organizations, `workspace_members` the
-- customer roles (owner/admin = customer administrator, operator/viewer = customer member) and
-- `agency_staff` the Forma roles (admin = super admin, support = operator).
--
-- Principles
-- - Forma staff manage workspaces, entitlements, pricing and usage, but still never read customer data
--   directly (that keeps requiring a time-boxed grant, as before).
-- - Entitlements are enforced in the database: Revenue data is readable/writable only while the Revenue
--   agent is ACTIVE for that workspace. A locked card in the UI is only a hint.
-- - Registering an agent never makes it operational: only agents whose availability is `available` or
--   `early_access` can be activated for a customer.
-- - Every administrative change is written to the append-only audit log.

-- ───────────────────────────── organization profile ─────────────────────────────
alter table workspaces
  add column if not exists language text not null default 'pt-BR' check (language in ('pt-BR','en')),
  add column if not exists timezone text not null default 'America/Sao_Paulo',
  add column if not exists currency text not null default 'BRL' check (currency in ('BRL','USD','EUR','GBP')),
  add column if not exists legal_name text,
  add column if not exists plan_name text,
  add column if not exists created_by uuid;

-- ───────────────────────────── roles ─────────────────────────────
create or replace function is_agency_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from agency_staff s where s.user_id = auth.uid() and s.role = 'admin');
$$;

-- ───────────────────────────── agent catalog ─────────────────────────────
create table agent_catalog (
  id text primary key check (id ~ '^[a-z][a-z0-9-]{1,40}$'),
  name text not null,
  tagline text not null,
  description text not null default '',
  icon text not null default 'sparkle',
  art text not null default 'wave',
  availability text not null default 'coming_soon' check (availability in ('available','early_access','coming_soon')),
  health text not null default 'not_operational' check (health in ('operational','degraded','not_operational')),
  app_url text,
  capabilities jsonb not null default '[]',
  required_integrations jsonb not null default '[]',
  default_config jsonb not null default '{}',
  default_limits jsonb not null default '{}',
  industries text[] not null default '{}',
  version text not null default '0.1.0',
  sort int not null default 100,
  updated_at timestamptz not null default now()
);

insert into agent_catalog (id, name, tagline, description, icon, art, availability, health, app_url, capabilities, required_integrations, industries, version, sort) values
  ('revenue', 'Revenue', 'Your personal growth agent.', 'Finds inactive and high-value customers, prepares WhatsApp campaigns for approval and measures the results.', 'chart', 'wave', 'early_access', 'operational', '#/conta/{workspace}',
   '["Customer base analysis","Campaign preparation","Approval workflow","Consent and opt-out handling"]', '["whatsapp","csv"]', '{food,retail,services}', '0.9.0', 1),
  ('support', 'Support', 'Customer experience that never sleeps.', 'Answers common customer questions around the clock and hands off to your team when a person is needed.', 'headset', 'support', 'coming_soon', 'not_operational', null,
   '["Site and WhatsApp answers","Knowledge base","Human handoff"]', '["whatsapp"]', '{food,retail,services}', '0.3.0', 2),
  ('sales', 'Sales', 'Turn conversations into customers.', 'Captures and qualifies leads from conversations and turns them into clear sales opportunities.', 'bolt', 'sales', 'coming_soon', 'not_operational', null,
   '["Lead capture","Qualification","Follow-ups"]', '["whatsapp","crm"]', '{services,retail}', '0.2.0', 3),
  ('knowledge', 'Knowledge', 'Your company''s knowledge, unlocked.', 'Answers questions from your company documents, with the source for every answer.', 'layers', 'knowledge', 'coming_soon', 'not_operational', null,
   '["Document search","Answers with sources"]', '[]', '{services}', '0.2.0', 4),
  ('operations', 'Operations', 'Automate routines and reduce busywork.', 'Turns documents like invoices into organized, approved work, with a person in control.', 'grid', 'operations', 'coming_soon', 'not_operational', null,
   '["Document extraction","Approval steps"]', '[]', '{services,retail}', '0.2.0', 5),
  ('rights', 'Rights', 'Protect your brand and products online.', 'Discovers potential infringements, investigates suspicious listings and prepares enforcement with human approval.', 'eye', 'rights', 'coming_soon', 'not_operational', 'https://agentsbyforma.com/demo/rights',
   '["Protected assets","Image matching","Investigations","Enforcement drafts"]', '[]', '{retail,brands}', '0.1.0', 6),
  ('contract-intelligence', 'Contract Intelligence', 'Analyze contracts, changes and tender requirements.', 'Compares contract versions deterministically, explains what changed and reviews tender requirements.', 'file', 'contract', 'coming_soon', 'not_operational', 'https://agentsbyforma.com/demo/contract-intelligence',
   '["Contract comparison","Tender review","Reports"]', '[]', '{services,construction,public}', '0.1.0', 7);

-- ───────────────────────────── entitlements ─────────────────────────────
create table organization_agents (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text not null references agent_catalog(id),
  status text not null check (status in ('active','paused','suspended')),
  config jsonb not null default '{}',
  limits jsonb not null default '{}',
  setup_fee numeric(12,2) not null default 0 check (setup_fee >= 0),
  monthly_fee numeric(12,2) not null default 0 check (monthly_fee >= 0),
  currency text not null default 'BRL' check (currency in ('BRL','USD','EUR','GBP')),
  activated_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, agent_id)
);

-- True only for members of the workspace while the agent is ACTIVE there.
create or replace function agent_enabled(ws uuid, p_agent text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organization_agents a where a.workspace_id = ws and a.agent_id = p_agent and a.status = 'active') and is_member(ws);
$$;

-- Existing real workspaces keep working: they were using Revenue before entitlements existed.
insert into organization_agents (workspace_id, agent_id, status)
  select id, 'revenue', 'active' from workspaces where not is_demo on conflict do nothing;

-- Revenue data: membership AND an active Revenue entitlement (on top of the existing role checks).
do $$
declare t text;
begin
  foreach t in array array['customers','consent_events','orders','deliveries','conversations','messages','suppression_list',
                           'segments','message_templates','campaigns','campaign_events','automation_rules'] loop
    execute format('drop policy if exists %I on %I', t || '_select', t);
    execute format('drop policy if exists %I on %I', t || '_insert', t);
    execute format('drop policy if exists %I on %I', t || '_update', t);
    execute format('drop policy if exists %I on %I', t || '_delete', t);
    execute format('create policy %I on %I for select using (is_member(workspace_id) and agent_enabled(workspace_id, ''revenue''))', t || '_select', t);
    execute format('create policy %I on %I for insert with check (has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]) and agent_enabled(workspace_id, ''revenue''))', t || '_insert', t);
    execute format('create policy %I on %I for update using (has_role(workspace_id, array[''owner'',''admin'',''operator'']::member_role[]) and agent_enabled(workspace_id, ''revenue''))', t || '_update', t);
    execute format('create policy %I on %I for delete using (has_role(workspace_id, array[''owner'',''admin'']::member_role[]) and agent_enabled(workspace_id, ''revenue''))', t || '_delete', t);
  end loop;
end $$;

-- ───────────────────────────── portal records ─────────────────────────────
create table activation_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text not null references agent_catalog(id),
  requested_by uuid not null,
  message text,
  status text not null default 'pending' check (status in ('pending','approved','declined')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index on activation_requests (workspace_id, agent_id) where status = 'pending';

create table workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role member_role not null,
  invited_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz
);
create unique index on workspace_invites (workspace_id, lower(email)) where accepted_at is null;

create table notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('approval','recommendation','task','integration','report','alert')),
  title text not null,
  body text,
  href text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on notifications (workspace_id, created_at desc);

create table agent_updates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text not null references agent_catalog(id),
  title text not null,
  body text,
  impact text,          -- only when supported by data; the UI never invents one
  href text,
  priority int not null default 50 check (priority between 0 and 100),
  needs_decision boolean not null default false,
  created_at timestamptz not null default now(),
  dismissed_at timestamptz
);

create table impact_reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  period date not null,                 -- first day of the month
  agent_id text references agent_catalog(id),
  metrics jsonb not null default '{}',  -- measured values only; estimates carry {"estimated": true}
  summary text,
  generated_at timestamptz not null default now(),
  delivered jsonb not null default '{}', -- {"email": "...", "whatsapp": "..."} when sent
  unique (workspace_id, period, agent_id)
);

create table usage_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text references agent_catalog(id),
  kind text not null check (kind in ('llm','whatsapp','processing','storage','third_party','other')),
  quantity numeric(14,2) not null default 0,
  unit text not null default 'unit',
  cost numeric(12,4) not null default 0 check (cost >= 0),
  currency text not null default 'USD' check (currency in ('BRL','USD','EUR','GBP')),
  paid_by text not null default 'forma' check (paid_by in ('forma','customer')),
  measured boolean not null default true,   -- false = allocated or estimated
  note text,
  at timestamptz not null default now()
);
create index on usage_events (workspace_id, at desc);

create table billing_records (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('setup_fee','recurring','usage_passthrough','payment','credit')),
  description text not null,
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null check (currency in ('BRL','USD','EUR','GBP')),
  status text not null default 'scheduled' check (status in ('scheduled','invoiced','paid','overdue','void')),
  period_start date,
  period_end date,
  due_date date,
  paid_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);

alter table integrations drop constraint if exists integrations_provider_check;
alter table integrations add constraint integrations_provider_check
  check (provider in ('whatsapp','openai','anthropic','consumer','csv','crm','pos','email'));
alter table integrations add column if not exists last_sync_at timestamptz;

-- ───────────────────────────── RLS ─────────────────────────────
alter table agent_catalog enable row level security;
alter table organization_agents enable row level security;
alter table activation_requests enable row level security;
alter table workspace_invites enable row level security;
alter table notifications enable row level security;
alter table agent_updates enable row level security;
alter table impact_reports enable row level security;
alter table usage_events enable row level security;
alter table billing_records enable row level security;

create policy catalog_select on agent_catalog for select using (auth.uid() is not null);
create policy catalog_admin on agent_catalog for all using (is_agency_admin()) with check (is_agency_admin());
create policy entitlements_select on organization_agents for select using (is_member(workspace_id) or is_agency_staff());
create policy requests_select on activation_requests for select using (has_role(workspace_id, array['owner','admin']::member_role[]) or is_agency_staff());
create policy invites_select on workspace_invites for select using (has_role(workspace_id, array['owner','admin']::member_role[]) or is_agency_staff());
create policy notif_select on notifications for select using (is_member(workspace_id));
create policy updates_select on agent_updates for select using (agent_enabled(workspace_id, agent_id));
create policy reports_select on impact_reports for select using (is_member(workspace_id));
create policy billing_select on billing_records for select using (has_role(workspace_id, array['owner','admin']::member_role[]) or is_agency_staff());
create policy usage_select on usage_events for select using (is_agency_staff());
-- No insert/update/delete policies: every write goes through the functions below.

-- ───────────────────────────── customer functions ─────────────────────────────
-- Workspace profile + entitlements for the portal home. Members only.
create or replace function portal_workspace(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb;
begin
  if not is_member(p_ws) then raise exception 'not allowed'; end if;
  select jsonb_build_object(
    'id', w.id, 'name', w.name, 'industry', w.industry, 'language', w.language, 'timezone', w.timezone, 'currency', w.currency,
    'status', w.status, 'agent_paused', w.agent_paused,
    'role', (select m.role from workspace_members m where m.workspace_id = w.id and m.user_id = auth.uid()),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('agent_id', a.agent_id, 'status', a.status, 'activated_at', a.activated_at)) from organization_agents a where a.workspace_id = w.id), '[]'),
    'pending_requests', coalesce((select jsonb_agg(q.agent_id) from activation_requests q where q.workspace_id = w.id and q.status = 'pending'), '[]'))
  into r from workspaces w where w.id = p_ws;
  return r;
end $$;

-- Opening an agent: rejected unless the agent is active for this workspace and the caller is a member.
create or replace function open_agent(p_ws uuid, p_agent text) returns text
language plpgsql stable security definer set search_path = public as $$
declare url text;
begin
  if not agent_enabled(p_ws, p_agent) then raise exception 'agent not enabled for this workspace'; end if;
  select replace(coalesce(app_url, ''), '{workspace}', p_ws::text) into url from agent_catalog where id = p_agent;
  return url;
end $$;

create or replace function request_activation(p_ws uuid, p_agent text, p_message text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if not has_role(p_ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  if not exists (select 1 from agent_catalog where agent_catalog.id = p_agent) then raise exception 'unknown agent'; end if;
  if exists (select 1 from organization_agents a where a.workspace_id = p_ws and a.agent_id = p_agent and a.status = 'active') then raise exception 'agent already active'; end if;
  insert into activation_requests (workspace_id, agent_id, requested_by, message) values (p_ws, p_agent, auth.uid(), left(p_message, 1000))
    on conflict (workspace_id, agent_id) where status = 'pending' do update set message = excluded.message
    returning activation_requests.id into id;
  perform log_audit(p_ws, 'agent.activation_requested', p_agent, jsonb_build_object('message', left(p_message, 200)));
  return id;
end $$;

-- After signing in: join the workspaces this e-mail was invited to.
create or replace function accept_my_invites() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; inv record; em text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or em = '' then return 0; end if;
  for inv in select * from workspace_invites where lower(email) = em and accepted_at is null and expires_at > now() loop
    insert into workspace_members (workspace_id, user_id, role) values (inv.workspace_id, auth.uid(), inv.role)
      on conflict (workspace_id, user_id) do nothing;
    update workspace_invites set accepted_at = now() where id = inv.id;
    insert into audit_logs (workspace_id, actor_id, actor_type, action, target) values (inv.workspace_id, auth.uid(), 'user', 'member.joined', em);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function mark_notifications_read(p_ws uuid, p_ids uuid[] default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'not allowed'; end if;
  update notifications set read_at = now() where workspace_id = p_ws and read_at is null and (p_ids is null or id = any(p_ids));
end $$;

-- ───────────────────────────── Forma Control functions ─────────────────────────────
create or replace function admin_create_workspace(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid; nm text := left(trim(coalesce(p ->> 'name', '')), 120);
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  if length(nm) < 2 then raise exception 'workspace name is required'; end if;
  insert into workspaces (name, industry, language, timezone, currency, legal_name, plan_name, created_by, status)
  values (nm, nullif(p ->> 'industry', ''), coalesce(p ->> 'language', 'pt-BR'), coalesce(p ->> 'timezone', 'America/Sao_Paulo'),
          coalesce(p ->> 'currency', 'BRL'), nullif(p ->> 'legal_name', ''), nullif(p ->> 'plan_name', ''), auth.uid(), 'active')
  returning id into ws;
  insert into sending_rules (workspace_id) values (ws) on conflict do nothing;
  perform log_audit(ws, 'workspace.create', nm, p - 'admin_email', 'agency');
  return ws;
end $$;

create or replace function admin_invite(p_ws uuid, p_email text, p_role member_role default 'owner') returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if not is_agency_staff() and not has_role(p_ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  if p_role = 'owner' and not (is_agency_staff() or has_role(p_ws, array['owner']::member_role[])) then raise exception 'only an owner can invite an owner'; end if;
  insert into workspace_invites (workspace_id, email, role, invited_by) values (p_ws, lower(trim(p_email)), p_role, auth.uid())
    on conflict (workspace_id, lower(email)) where accepted_at is null do update set role = excluded.role, expires_at = now() + interval '14 days'
    returning workspace_invites.id into id;
  perform log_audit(p_ws, 'member.invited', lower(trim(p_email)), jsonb_build_object('role', p_role), case when is_agency_staff() then 'agency' else 'user' end);
  return id;
end $$;

-- Activate, pause, suspend or remove (p_status = null) an agent for a workspace, with custom pricing.
create or replace function admin_set_agent(p_ws uuid, p_agent text, p_status text, p_setup_fee numeric default null, p_monthly_fee numeric default null,
                                           p_currency text default null, p_config jsonb default null, p_limits jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare avail text; nm text; prev text;
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  select availability, name into avail, nm from agent_catalog where id = p_agent;
  if avail is null then raise exception 'unknown agent'; end if;
  select status into prev from organization_agents where workspace_id = p_ws and agent_id = p_agent;
  if p_status is null then
    delete from organization_agents where workspace_id = p_ws and agent_id = p_agent;
  else
    if p_status not in ('active','paused','suspended') then raise exception 'invalid status'; end if;
    if p_status = 'active' and avail = 'coming_soon' then raise exception 'agent is not available yet'; end if;
    insert into organization_agents (workspace_id, agent_id, status, setup_fee, monthly_fee, currency, config, limits)
    values (p_ws, p_agent, p_status, coalesce(p_setup_fee, 0), coalesce(p_monthly_fee, 0), coalesce(p_currency, (select currency from workspaces where id = p_ws)),
            coalesce(p_config, (select default_config from agent_catalog where id = p_agent)), coalesce(p_limits, (select default_limits from agent_catalog where id = p_agent)))
    on conflict (workspace_id, agent_id) do update set
      status = excluded.status,
      setup_fee = coalesce(p_setup_fee, organization_agents.setup_fee),
      monthly_fee = coalesce(p_monthly_fee, organization_agents.monthly_fee),
      currency = coalesce(p_currency, organization_agents.currency),
      config = coalesce(p_config, organization_agents.config),
      limits = coalesce(p_limits, organization_agents.limits),
      activated_at = case when organization_agents.status <> 'active' and excluded.status = 'active' then now() else organization_agents.activated_at end,
      updated_at = now();
  end if;
  update activation_requests set status = 'approved', decided_by = auth.uid(), decided_at = now()
    where workspace_id = p_ws and agent_id = p_agent and status = 'pending' and p_status = 'active';
  if p_status = 'active' and coalesce(prev, '') <> 'active' then
    insert into notifications (workspace_id, kind, title, body, href) values (p_ws, 'task', nm || ' is now active', 'Your ' || nm || ' agent is ready to use.', '#/workspace/agents/' || p_agent);
  end if;
  perform log_audit(p_ws, case when p_status is null then 'agent.removed' else 'agent.' || p_status end, p_agent,
    jsonb_build_object('previous', prev, 'setup_fee', p_setup_fee, 'monthly_fee', p_monthly_fee, 'currency', p_currency), 'agency');
end $$;

create or replace function admin_decide_request(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r activation_requests;
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  select * into r from activation_requests where id = p_id and status = 'pending';
  if r.id is null then raise exception 'request not found'; end if;
  if p_approve then perform admin_set_agent(r.workspace_id, r.agent_id, 'active');
  else
    update activation_requests set status = 'declined', decided_by = auth.uid(), decided_at = now() where id = p_id;
    perform log_audit(r.workspace_id, 'agent.activation_declined', r.agent_id, '{}', 'agency');
  end if;
end $$;

create or replace function admin_set_workspace_status(p_ws uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  if p_status not in ('active','paused','suspended') then raise exception 'invalid status'; end if;
  update workspaces set status = p_status where id = p_ws;
  perform log_audit(p_ws, 'workspace.' || p_status, null, '{}', 'agency');
end $$;

create or replace function admin_add_billing(p_ws uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid;
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  insert into billing_records (workspace_id, kind, description, amount, currency, status, period_start, period_end, due_date, paid_at, created_by)
  values (p_ws, p ->> 'kind', left(p ->> 'description', 200), (p ->> 'amount')::numeric, p ->> 'currency', coalesce(p ->> 'status', 'scheduled'),
          (p ->> 'period_start')::date, (p ->> 'period_end')::date, (p ->> 'due_date')::date, (p ->> 'paid_at')::timestamptz, auth.uid())
  returning billing_records.id into id;
  perform log_audit(p_ws, 'billing.record', p ->> 'kind', p, 'agency');
  return id;
end $$;

-- Manual cost entries (e.g. a monthly WhatsApp invoice). Automated meters insert with the service role.
create or replace function admin_add_usage(p_ws uuid, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  insert into usage_events (workspace_id, agent_id, kind, quantity, unit, cost, currency, paid_by, measured, note, at)
  values (p_ws, nullif(p ->> 'agent_id', ''), p ->> 'kind', coalesce((p ->> 'quantity')::numeric, 0), coalesce(p ->> 'unit', 'unit'),
          (p ->> 'cost')::numeric, coalesce(p ->> 'currency', 'USD'), coalesce(p ->> 'paid_by', 'forma'), coalesce((p ->> 'measured')::boolean, false),
          left(p ->> 'note', 200), coalesce((p ->> 'at')::timestamptz, now()));
  perform log_audit(p_ws, 'usage.manual_entry', p ->> 'kind', p, 'agency');
end $$;

-- One row per workspace for the Control table: no customer personal data.
create or replace function admin_workspaces() returns table (
  id uuid, name text, industry text, status text, plan_name text, currency text, created_at timestamptz,
  agents jsonb, mrr numeric, usage_cost_30d numeric, members int, pending_requests int, attention boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  return query
  select w.id, w.name, w.industry, w.status, w.plan_name, w.currency, w.created_at,
    coalesce((select jsonb_agg(jsonb_build_object('agent_id', a.agent_id, 'status', a.status, 'monthly_fee', a.monthly_fee, 'currency', a.currency) order by c.sort)
              from organization_agents a join agent_catalog c on c.id = a.agent_id where a.workspace_id = w.id), '[]'),
    coalesce((select sum(a.monthly_fee) from organization_agents a where a.workspace_id = w.id and a.status = 'active'), 0),
    coalesce((select sum(u.cost) from usage_events u where u.workspace_id = w.id and u.paid_by = 'forma' and u.at > now() - interval '30 days'), 0),
    (select count(*)::int from workspace_members m where m.workspace_id = w.id),
    (select count(*)::int from activation_requests q where q.workspace_id = w.id and q.status = 'pending'),
    (w.status <> 'active' or exists (select 1 from integrations i where i.workspace_id = w.id and i.status = 'erro')
       or exists (select 1 from activation_requests q where q.workspace_id = w.id and q.status = 'pending')
       or exists (select 1 from billing_records b where b.workspace_id = w.id and b.status = 'overdue'))
  from workspaces w where not w.is_demo order by w.created_at desc;
end $$;

-- Operational log for Control (no customer personal data in these entries by design).
create or replace function admin_activity(p_limit int default 200) returns setof audit_logs
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  return query select * from audit_logs where action like any (array['workspace.%','agent.%','member.%','billing.%','usage.%','integration.%','agency_%','campaign.%','customers.import','orders.import'])
    order by at desc limit least(greatest(p_limit, 1), 1000);
end $$;

-- ───────────────────────────── grants ─────────────────────────────
revoke execute on function is_agency_admin(), agent_enabled(uuid, text), portal_workspace(uuid), open_agent(uuid, text), request_activation(uuid, text, text),
  accept_my_invites(), mark_notifications_read(uuid, uuid[]), admin_create_workspace(jsonb), admin_invite(uuid, text, member_role),
  admin_set_agent(uuid, text, text, numeric, numeric, text, jsonb, jsonb), admin_decide_request(uuid, boolean), admin_set_workspace_status(uuid, text),
  admin_add_billing(uuid, jsonb), admin_add_usage(uuid, jsonb), admin_workspaces(), admin_activity(int) from anon, public;
grant execute on function is_agency_admin(), agent_enabled(uuid, text), portal_workspace(uuid), open_agent(uuid, text), request_activation(uuid, text, text),
  accept_my_invites(), mark_notifications_read(uuid, uuid[]), admin_create_workspace(jsonb), admin_invite(uuid, text, member_role),
  admin_set_agent(uuid, text, text, numeric, numeric, text, jsonb, jsonb), admin_decide_request(uuid, boolean), admin_set_workspace_status(uuid, text),
  admin_add_billing(uuid, jsonb), admin_add_usage(uuid, jsonb), admin_workspaces(), admin_activity(int) to authenticated;

-- The Revenue app's own onboarding (#/conta) creates a workspace with Revenue active.
create or replace function create_workspace(p_name text, p_industry text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null or not is_agency_staff() then raise exception 'only Forma staff can create workspaces'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'workspace name is required'; end if;
  insert into workspaces (name, industry, created_by) values (left(trim(p_name), 120), p_industry, auth.uid()) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'owner');
  insert into sending_rules (workspace_id) values (ws) on conflict do nothing;
  insert into organization_agents (workspace_id, agent_id, status) values (ws, 'revenue', 'active');
  perform log_audit(ws, 'workspace.create', left(trim(p_name), 120), '{}'::jsonb, 'agency');
  return ws;
end $$;
