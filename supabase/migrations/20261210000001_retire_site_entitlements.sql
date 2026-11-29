-- Fix the site./sales. duplication at the data level. After 20261209 every site. entitlement had a sales. twin
-- (same terms), but the legacy site. row stayed 'active', so any path that didn't filter by catalog availability
-- (Forma Control, MRR, staff view of a workspace) showed two products. Now the legacy row is closed as 'migrated'
-- (kept for history, never deleted), new site. entitlements are impossible, and old links resolve to sales.
-- Widget, catalog sync, funnel history and installation live in widget_clients/widget_catalogs/widget_events_daily,
-- keyed by workspace and client, so they already belong to sales. and need no change; customers don't reinstall.

alter table organization_agents drop constraint if exists organization_agents_status_check;
alter table organization_agents add constraint organization_agents_status_check check (status in ('active','paused','suspended','migrated'));

-- Safety: make sure every site. row has its sales. twin before closing it (no-op where 20261209 already did it).
insert into organization_agents (workspace_id, agent_id, status, setup_fee, monthly_fee, currency, config, limits, activated_at, migrated_from)
select workspace_id, 'sales', status, setup_fee, monthly_fee, currency, config, limits, activated_at, 'site'
from organization_agents where agent_id = 'site' and status in ('active','paused','suspended')
on conflict (workspace_id, agent_id) do nothing;

-- Close the legacy rows. Fees are kept on the row for history; billing reads only active entitlements, so nothing
-- is counted twice.
update organization_agents set status = 'migrated', cancelled_at = coalesce(cancelled_at, now()), updated_at = now()
where agent_id = 'site' and status <> 'migrated';

insert into audit_logs (workspace_id, actor_type, action, target, data)
select workspace_id, 'system', 'agent.migrated', 'site', jsonb_build_object('note', 'legacy site. entitlement closed; sales. carries the same terms')
from organization_agents where agent_id = 'site' and status = 'migrated';

-- No new site. entitlements: the capability is sold and activated as sales.
create or replace function guard_retired_entitlements() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status <> 'migrated' and exists (select 1 from agent_catalog where id = new.agent_id and availability = 'retired') then
    raise exception '% is no longer a separate agent: activate its successor instead', new.agent_id;
  end if;
  return new;
end $$;
drop trigger if exists organization_agents_retired_guard on organization_agents;
create trigger organization_agents_retired_guard before insert or update on organization_agents for each row execute function guard_retired_entitlements();

-- Old links and bookmarks to site. open sales. (same entitlement check).
create or replace function open_agent(p_ws uuid, p_agent text) returns text
language plpgsql stable security definer set search_path = public as $$
declare url text; a text := case when p_agent = 'site' then 'sales' else p_agent end;
begin
  if not agent_enabled(p_ws, a) then raise exception 'agent not enabled for this workspace'; end if;
  select replace(coalesce(app_url, ''), '{workspace}', p_ws::text) into url from agent_catalog where id = a;
  return url;
end $$;

-- The sales. page requires an active sales. entitlement (the legacy site. row no longer grants anything).
create or replace function site_dashboard(p_ws uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c widget_clients; m widget_catalogs; f timestamptz := greatest(p_from, p_to - interval '400 days');
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  if not exists (select 1 from organization_agents where workspace_id = p_ws and agent_id = 'sales' and status = 'active') and not is_agency_staff() then raise exception 'agent not active'; end if;
  select * into c from widget_clients where workspace_id = p_ws limit 1;
  if c.client is null then return null; end if;
  select * into m from widget_catalogs where client = c.client;
  return jsonb_build_object(
    'client', c.client, 'site', c.site, 'whatsapp', c.whatsapp, 'last_seen', c.last_seen_at,
    'last_event', (select max(at) from impact_events where workspace_id = p_ws and agent_id = 'sales'),
    'metrics', impact_agent_metrics(p_ws, 'sales', f, p_to),
    'funnel', (select jsonb_build_object(
        'opened', count(distinct metadata->>'visit') filter (where event_type = 'agent_opened'),
        'interacted', count(distinct metadata->>'visit') filter (where event_type in ('conversation_started','product_added','order_built','whatsapp_order_click','question_whatsapp')),
        'products', count(distinct metadata->>'visit') filter (where event_type = 'product_added'),
        'built', count(distinct metadata->>'visit') filter (where event_type = 'order_built'),
        'whatsapp', count(distinct metadata->>'visit') filter (where event_type = 'whatsapp_order_click'))
      from impact_events where workspace_id = p_ws and agent_id = 'sales' and at >= f and at < p_to),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('at', at, 'value', value, 'items', metadata->'items') order by at desc)
      from (select at, value, metadata from impact_events where workspace_id = p_ws and agent_id = 'sales' and event_type = 'whatsapp_order_click' and at >= f and at < p_to order by at desc limit 20) o), '[]'::jsonb),
    'menu', case when m.client is null then null else jsonb_build_object('status', m.status, 'fetched_at', m.fetched_at, 'checked_at', m.checked_at,
      'products', coalesce(jsonb_array_length(m.products), 0), 'problems', m.problems, 'changes', m.changes) end);
end $$;
