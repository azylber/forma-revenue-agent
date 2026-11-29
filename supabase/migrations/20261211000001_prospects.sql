-- Prospects from agentsbyforma.com (sign-up and contact forms).
-- Additive only. The public site has no direct table access: it calls submit_prospect(), which validates,
-- rate-limits and stores the minimum the team needs to reply. Only Forma staff can read or update prospects.

create table if not exists prospects (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('signup', 'contact')),
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (char_length(email) <= 200 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  whatsapp text check (whatsapp is null or char_length(whatsapp) <= 40),
  company text check (company is null or char_length(company) <= 160),
  segment text check (segment is null or char_length(segment) <= 60),
  website text check (website is null or char_length(website) <= 300),
  topic text check (topic is null or char_length(topic) <= 60),
  message text check (message is null or char_length(message) <= 2000),
  agents text[] not null default '{}' check (cardinality(agents) <= 10),
  lang text check (lang is null or lang in ('pt', 'en', 'es')),
  consent boolean not null check (consent),
  status text not null default 'new' check (status in ('new', 'contacted', 'qualified', 'won', 'lost', 'archived')),
  notes text check (notes is null or char_length(notes) <= 4000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists prospects_created_idx on prospects (created_at desc);
create index if not exists prospects_email_idx on prospects (lower(email), created_at desc);

alter table prospects enable row level security;
revoke all on prospects from anon, authenticated;
grant select, update (status, notes) on prospects to authenticated;

drop policy if exists prospects_staff_read on prospects;
create policy prospects_staff_read on prospects for select to authenticated using (is_agency_staff());
drop policy if exists prospects_staff_update on prospects;
create policy prospects_staff_update on prospects for update to authenticated using (is_agency_staff()) with check (is_agency_staff());

create or replace function prospects_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $$;
drop trigger if exists prospects_touch on prospects;
create trigger prospects_touch before update on prospects for each row execute function prospects_touch();

-- Public entry point. Returns only {ok:true}; never echoes stored data. Silently accepts and drops honeypot hits.
create or replace function submit_prospect(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_kind text := lower(trim(coalesce(p->>'kind', '')));
  v_email text := lower(trim(coalesce(p->>'email', '')));
  v_agents text[];
  clean text := '[[:cntrl:]]';
begin
  if coalesce(p->>'hp', '') <> '' then return jsonb_build_object('ok', true); end if; -- bot filled the hidden field
  if v_kind not in ('signup', 'contact') then raise exception 'invalid kind'; end if;
  if coalesce((p->>'consent')::boolean, false) is not true then raise exception 'consent required'; end if;
  -- rate limits: 3 per e-mail per hour, 60 site-wide per 10 minutes
  if (select count(*) from prospects where lower(email) = v_email and created_at > now() - interval '1 hour') >= 3
     or (select count(*) from prospects where created_at > now() - interval '10 minutes') >= 60 then
    raise exception 'rate limited';
  end if;
  select coalesce(array_agg(a), '{}') into v_agents
    from (select distinct x as a from jsonb_array_elements_text(coalesce(p->'agents', '[]'::jsonb)) x
          where x in ('revenue', 'sales', 'rights', 'contracts', 'support') limit 10) s;
  insert into prospects (kind, name, email, whatsapp, company, segment, website, topic, message, agents, lang, consent)
  values (
    v_kind,
    regexp_replace(trim(coalesce(p->>'name', '')), clean, '', 'g'),
    v_email,
    nullif(regexp_replace(trim(coalesce(p->>'whatsapp', '')), '[^0-9+() -]', '', 'g'), ''),
    nullif(regexp_replace(trim(coalesce(p->>'company', '')), clean, '', 'g'), ''),
    nullif(left(trim(coalesce(p->>'segment', '')), 60), ''),
    nullif(left(trim(coalesce(p->>'website', '')), 300), ''),
    nullif(left(trim(coalesce(p->>'topic', '')), 60), ''),
    nullif(left(trim(coalesce(p->>'message', '')), 2000), ''),
    v_agents,
    case when p->>'lang' in ('pt', 'en', 'es') then p->>'lang' end,
    true
  );
  return jsonb_build_object('ok', true);
end $$;
revoke all on function submit_prospect(jsonb) from public;
grant execute on function submit_prospect(jsonb) to anon, authenticated;

-- Forma Control (staff only; checked here, not only in the UI)
create or replace function list_prospects(p_status text default null) returns setof prospects
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  return query select * from prospects where p_status is null or status = p_status order by created_at desc limit 500;
end $$;
create or replace function update_prospect(p_id uuid, p_status text, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  update prospects set status = coalesce(p_status, status), notes = left(p_notes, 4000) where id = p_id;
  if not found then raise exception 'prospect not found'; end if;
end $$;
revoke all on function list_prospects(text), update_prospect(uuid, text, text) from public, anon;
revoke all on function prospects_touch() from public, anon, authenticated;
grant execute on function list_prospects(text), update_prospect(uuid, text, text) to authenticated;
