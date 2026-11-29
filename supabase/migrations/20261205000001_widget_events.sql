-- Site assistant funnel: anonymous daily counters per step (no ids, cookies, IPs or typed text).
create table if not exists widget_events_daily (
  client text not null check (client ~ '^[a-z0-9-]{2,40}$'),
  day date not null,
  event text not null check (event in ('chat_open','first_message','item_added','planner_used','cart_viewed','order_whatsapp','question_whatsapp')),
  n int not null default 0 check (n >= 0),
  value numeric(14,2) not null default 0,     -- sum of cart subtotals for order_whatsapp (orders opened, not confirmed sales)
  primary key (client, day, event)
);
alter table widget_events_daily enable row level security;
revoke all on widget_events_daily from anon, authenticated;

-- Called by the server (service role) only.
create or replace function widget_track(p_client text, p_event text, p_value numeric default 0) returns void
language sql security definer set search_path = public as $$
  insert into widget_events_daily (client, day, event, n, value)
  values (p_client, (now() at time zone 'America/Sao_Paulo')::date, p_event, 1, greatest(0, least(coalesce(p_value, 0), 100000)))
  on conflict (client, day, event) do update set n = widget_events_daily.n + 1, value = widget_events_daily.value + excluded.value
$$;
revoke execute on function widget_track(text, text, numeric) from anon, authenticated, public;

-- Forma staff only.
create or replace function widget_stats(p_client text, p_days int default 30) returns table (day date, event text, n int, value numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  return query select d.day, d.event, d.n, d.value from widget_events_daily d
    where d.client = p_client and d.day > (now() at time zone 'America/Sao_Paulo')::date - greatest(1, least(p_days, 400))
    order by d.day;
end $$;
revoke execute on function widget_stats(text, int) from anon, public;
grant execute on function widget_stats(text, int) to authenticated;

-- Which customer workspace owns each site assistant (set by Forma staff). Members of that workspace see its funnel.
create table if not exists widget_clients (
  client text primary key check (client ~ '^[a-z0-9-]{2,40}$'),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  site text
);
alter table widget_clients enable row level security;
revoke all on widget_clients from anon, authenticated;

-- Funnel for a workspace's site assistant. null when the workspace has none.
create or replace function workspace_site_assistant(p_ws uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c widget_clients;
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  select * into c from widget_clients where workspace_id = p_ws limit 1;
  if c.client is null then return null; end if;
  return jsonb_build_object('client', c.client, 'site', c.site, 'rows', coalesce((
    select jsonb_agg(jsonb_build_object('day', d.day, 'event', d.event, 'n', d.n, 'value', d.value) order by d.day)
    from widget_events_daily d
    where d.client = c.client and d.day > (now() at time zone 'America/Sao_Paulo')::date - greatest(1, least(p_days, 400))), '[]'::jsonb));
end $$;
revoke execute on function workspace_site_assistant(uuid, int) from anon, public;
grant execute on function workspace_site_assistant(uuid, int) to authenticated;
