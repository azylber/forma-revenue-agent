-- Workspace Home: pending decisions across agents. Adds the notices waiting for approval (Rights) to the attention
-- list and the current counters the Rights home shows (investigating, confirmed, removals verified).
-- Same function, same permissions; read-only.
create or replace function workspace_impact(p_ws uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  f timestamptz := greatest(p_from, p_to - interval '400 days'); len interval; agents jsonb := '{}'::jsonb; a record; cur jsonb; prev jsonb;
  attention jsonb := '[]'::jsonb; recent jsonb := '[]'::jsonb; k int; c widget_clients; m widget_catalogs;
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  if p_to <= f then raise exception 'bad period'; end if;
  len := p_to - f;
  -- Retired catalog entries (site., now part of sales.) keep their row for compatibility but aren't shown twice.
  for a in select oa.agent_id from organization_agents oa join agent_catalog ac on ac.id = oa.agent_id
           where oa.workspace_id = p_ws and oa.status = 'active' and ac.availability <> 'retired' loop
    cur := impact_agent_metrics(p_ws, a.agent_id, f, p_to);
    prev := impact_agent_metrics(p_ws, a.agent_id, f - len, f);
    agents := agents || jsonb_build_object(a.agent_id, jsonb_build_object(
      'metrics', (select jsonb_agg(x || jsonb_build_object('prev', (select y->'value' from jsonb_array_elements(prev) y where y->>'id' = x->>'id'))) from jsonb_array_elements(cur) x),
      'ever', exists (select 1 from impact_events where workspace_id = p_ws and agent_id = a.agent_id),
      'last', (select max(at) from impact_events where workspace_id = p_ws and agent_id = a.agent_id)));
  end loop;

  -- pending actions (real only)
  if agents ? 'revenue' then
    select count(*) into k from campaigns where workspace_id = p_ws and status = 'aguardando_aprovacao' and not simulated;
    if k > 0 then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'revenue', 'id', 'campaigns_awaiting', 'value', k, 'href', '#/conta/' || p_ws)); end if;
    agents := jsonb_set(agents, '{revenue,state}', jsonb_build_object('customers', (select count(*) from customers where workspace_id = p_ws), 'awaiting', k,
      'whatsapp', exists (select 1 from integrations where workspace_id = p_ws and provider = 'whatsapp' and status = 'conectado')));
    recent := recent || coalesce((select jsonb_agg(jsonb_build_object('at', e.at, 'agent', 'revenue', 'kind', 'campaign_' || e.to_status, 'text', cp.name))
      from (select * from campaign_events where workspace_id = p_ws order by at desc limit 5) e join campaigns cp on cp.id = e.campaign_id where not cp.simulated), '[]'::jsonb);
  end if;
  if agents ? 'sales' then
    select * into c from widget_clients where workspace_id = p_ws limit 1;
    if c.client is not null then
      select * into m from widget_catalogs where client = c.client;
      if m.status = 'held' then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'sales', 'id', 'menu_held', 'value', 1, 'href', '#/workspace/sales?org=' || p_ws)); end if;
      agents := jsonb_set(agents, '{sales,state}', jsonb_build_object('menu_status', m.status, 'menu_items', coalesce(jsonb_array_length(m.products), 0), 'menu_at', m.fetched_at, 'last_seen', c.last_seen_at));
      if m.fetched_at is not null then recent := recent || jsonb_build_array(jsonb_build_object('at', m.fetched_at, 'agent', 'sales', 'kind', 'menu_refreshed', 'text', coalesce(jsonb_array_length(m.products), 0)::text)); end if;
    end if;
  end if;
  if agents ? 'rights' then
    select count(*) into k from rights_candidates where workspace_id = p_ws and status = 'new';
    if k > 0 then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'rights', 'id', 'findings_awaiting', 'value', k, 'href', '#/rights/' || p_ws || '/revisao')); end if;
    agents := jsonb_set(agents, '{rights,state}', jsonb_build_object('awaiting', k,
      'investigating', (select count(*) from rights_investigations where workspace_id = p_ws and status <> 'closed'),
      'confirmed', (select count(*) from rights_candidates where workspace_id = p_ws and status = 'confirmed'),
      'removed', (select count(*) from rights_candidates where workspace_id = p_ws and removed_verified_at is not null)));
    -- notices written by the agent and not yet approved, edited or discarded by a person
    select count(*) into k from rights_drafts where workspace_id = p_ws and status = 'draft';
    if k > 0 then attention := attention || jsonb_build_array(jsonb_build_object('agent', 'rights', 'id', 'notices_awaiting', 'value', k, 'href', '#/rights/' || p_ws || '/notificacoes')); end if;
  end if;
  attention := attention || coalesce((select jsonb_agg(jsonb_build_object('agent', null, 'id', 'integration_error', 'value', 1, 'provider', i.provider, 'href', '#/workspace/integrations?org=' || p_ws))
    from integrations i where i.workspace_id = p_ws and i.status = 'erro'), '[]'::jsonb);

  recent := recent || coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'agent', x.agent_id, 'kind', x.event_type, 'text', coalesce(x.value::text, '')))
    from (select at, agent_id, event_type, value from impact_events where workspace_id = p_ws and agent_id in ('rights','contract-intelligence')
            and event_type in ('investigation_opened','notice_prepared','comparison_completed','search_completed') order by at desc limit 6) x), '[]'::jsonb);
  recent := recent || coalesce((select jsonb_agg(jsonb_build_object('at', x.at, 'agent', 'sales', 'kind', 'whatsapp_order_click', 'text', coalesce(x.value::text, '')))
    from (select at, value from impact_events where workspace_id = p_ws and agent_id = 'sales' and event_type = 'whatsapp_order_click' order by at desc limit 4) x), '[]'::jsonb);

  return jsonb_build_object('from', f, 'to', p_to, 'agents', agents, 'attention', attention,
    'recent', coalesce((select jsonb_agg(t.value order by t.value->>'at' desc) from (select value from jsonb_array_elements(recent) order by value->>'at' desc limit 10) t), '[]'::jsonb));
end $$;
