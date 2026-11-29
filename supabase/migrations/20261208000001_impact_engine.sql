-- Forma Impact Engine: one internal event model for what every agent observably did.
-- Events are written only by the server (service role) or by database triggers on the agents' own records,
-- deduplicated per (workspace, agent, dedup_key) and never readable directly by customers: they see aggregates
-- through workspace_impact / site_dashboard, which check membership first. Non-destructive: existing tables untouched.

create table if not exists impact_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text not null references agent_catalog(id),
  event_type text not null check (event_type ~ '^[a-z_]{3,40}$'),
  at timestamptz not null default now(),
  source text not null check (source in ('widget','database','webhook','server')),
  value numeric(14,2) check (value is null or value >= 0),
  metadata jsonb not null default '{}'::jsonb,
  dedup_key text not null check (length(dedup_key) between 3 and 200),
  measurement_version smallint not null default 1,
  recorded_at timestamptz not null default now(),
  unique (workspace_id, agent_id, dedup_key)
);
create index if not exists impact_events_ws_agent_at on impact_events (workspace_id, agent_id, at);
alter table impact_events enable row level security;
create policy impact_events_staff on impact_events for select using (is_agency_staff());
revoke insert, update, delete on impact_events from anon, authenticated;

-- The only accepted (agent, event) pairs. Anything else is rejected, so metrics can't be padded with unknown types.
create or replace function impact_event_allowed(p_agent text, p_type text) returns boolean language sql immutable as $$
  select (p_agent, p_type) in (
    ('revenue','message_sent'), ('revenue','message_delivered'), ('revenue','message_read'), ('revenue','reply_received'), ('revenue','campaign_started'),
    ('sales','agent_opened'), ('sales','conversation_started'), ('sales','product_added'), ('sales','order_built'), ('sales','whatsapp_order_click'), ('sales','question_whatsapp'),
    ('rights','search_completed'), ('rights','match_found'), ('rights','match_reviewed'), ('rights','match_validated'), ('rights','investigation_opened'), ('rights','notice_prepared'),
    ('contract-intelligence','document_analyzed'), ('contract-intelligence','comparison_completed'))
$$;

create or replace function impact_record(p_ws uuid, p_agent text, p_type text, p_at timestamptz, p_source text, p_dedup text,
  p_value numeric default null, p_meta jsonb default '{}'::jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not impact_event_allowed(p_agent, p_type) then raise exception 'unknown impact event %/%', p_agent, p_type; end if;
  insert into impact_events (workspace_id, agent_id, event_type, at, source, value, metadata, dedup_key)
    values (p_ws, p_agent, p_type, coalesce(p_at, now()), p_source, p_value, coalesce(p_meta, '{}'::jsonb), p_dedup)
    on conflict (workspace_id, agent_id, dedup_key) do nothing;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function impact_record(uuid, text, text, timestamptz, text, text, numeric, jsonb) from anon, authenticated, public;

-- ───────────── triggers: agents register events from their own records (never blocks the original write) ─────────────
create or replace function impact_from_deliveries() returns trigger language plpgsql security definer set search_path = public as $$
declare meta jsonb;
begin
  if new.simulated then return new; end if;
  meta := jsonb_build_object('customer', new.customer_id, 'campaign', new.campaign_id);
  if new.sent_at is not null and (tg_op = 'INSERT' or old.sent_at is null) then perform impact_record(new.workspace_id, 'revenue', 'message_sent', new.sent_at, 'database', 'delivery:' || new.id || ':sent', null, meta); end if;
  if new.delivered_at is not null and (tg_op = 'INSERT' or old.delivered_at is null) then perform impact_record(new.workspace_id, 'revenue', 'message_delivered', new.delivered_at, 'webhook', 'delivery:' || new.id || ':delivered', null, meta); end if;
  if new.read_at is not null and (tg_op = 'INSERT' or old.read_at is null) then perform impact_record(new.workspace_id, 'revenue', 'message_read', new.read_at, 'webhook', 'delivery:' || new.id || ':read', null, meta); end if;
  if new.responded_at is not null and (tg_op = 'INSERT' or old.responded_at is null) then perform impact_record(new.workspace_id, 'revenue', 'reply_received', new.responded_at, 'webhook', 'delivery:' || new.id || ':reply', null, meta); end if;
  return new;
exception when others then raise warning 'impact_from_deliveries: %', sqlerrm; return new;
end $$;
drop trigger if exists impact_deliveries on deliveries;
create trigger impact_deliveries after insert or update on deliveries for each row execute function impact_from_deliveries();

create or replace function impact_from_campaign_events() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.to_status = 'em_andamento' and not coalesce((select simulated from campaigns where id = new.campaign_id), true) then
    perform impact_record(new.workspace_id, 'revenue', 'campaign_started', new.at, 'database', 'campaign:' || new.campaign_id || ':started', null, jsonb_build_object('campaign', new.campaign_id));
  end if;
  return new;
exception when others then raise warning 'impact_from_campaign_events: %', sqlerrm; return new;
end $$;
drop trigger if exists impact_campaign_events on campaign_events;
create trigger impact_campaign_events after insert on campaign_events for each row execute function impact_from_campaign_events();

create or replace function impact_from_rights() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'rights_discovery_runs' then
    if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
      perform impact_record(new.workspace_id, 'rights', 'search_completed', coalesce(new.finished_at, now()), 'database', 'run:' || new.id, null, jsonb_build_object('provider', new.provider, 'results', new.results));
    end if;
  elsif tg_table_name = 'rights_candidates' then
    if tg_op = 'INSERT' then perform impact_record(new.workspace_id, 'rights', 'match_found', new.created_at, 'database', 'candidate:' || new.id || ':found', null, jsonb_build_object('source', new.source)); end if;
    if new.reviewed_at is not null and (tg_op = 'INSERT' or old.reviewed_at is null) then
      perform impact_record(new.workspace_id, 'rights', 'match_reviewed', new.reviewed_at, 'database', 'candidate:' || new.id || ':reviewed', null, '{}'::jsonb);
    end if;
    -- A finding a person validated as relevant (confirmed or taken into investigation), once per candidate.
    if new.status in ('confirmed','investigating') and (tg_op = 'INSERT' or old.status not in ('confirmed','investigating')) then
      perform impact_record(new.workspace_id, 'rights', 'match_validated', coalesce(new.reviewed_at, now()), 'database', 'candidate:' || new.id || ':validated', null, jsonb_build_object('status', new.status));
    end if;
  elsif tg_table_name = 'rights_investigations' then
    perform impact_record(new.workspace_id, 'rights', 'investigation_opened', new.created_at, 'database', 'investigation:' || new.id, null, '{}'::jsonb);
  elsif tg_table_name = 'rights_drafts' then
    perform impact_record(new.workspace_id, 'rights', 'notice_prepared', new.created_at, 'database', 'draft:' || new.id, null, jsonb_build_object('channel', new.channel));
  end if;
  return new;
exception when others then raise warning 'impact_from_rights: %', sqlerrm; return new;
end $$;
drop trigger if exists impact_rights_runs on rights_discovery_runs;
create trigger impact_rights_runs after insert or update on rights_discovery_runs for each row execute function impact_from_rights();
drop trigger if exists impact_rights_candidates on rights_candidates;
create trigger impact_rights_candidates after insert or update on rights_candidates for each row execute function impact_from_rights();
drop trigger if exists impact_rights_investigations on rights_investigations;
create trigger impact_rights_investigations after insert on rights_investigations for each row execute function impact_from_rights();
drop trigger if exists impact_rights_drafts on rights_drafts;
create trigger impact_rights_drafts after insert on rights_drafts for each row execute function impact_from_rights();

create or replace function ci_comparison_counts(r jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'changes', coalesce((r->'stats'->>'added')::int, 0) + coalesce((r->'stats'->>'removed')::int, 0) + coalesce((r->'stats'->>'modified')::int, 0),
    'flagged', (select count(*) from jsonb_array_elements(case when jsonb_typeof(r->'findings') = 'array' then r->'findings' else '[]'::jsonb end) f where f->>'severity' in ('high','medium')))
$$;

create or replace function impact_from_ci() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'ci_documents' then
    if new.extraction_status = 'done' and (tg_op = 'INSERT' or old.extraction_status is distinct from 'done') then
      perform impact_record(new.workspace_id, 'contract-intelligence', 'document_analyzed', now(), 'database', 'document:' || new.id, null, jsonb_build_object('pages', new.pages));
    end if;
  else
    perform impact_record(new.workspace_id, 'contract-intelligence', 'comparison_completed', new.created_at, 'database', 'comparison:' || new.id, null, ci_comparison_counts(new.result));
  end if;
  return new;
exception when others then raise warning 'impact_from_ci: %', sqlerrm; return new;
end $$;
drop trigger if exists impact_ci_documents on ci_documents;
create trigger impact_ci_documents after insert or update on ci_documents for each row execute function impact_from_ci();
drop trigger if exists impact_ci_comparisons on ci_comparisons;
create trigger impact_ci_comparisons after insert on ci_comparisons for each row execute function impact_from_ci();

-- ───────────── backfill from records that already exist (idempotent) ─────────────
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select d.workspace_id, 'revenue', x.t, x.at, x.src, jsonb_build_object('customer', d.customer_id, 'campaign', d.campaign_id), 'delivery:' || d.id || ':' || x.k
from deliveries d cross join lateral (values ('message_sent', d.sent_at, 'database', 'sent'), ('message_delivered', d.delivered_at, 'webhook', 'delivered'),
  ('message_read', d.read_at, 'webhook', 'read'), ('reply_received', d.responded_at, 'webhook', 'reply')) x(t, at, src, k)
where not d.simulated and x.at is not null
on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select e.workspace_id, 'revenue', 'campaign_started', min(e.at), 'database', jsonb_build_object('campaign', e.campaign_id), 'campaign:' || e.campaign_id || ':started'
from campaign_events e join campaigns c on c.id = e.campaign_id where e.to_status = 'em_andamento' and not c.simulated group by e.workspace_id, e.campaign_id
on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select workspace_id, 'rights', 'search_completed', coalesce(finished_at, started_at), 'database', jsonb_build_object('provider', provider, 'results', results), 'run:' || id
from rights_discovery_runs where status = 'done' on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select workspace_id, 'rights', 'match_found', created_at, 'database', jsonb_build_object('source', source), 'candidate:' || id || ':found' from rights_candidates on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, dedup_key)
select workspace_id, 'rights', 'match_reviewed', reviewed_at, 'database', 'candidate:' || id || ':reviewed' from rights_candidates where reviewed_at is not null on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select workspace_id, 'rights', 'match_validated', coalesce(reviewed_at, created_at), 'database', jsonb_build_object('status', status), 'candidate:' || id || ':validated' from rights_candidates where status in ('confirmed','investigating') on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, dedup_key)
select workspace_id, 'rights', 'investigation_opened', created_at, 'database', 'investigation:' || id from rights_investigations on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select workspace_id, 'rights', 'notice_prepared', created_at, 'database', jsonb_build_object('channel', channel), 'draft:' || id from rights_drafts on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select workspace_id, 'contract-intelligence', 'document_analyzed', created_at, 'database', jsonb_build_object('pages', pages), 'document:' || id from ci_documents where extraction_status = 'done' on conflict do nothing;
insert into impact_events (workspace_id, agent_id, event_type, at, source, metadata, dedup_key)
select workspace_id, 'contract-intelligence', 'comparison_completed', created_at, 'database', ci_comparison_counts(result), 'comparison:' || id from ci_comparisons on conflict do nothing;

-- ───────────── Site: events from the anonymous widget, validated server-side ─────────────
alter table widget_clients add column if not exists last_seen_at timestamptz;

-- Called by /api/widget/event (service role) only. `p_visit` is a random id generated per page visit in the visitor's
-- browser memory (no cookie, not stored on the device, not linked to a person). Cart value is computed here from the
-- menu Forma recorded (dishes identified by their page on the business site); a price sent by the browser is ignored.
create or replace function impact_site_event(p_client text, p_visit text, p_event text, p_items jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c widget_clients; m widget_catalogs; t text; v numeric; items jsonb := '[]'::jsonb; it jsonb; pr jsonb; q int; ok boolean; recent int;
begin
  select * into c from widget_clients where client = p_client;
  if c.client is null then return jsonb_build_object('ok', false, 'reason', 'client'); end if;
  if p_event = 'loaded' then
    update widget_clients set last_seen_at = now() where client = p_client and (last_seen_at is null or last_seen_at < now() - interval '10 minutes');
    return jsonb_build_object('ok', true);
  end if;
  if p_visit is null or p_visit !~ '^[0-9a-f]{16,40}$' then return jsonb_build_object('ok', false, 'reason', 'visit'); end if;
  t := case p_event when 'chat_open' then 'agent_opened' when 'first_message' then 'conversation_started' when 'item_added' then 'product_added'
    when 'order_built' then 'order_built' when 'order_whatsapp' then 'whatsapp_order_click' when 'question_whatsapp' then 'question_whatsapp' end;
  if t is null then return jsonb_build_object('ok', false, 'reason', 'event'); end if;
  -- Ceiling against scripted inflation: a small business site doesn't produce this many events in an hour.
  select count(*) into recent from impact_events where workspace_id = c.workspace_id and agent_id = 'sales' and recorded_at > now() - interval '1 hour';
  if recent > 3000 then return jsonb_build_object('ok', false, 'reason', 'rate'); end if;
  update widget_clients set last_seen_at = now() where client = p_client and (last_seen_at is null or last_seen_at < now() - interval '10 minutes');

  if t in ('order_built', 'whatsapp_order_click') and jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) between 1 and 50 then
    select * into m from widget_catalogs where client = p_client;
    v := 0;
    for it in select x from jsonb_array_elements(p_items) x loop
      q := case when it->>'qty' ~ '^[0-9]{1,2}$' then (it->>'qty')::int else 0 end;
      select x into pr from jsonb_array_elements(coalesce(m.products, '[]'::jsonb)) x
        where regexp_replace(x->>'url', '^https?://[^/]+/', '') = it->>'id' limit 1;
      if pr is null or q < 1 or not (pr->>'price' ~ '^[0-9]+(\.[0-9]+)?$') then v := null; exit; end if;
      items := items || jsonb_build_array(jsonb_build_object('id', pr->>'id', 'name', left(pr->>'name', 120), 'qty', q, 'price', (pr->>'price')::numeric));
      v := v + q * (pr->>'price')::numeric;
    end loop;
    if v is null then items := '[]'::jsonb; end if;
  end if;

  ok := impact_record(c.workspace_id, 'sales', t, now(), 'widget',
    'visit:' || p_visit || ':' || t || case when t = 'whatsapp_order_click' then ':' || md5(coalesce(p_items::text, '')) else '' end,
    case when t in ('order_built', 'whatsapp_order_click') then v end,
    jsonb_build_object('visit', p_visit) || case when jsonb_array_length(items) > 0 then jsonb_build_object('items', items) else '{}'::jsonb end);
  -- Keep the legacy daily counters in step (only for new, deduplicated events).
  if ok and p_event in ('chat_open','first_message','item_added','order_whatsapp','question_whatsapp') then
    perform widget_track(p_client, p_event, case when p_event = 'order_whatsapp' then coalesce(v, 0) else 0 end);
  end if;
  return jsonb_build_object('ok', true, 'new', ok);
end $$;
revoke execute on function impact_site_event(text, text, text, jsonb) from anon, authenticated, public;

-- ───────────── metrics ─────────────
-- One row per metric: class (activity | outcome | estimate), unit (count | money | percent), value (null when the
-- metric isn't available for this workspace), and why it's unavailable. Estimates are never produced here: none has
-- a documented method yet.
create or replace function impact_agent_metrics(p_ws uuid, p_agent text, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e jsonb; wa boolean; out jsonb := '[]'::jsonb; sent int; delivered int; replies int; opened int; interacted int; clicks int; has_orders boolean;
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  select coalesce(jsonb_object_agg(s.event_type, jsonb_build_object('n', s.cnt, 'visits', s.visits, 'value', s.val, 'unvalued', s.unvalued, 'distinct_customers', s.cust,
      'changes', s.changes, 'flagged', s.flagged)), '{}'::jsonb) into e
  from (select event_type, count(*) cnt, count(distinct metadata->>'visit') visits, coalesce(sum(value), 0) val, count(*) filter (where value is null) unvalued,
          count(distinct metadata->>'customer') cust, coalesce(sum((metadata->>'changes')::int), 0) changes, coalesce(sum((metadata->>'flagged')::int), 0) flagged
        from impact_events where workspace_id = p_ws and agent_id = p_agent and at >= p_from and at < p_to group by event_type) s;

  if p_agent = 'revenue' then
    wa := exists (select 1 from integrations where workspace_id = p_ws and provider = 'whatsapp' and status = 'conectado');
    sent := coalesce((e->'message_sent'->>'n')::int, 0); delivered := coalesce((e->'message_delivered'->>'n')::int, 0); replies := coalesce((e->'reply_received'->>'n')::int, 0);
    out := jsonb_build_array(
      jsonb_build_object('id', 'customers_replied', 'class', 'outcome', 'unit', 'count', 'value', case when wa then coalesce((e->'reply_received'->>'distinct_customers')::int, 0) end),
      jsonb_build_object('id', 'customers_reached', 'class', 'activity', 'unit', 'count', 'value', case when wa then coalesce((e->'message_sent'->>'distinct_customers')::int, 0) end),
      jsonb_build_object('id', 'messages_sent', 'class', 'activity', 'unit', 'count', 'value', case when wa then sent end),
      jsonb_build_object('id', 'campaigns_started', 'class', 'activity', 'unit', 'count', 'value', case when wa then coalesce((e->'campaign_started'->>'n')::int, 0) end),
      jsonb_build_object('id', 'messages_delivered', 'class', 'outcome', 'unit', 'count', 'value', case when wa then delivered end),
      jsonb_build_object('id', 'messages_read', 'class', 'outcome', 'unit', 'count', 'value', case when wa then coalesce((e->'message_read'->>'n')::int, 0) end),
      jsonb_build_object('id', 'replies', 'class', 'outcome', 'unit', 'count', 'value', case when wa then replies end),
      jsonb_build_object('id', 'reply_rate', 'class', 'outcome', 'unit', 'percent', 'value', case when wa and delivered > 0 then round(100.0 * replies / delivered, 1) end),
      jsonb_build_object('id', 'tracked_clicks', 'class', 'outcome', 'unit', 'count', 'value', null, 'reason', 'not_instrumented'),
      jsonb_build_object('id', 'click_rate', 'class', 'outcome', 'unit', 'percent', 'value', null, 'reason', 'not_instrumented'));
    if not wa then
      select jsonb_agg(case when x ? 'reason' then x else x || jsonb_build_object('reason', 'whatsapp_not_connected') end) into out from jsonb_array_elements(out) x;
    end if;
    -- Purchases only when the business has actually shared order data with Forma (never required).
    has_orders := exists (select 1 from orders where workspace_id = p_ws and not simulated);
    if has_orders then
      out := out || jsonb_build_array(
        jsonb_build_object('id', 'orders_after_campaign', 'class', 'outcome', 'unit', 'count', 'value',
          (select count(*) from orders where workspace_id = p_ws and not simulated and attributed_campaign_id is not null and ordered_at >= p_from and ordered_at < p_to)),
        jsonb_build_object('id', 'orders_after_campaign_value', 'class', 'outcome', 'unit', 'money', 'value',
          (select coalesce(sum(total), 0) from orders where workspace_id = p_ws and not simulated and attributed_campaign_id is not null and ordered_at >= p_from and ordered_at < p_to)));
    end if;
  elsif p_agent = 'sales' then
    select count(distinct metadata->>'visit') filter (where event_type = 'agent_opened'),
           count(distinct metadata->>'visit') filter (where event_type in ('conversation_started','product_added','order_built','whatsapp_order_click','question_whatsapp')),
           count(distinct metadata->>'visit') filter (where event_type = 'whatsapp_order_click')
      into opened, interacted, clicks
      from impact_events where workspace_id = p_ws and agent_id = 'sales' and at >= p_from and at < p_to;
    out := jsonb_build_array(
      jsonb_build_object('id', 'orders_prepared', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'whatsapp_order_click'->>'n')::int, 0)),
      jsonb_build_object('id', 'sessions_opened', 'class', 'activity', 'unit', 'count', 'value', opened),
      jsonb_build_object('id', 'conversations_started', 'class', 'activity', 'unit', 'count', 'value', interacted),
      jsonb_build_object('id', 'sessions_with_products', 'class', 'activity', 'unit', 'count', 'value', coalesce((e->'product_added'->>'visits')::int, 0)),
      jsonb_build_object('id', 'orders_built', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'order_built'->>'visits')::int, 0)),
      jsonb_build_object('id', 'cart_value', 'class', 'outcome', 'unit', 'money', 'value', coalesce((e->'whatsapp_order_click'->>'value')::numeric, 0),
        'unvalued', coalesce((e->'whatsapp_order_click'->>'unvalued')::int, 0)),
      jsonb_build_object('id', 'conversation_to_whatsapp', 'class', 'outcome', 'unit', 'percent', 'value', case when interacted > 0 then round(100.0 * clicks / interacted, 1) end));
  elsif p_agent = 'rights' then
    out := jsonb_build_array(
      jsonb_build_object('id', 'findings_validated', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'match_validated'->>'n')::int, 0)),
      jsonb_build_object('id', 'assets_monitored', 'class', 'activity', 'unit', 'count', 'value', (select count(*) from rights_assets where workspace_id = p_ws), 'state', true),
      jsonb_build_object('id', 'searches', 'class', 'activity', 'unit', 'count', 'value', coalesce((e->'search_completed'->>'n')::int, 0)),
      jsonb_build_object('id', 'matches_found', 'class', 'activity', 'unit', 'count', 'value', coalesce((e->'match_found'->>'n')::int, 0)),
      jsonb_build_object('id', 'matches_reviewed', 'class', 'activity', 'unit', 'count', 'value', coalesce((e->'match_reviewed'->>'n')::int, 0)),
      jsonb_build_object('id', 'investigations', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'investigation_opened'->>'n')::int, 0)),
      jsonb_build_object('id', 'notices_prepared', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'notice_prepared'->>'n')::int, 0)));
  elsif p_agent = 'contract-intelligence' then
    out := jsonb_build_array(
      jsonb_build_object('id', 'relevant_changes', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'comparison_completed'->>'flagged')::int, 0)),
      jsonb_build_object('id', 'documents_analyzed', 'class', 'activity', 'unit', 'count', 'value', coalesce((e->'document_analyzed'->>'n')::int, 0)),
      jsonb_build_object('id', 'comparisons', 'class', 'activity', 'unit', 'count', 'value', coalesce((e->'comparison_completed'->>'n')::int, 0)),
      jsonb_build_object('id', 'changes_identified', 'class', 'outcome', 'unit', 'count', 'value', coalesce((e->'comparison_completed'->>'changes')::int, 0)),
      jsonb_build_object('id', 'obligations_identified', 'class', 'outcome', 'unit', 'count', 'value', null, 'reason', 'not_instrumented'),
      jsonb_build_object('id', 'deadlines_extracted', 'class', 'outcome', 'unit', 'count', 'value', null, 'reason', 'not_instrumented'));
  else
    -- support, sales, knowledge, operations: no operational engine yet, so nothing is measured.
    out := jsonb_build_array(jsonb_build_object('id', 'not_operational', 'class', 'activity', 'unit', 'count', 'value', null, 'reason', 'not_instrumented'));
  end if;
  return out;
end $$;
revoke execute on function impact_agent_metrics(uuid, text, timestamptz, timestamptz) from anon, public;
grant execute on function impact_agent_metrics(uuid, text, timestamptz, timestamptz) to authenticated;

-- Impact of every active agent in [p_from, p_to), the previous window of the same length, whether the agent has ever
-- recorded anything (to tell "no activity yet" from a measured zero), pending actions and recent activity.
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
    agents := jsonb_set(agents, '{rights,state}', jsonb_build_object('awaiting', k));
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
revoke execute on function workspace_impact(uuid, timestamptz, timestamptz) from anon, public;
grant execute on function workspace_impact(uuid, timestamptz, timestamptz) to authenticated;

-- sales. page (website assistant capability): funnel by distinct visits (same denominator for every step), recent prepared orders (anonymous:
-- dishes, quantities, value), menu sync, installation signal and configuration.
create or replace function site_dashboard(p_ws uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c widget_clients; m widget_catalogs; f timestamptz := greatest(p_from, p_to - interval '400 days');
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  if not exists (select 1 from organization_agents where workspace_id = p_ws and agent_id in ('sales','site') and status = 'active') and not is_agency_staff() then raise exception 'agent not active'; end if;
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
revoke execute on function site_dashboard(uuid, timestamptz, timestamptz) from anon, public;
grant execute on function site_dashboard(uuid, timestamptz, timestamptz) to authenticated;
