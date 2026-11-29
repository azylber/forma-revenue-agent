-- Workspace Phase 1: value overview per workspace, commercial interest events, activation vs interest requests,
-- and the customer's own commercial terms (owners/admins only). Reads only; nothing is activated or charged here.

-- ───────────── requests: activation (available/early access) or interest (in development) ─────────────
alter table activation_requests add column if not exists kind text not null default 'activation' check (kind in ('activation','interest'));

create or replace function request_activation(p_ws uuid, p_agent text, p_message text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare id uuid; avail text;
begin
  if not has_role(p_ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  select availability into avail from agent_catalog where agent_catalog.id = p_agent;
  if avail is null then raise exception 'unknown agent'; end if;
  if exists (select 1 from organization_agents a where a.workspace_id = p_ws and a.agent_id = p_agent and a.status = 'active') then raise exception 'agent already active'; end if;
  insert into activation_requests (workspace_id, agent_id, requested_by, message, kind)
    values (p_ws, p_agent, auth.uid(), left(p_message, 1000), case when avail = 'coming_soon' then 'interest' else 'activation' end)
    on conflict (workspace_id, agent_id) where status = 'pending' do update set message = coalesce(excluded.message, activation_requests.message)
    returning activation_requests.id into id;
  perform log_audit(p_ws, case when avail = 'coming_soon' then 'agent.interest_registered' else 'agent.activation_requested' end, p_agent, jsonb_build_object('message', left(p_message, 200)));
  insert into commercial_events (workspace_id, agent_id, event, actor) values (p_ws, p_agent, case when avail = 'coming_soon' then 'interest_registered' else 'activation_requested' end, auth.uid());
  return id;
end $$;

-- ───────────── commercial interest events (privacy-appropriate: who/which agent/what, no behaviour trails) ─────────────
create table if not exists commercial_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text references agent_catalog(id),
  event text not null check (event in ('agent_viewed','demo_opened','activation_requested','interest_registered','bundle_viewed')),
  actor uuid,
  at timestamptz not null default now()
);
create index if not exists commercial_events_ws on commercial_events (workspace_id, at desc);
alter table commercial_events enable row level security;
create policy commercial_events_staff on commercial_events for select using (is_agency_staff());
revoke insert, update, delete on commercial_events from anon, authenticated;

-- One view per agent per person per day is enough to know there is interest.
create or replace function log_commercial_event(p_ws uuid, p_agent text, p_event text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_member(p_ws) then raise exception 'not allowed'; end if;
  if p_event not in ('agent_viewed','demo_opened','bundle_viewed') then raise exception 'unknown event'; end if;
  if p_agent is not null and not exists (select 1 from agent_catalog where id = p_agent) then raise exception 'unknown agent'; end if;
  if exists (select 1 from commercial_events e where e.workspace_id = p_ws and e.agent_id is not distinct from p_agent and e.event = p_event
             and e.actor = auth.uid() and e.at > now() - interval '1 day') then return; end if;
  insert into commercial_events (workspace_id, agent_id, event, actor) values (p_ws, p_agent, p_event, auth.uid());
end $$;
revoke execute on function log_commercial_event(uuid, text, text) from anon, public;
grant execute on function log_commercial_event(uuid, text, text) to authenticated;

-- ───────────── portal: requests with kind/date, and commercial terms for owners/admins ─────────────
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
    'agents', coalesce((select jsonb_agg(jsonb_build_object('agent_id', a.agent_id, 'status', a.status, 'activated_at', a.activated_at)
        || case when admin then jsonb_build_object('setup_fee', a.setup_fee, 'monthly_fee', a.monthly_fee, 'currency', a.currency, 'limits', a.limits) else '{}'::jsonb end)
      from organization_agents a where a.workspace_id = w.id), '[]'),
    'pending_requests', coalesce((select jsonb_agg(q.agent_id) from activation_requests q where q.workspace_id = w.id and q.status = 'pending'), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'agent_id', q.agent_id, 'status', q.status, 'kind', q.kind, 'message', q.message, 'created_at', q.created_at) order by q.created_at desc)
      from activation_requests q where q.workspace_id = w.id and (admin or q.requested_by = auth.uid())), '[]'))
  into r from workspaces w where w.id = p_ws;
  return r;
end $$;

-- ───────────── value overview ─────────────
-- Three classes, never mixed: confirmed (verified outcomes), activity (recorded events), estimated (none yet:
-- estimates need a documented method first). A metric is null when its source isn't available, 0 when measured as zero.
create or replace function workspace_overview(p_ws uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 400)));
  sinced date := ((now() - make_interval(days => greatest(1, least(p_days, 400)))) at time zone 'America/Sao_Paulo')::date;
  confirmed jsonb := '[]'; activity jsonb := '[]'; attention jsonb := '[]'; recent jsonb := '[]'; agents jsonb := '{}';
  c widget_clients; m widget_catalogs; v numeric; k int; k2 int;
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;

  -- revenue.
  if exists (select 1 from organization_agents where workspace_id = p_ws and agent_id = 'revenue' and status = 'active') then
    select count(*), coalesce(sum(total), 0) into k, v from orders where workspace_id = p_ws and not simulated and attributed_campaign_id is not null and ordered_at >= since;
    confirmed := confirmed || jsonb_build_array(
      jsonb_build_object('agent', 'revenue', 'id', 'attributed_orders', 'value', k, 'unit', 'count', 'source', 'orders.attributed_campaign_id'),
      jsonb_build_object('agent', 'revenue', 'id', 'attributed_revenue', 'value', v, 'unit', 'money', 'source', 'orders.total'));
    select count(distinct campaign_id) into k from campaign_events e join campaigns cp on cp.id = e.campaign_id
      where e.workspace_id = p_ws and e.to_status in ('em_andamento','concluida') and e.at >= since and not cp.simulated;
    select count(*) into k2 from customers where workspace_id = p_ws;
    activity := activity || jsonb_build_array(jsonb_build_object('agent', 'revenue', 'id', 'campaigns_sent', 'value', k, 'unit', 'count', 'source', 'campaign_events'));
    select count(*) into k from campaigns where workspace_id = p_ws and status = 'aguardando_aprovacao';
    if k > 0 then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'revenue', 'id', 'campaigns_awaiting', 'value', k, 'href', '#/conta/' || p_ws)); end if;
    agents := agents || jsonb_build_object('revenue', jsonb_build_object('customers', k2, 'awaiting', k,
      'last', (select max(at) from campaign_events where workspace_id = p_ws)));
    recent := recent || coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'agent', 'revenue', 'kind', 'campaign_' || e.to_status, 'text', cp.name))
      from (select * from campaign_events where workspace_id = p_ws order by at desc limit 5) e join campaigns cp on cp.id = e.campaign_id), '[]');
  end if;

  -- site.
  select * into c from widget_clients where workspace_id = p_ws limit 1;
  if c.client is not null and exists (select 1 from organization_agents where workspace_id = p_ws and agent_id = 'site' and status = 'active') then
    select * into m from widget_catalogs where client = c.client;
    select coalesce(sum(n), 0) into k from widget_events_daily where client = c.client and event = 'order_whatsapp' and day > sinced;
    select coalesce(sum(n), 0) into k2 from widget_events_daily where client = c.client and event = 'chat_open' and day > sinced;
    activity := activity || jsonb_build_array(
      jsonb_build_object('agent', 'site', 'id', 'orders_whatsapp', 'value', k, 'unit', 'count', 'source', 'widget_events_daily'),
      jsonb_build_object('agent', 'site', 'id', 'chats_opened', 'value', k2, 'unit', 'count', 'source', 'widget_events_daily'));
    if m.status = 'held' then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'site', 'id', 'menu_held', 'value', 1, 'href', '#/workspace/site?org=' || p_ws, 'at', m.checked_at)); end if;
    agents := agents || jsonb_build_object('site', jsonb_build_object('orders', k, 'chats', k2, 'menu_status', m.status, 'menu_items', coalesce(jsonb_array_length(m.products), 0), 'last', m.fetched_at));
    if m.fetched_at is not null then recent := recent || jsonb_build_array(jsonb_build_object('at', m.fetched_at, 'agent', 'site', 'kind', 'menu_refreshed', 'text', coalesce(jsonb_array_length(m.products), 0)::text)); end if;
  end if;

  -- rights.
  if exists (select 1 from organization_agents where workspace_id = p_ws and agent_id = 'rights' and status = 'active') then
    select count(*) into k from rights_candidates where workspace_id = p_ws and reviewed_at >= since;
    select count(*) into k2 from rights_candidates where workspace_id = p_ws and status = 'new';
    activity := activity || jsonb_build_array(jsonb_build_object('agent', 'rights', 'id', 'findings_reviewed', 'value', k, 'unit', 'count', 'source', 'rights_candidates.reviewed_at'));
    if k2 > 0 then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'rights', 'id', 'findings_awaiting', 'value', k2, 'href', '#/rights/' || p_ws || '/revisao')); end if;
    agents := agents || jsonb_build_object('rights', jsonb_build_object('awaiting', k2, 'reviewed', k,
      'open_cases', (select count(*) from rights_investigations where workspace_id = p_ws and status <> 'closed'), 'last', (select max(at) from rights_events where workspace_id = p_ws)));
    recent := recent || coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'agent', 'rights', 'kind', e.kind, 'text', ''))
      from (select * from rights_events where workspace_id = p_ws and kind in ('case_opened','evidence_added','notice_approved') order by at desc limit 5) e), '[]');
  end if;

  -- contracts.
  if exists (select 1 from organization_agents where workspace_id = p_ws and agent_id = 'contract-intelligence' and status = 'active') then
    select count(*) into k from ci_comparisons where workspace_id = p_ws and created_at >= since;
    activity := activity || jsonb_build_array(jsonb_build_object('agent', 'contract-intelligence', 'id', 'contracts_analyzed', 'value', k, 'unit', 'count', 'source', 'ci_comparisons'));
    agents := agents || jsonb_build_object('contract-intelligence', jsonb_build_object('analyses', k, 'documents', (select count(*) from ci_documents where workspace_id = p_ws),
      'last', (select max(created_at) from ci_comparisons where workspace_id = p_ws)));
    recent := recent || coalesce((select jsonb_agg(jsonb_build_object('at', x.created_at, 'agent', 'contract-intelligence', 'kind', 'analysis', 'text', ''))
      from (select created_at from ci_comparisons where workspace_id = p_ws order by created_at desc limit 5) x), '[]');
  end if;

  -- integrations with errors (owners/admins can fix them).
  attention := attention || coalesce((select jsonb_agg(jsonb_build_object('agent', null, 'id', 'integration_error', 'value', 1, 'provider', i.provider, 'href', '#/workspace/integrations?org=' || p_ws))
    from integrations i where i.workspace_id = p_ws and i.status = 'erro'), '[]');

  return jsonb_build_object('days', p_days, 'confirmed', confirmed, 'activity', activity, 'estimated', '[]'::jsonb, 'attention', attention, 'agents', agents,
    'recent', coalesce((select jsonb_agg(t.value order by t.value->>'at' desc) from (select value from jsonb_array_elements(recent) order by value->>'at' desc limit 12) t), '[]'));
end $$;
revoke execute on function workspace_overview(uuid, int) from anon, public;
grant execute on function workspace_overview(uuid, int) to authenticated;
