-- Seven-agent architecture: site. becomes the first capability of sales. (non-destructive), honest catalog states,
-- and per-agent commercial terms (negotiated price, included usage, optional capabilities, overage, dates).
-- Nothing here charges, activates or contacts anyone.

-- ───────────── catalog ─────────────
alter table agent_catalog drop constraint if exists agent_catalog_availability_check;
alter table agent_catalog add constraint agent_catalog_availability_check check (availability in ('available','early_access','coming_soon','retired'));

-- sales.: the website assistant (deterministic, already operating) is its first capability.
update agent_catalog set
  name = 'Sales',
  tagline = 'Transform conversations into sales opportunities.',
  description = 'A sales assistant on your website: it answers from what you publish, recommends products, builds the order with the customer and hands it ready to your WhatsApp. The catalog refreshes daily from your site.',
  icon = 'chat', availability = 'available', app_url = '#/workspace/sales?org={workspace}',
  capabilities = '["Website sales assistant","Product and menu sync","Product recommendations","Cart and price calculation","Order handed to WhatsApp","Anonymous conversion funnel"]',
  industries = '{food,retail}', sort = 2
where id = 'sales';

-- site. stays in the catalog only so existing rows, links and history keep working; it is no longer sold or shown.
update agent_catalog set availability = 'retired', app_url = '#/workspace/sales?org={workspace}', sort = 99 where id = 'site';

-- Agents without an operational engine are not sold as available.
update agent_catalog set availability = 'coming_soon' where id in ('support','knowledge','operations');
update agent_catalog set availability = 'available' where id in ('rights','contract-intelligence');
update agent_catalog set sort = 1 where id = 'revenue';
update agent_catalog set sort = 3 where id = 'support';
update agent_catalog set sort = 4 where id = 'knowledge';
update agent_catalog set sort = 5 where id = 'operations';
update agent_catalog set sort = 6 where id = 'rights';
update agent_catalog set sort = 7 where id = 'contract-intelligence';

-- ───────────── commercial terms per contracted agent ─────────────
alter table organization_agents add column if not exists cancelled_at timestamptz;
alter table organization_agents add column if not exists price_negotiated boolean not null default false;
alter table organization_agents add column if not exists included_capabilities text[] not null default '{}';
alter table organization_agents add column if not exists extra_capabilities jsonb not null default '[]'::jsonb;   -- [{id,name,monthly_fee}] only when contracted
alter table organization_agents add column if not exists overage jsonb not null default '{}'::jsonb;              -- {"messages": 0.12} only when contractually agreed
alter table organization_agents add column if not exists migrated_from text;

-- ───────────── site. → sales. for existing customers (same terms, no new charge) ─────────────
insert into organization_agents (workspace_id, agent_id, status, setup_fee, monthly_fee, currency, config, limits, activated_at, migrated_from)
select workspace_id, 'sales', status, setup_fee, monthly_fee, currency, config, limits, activated_at, 'site'
from organization_agents s where s.agent_id = 'site'
on conflict (workspace_id, agent_id) do nothing;

insert into audit_logs (workspace_id, actor_type, action, target, data)
select workspace_id, 'system', 'agent.migrated', 'site→sales', jsonb_build_object('note', 'site. capability now part of sales.; same terms, no new charge')
from organization_agents where agent_id = 'sales' and migrated_from = 'site';

-- Pending requests for site. become requests for sales.
update activation_requests set agent_id = 'sales' where agent_id = 'site' and status = 'pending'
  and not exists (select 1 from activation_requests r where r.workspace_id = activation_requests.workspace_id and r.agent_id = 'sales' and r.status = 'pending');

-- Retired agents can't be requested again.
create or replace function request_activation(p_ws uuid, p_agent text, p_message text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid; avail text;
begin
  if not has_role(p_ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  select availability into avail from agent_catalog where agent_catalog.id = p_agent;
  if avail is null or avail = 'retired' then raise exception 'unknown agent'; end if;
  if exists (select 1 from organization_agents a where a.workspace_id = p_ws and a.agent_id = p_agent and a.status = 'active') then raise exception 'agent already active'; end if;
  insert into activation_requests (workspace_id, agent_id, requested_by, message, kind)
    values (p_ws, p_agent, auth.uid(), left(p_message, 1000), case when avail = 'coming_soon' then 'interest' else 'activation' end)
    on conflict (workspace_id, agent_id) where status = 'pending' do update set message = coalesce(excluded.message, activation_requests.message)
    returning activation_requests.id into id;
  perform log_audit(p_ws, case when avail = 'coming_soon' then 'agent.interest_registered' else 'agent.activation_requested' end, p_agent, jsonb_build_object('message', left(p_message, 200)));
  insert into commercial_events (workspace_id, agent_id, event, actor) values (p_ws, p_agent, case when avail = 'coming_soon' then 'interest_registered' else 'activation_requested' end, auth.uid());
  return id;
end $$;

-- Portal: commercial terms for owners/admins include the new fields.
create or replace function portal_workspace(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r jsonb; admin boolean;
begin
  if not is_member(p_ws) then raise exception 'not allowed'; end if;
  admin := has_role(p_ws, array['owner','admin']::member_role[]);
  select jsonb_build_object(
    'id', w.id, 'name', w.name, 'industry', w.industry, 'language', w.language, 'timezone', w.timezone, 'currency', w.currency,
    'status', w.status, 'agent_paused', w.agent_paused,
    'role', (select m.role from workspace_members m where m.workspace_id = w.id and m.user_id = auth.uid()),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('agent_id', a.agent_id, 'status', a.status, 'activated_at', a.activated_at, 'cancelled_at', a.cancelled_at)
        || case when admin then jsonb_build_object('setup_fee', a.setup_fee, 'monthly_fee', a.monthly_fee, 'currency', a.currency, 'limits', a.limits,
             'included_capabilities', a.included_capabilities, 'extra_capabilities', a.extra_capabilities, 'overage', a.overage, 'price_negotiated', a.price_negotiated) else '{}'::jsonb end)
      from organization_agents a where a.workspace_id = w.id), '[]'),
    'pending_requests', coalesce((select jsonb_agg(q.agent_id) from activation_requests q where q.workspace_id = w.id and q.status = 'pending'), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'agent_id', q.agent_id, 'status', q.status, 'kind', q.kind, 'message', q.message, 'created_at', q.created_at) order by q.created_at desc)
      from activation_requests q where q.workspace_id = w.id and (admin or q.requested_by = auth.uid())), '[]'))
  into r from workspaces w where w.id = p_ws;
  return r;
end $$;
