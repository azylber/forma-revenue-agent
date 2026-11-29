-- "Site" agent: the site assistant (answers from the business's own site, builds the order, hands it to WhatsApp).
insert into agent_catalog (id, name, tagline, description, icon, art, availability, health, app_url, capabilities, required_integrations, industries, version, sort)
values ('site', 'Site', 'Answer questions and sell on your website.',
  'A chat on your website that answers from what you publish (menu, delivery, payment), builds the order with the customer and hands it ready to your WhatsApp. The menu refreshes daily from your site.',
  'chat', 'site', 'early_access', 'operational', '#/workspace/site?org={workspace}',
  '["Answers from your site","Order building","Order sent to your WhatsApp","Daily menu refresh","Funnel numbers"]', '["whatsapp"]', '{food,retail}', '1.0.0', 2)
on conflict (id) do nothing;
update agent_catalog set sort = sort + 1 where id not in ('site','revenue') and sort >= 2;

alter table widget_clients add column if not exists whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,15}$');

-- Funnel + menu status for a workspace's site assistant. null when the workspace has none.
create or replace function workspace_site_assistant(p_ws uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c widget_clients; m widget_catalogs;
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  select * into c from widget_clients where workspace_id = p_ws limit 1;
  if c.client is null then return null; end if;
  select * into m from widget_catalogs where client = c.client;
  return jsonb_build_object('client', c.client, 'site', c.site, 'whatsapp', c.whatsapp,
    'menu', case when m.client is null then null else jsonb_build_object('fetched_at', m.fetched_at, 'checked_at', m.checked_at, 'status', m.status,
      'products', coalesce(jsonb_array_length(m.products), 0), 'problems', m.problems) end,
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'event', d.event, 'n', d.n, 'value', d.value) order by d.day)
      from widget_events_daily d
      where d.client = c.client and d.day > (now() at time zone 'America/Sao_Paulo')::date - greatest(1, least(p_days, 400))), '[]'::jsonb));
end $$;
