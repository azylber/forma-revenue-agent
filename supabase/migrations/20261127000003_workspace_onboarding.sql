-- Real workspaces: onboarding, members and customer import.
-- Everything runs with the signed-in user's own permissions (RLS), except the two functions that must
-- touch tables users cannot write directly (workspace creation, member lookup by e-mail), which check
-- roles explicitly and write an audit entry.

-- Only Forma staff create client workspaces (after the client's data-processing agreement is signed).
-- The creator becomes owner and can later add the client's people and step down.
create or replace function create_workspace(p_name text, p_industry text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if auth.uid() is null or not is_agency_staff() then raise exception 'only Forma staff can create workspaces'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'workspace name is required'; end if;
  insert into workspaces (name, industry) values (left(trim(p_name), 120), p_industry) returning id into ws;
  insert into workspace_members (workspace_id, user_id, role) values (ws, auth.uid(), 'owner');
  insert into sending_rules (workspace_id) values (ws) on conflict do nothing;
  perform log_audit(ws, 'workspace.create', left(trim(p_name), 120), '{}'::jsonb, 'agency');
  return ws;
end $$;

-- Owners/admins add people who have already signed in once. Only an owner can make another owner.
create or replace function add_member(p_ws uuid, p_email text, p_role member_role) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if not has_role(p_ws, array['owner','admin']::member_role[]) then raise exception 'not allowed'; end if;
  if p_role = 'owner' and not has_role(p_ws, array['owner']::member_role[]) then raise exception 'only an owner can add an owner'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'this person must sign in once before being added'; end if;
  insert into workspace_members (workspace_id, user_id, role) values (p_ws, uid, p_role)
    on conflict (workspace_id, user_id) do update set role = excluded.role;
  perform log_audit(p_ws, 'member.add', lower(trim(p_email)), jsonb_build_object('role', p_role));
end $$;

-- The workspaces the signed-in user belongs to, with their role.
create or replace function my_workspaces() returns table (id uuid, name text, role member_role, is_demo boolean, real_sending boolean)
language sql stable security invoker set search_path = public as $$
  select w.id, w.name, m.role, w.is_demo, coalesce((w.features->>'real_sending')::boolean, false)
  from workspaces w join workspace_members m on m.workspace_id = w.id and m.user_id = auth.uid()
  order by w.created_at;
$$;

-- Customer import, at most 1000 rows per call. Runs as the caller (RLS: owner/admin/operator only).
-- Consent rules: a spreadsheet never reverses an opt-out and "unknown" never overwrites a known status.
-- Rows with an invalid phone are skipped and counted.
create or replace function import_customers(p_ws uuid, p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public as $$
declare total int; valid int; ins int; upd int;
begin
  if not has_role(p_ws, array['owner','admin','operator']::member_role[]) then raise exception 'not allowed'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 1000 then
    raise exception 'send between 1 and 1000 rows per call';
  end if;
  total := jsonb_array_length(p_rows);
  with src as (
    select distinct on (x.phone) left(trim(x.name), 200) as name, x.phone, coalesce(x.consent, 'unknown') as consent,
           left(coalesce(nullif(trim(x.consent_source), ''), 'importacao'), 60) as consent_source, coalesce(x.tags, '{}') as tags, x.stats
    from jsonb_to_recordset(p_rows) as x(name text, phone text, consent consent_status, consent_source text, tags text[], stats jsonb)
    where x.phone ~ '^\+[1-9][0-9]{7,14}$' and length(trim(coalesce(x.name, ''))) > 0
    order by x.phone
  ), up as (
    insert into customers as c (workspace_id, name, phone_e164, consent, consent_source, consent_at, tags, imported_stats)
    select p_ws, i.name, i.phone, i.consent, i.consent_source, case when i.consent = 'opt_in' then now() end, i.tags, i.stats from src i
    on conflict (workspace_id, phone_e164) do update set
      name = excluded.name,
      tags = array(select distinct t from unnest(c.tags || excluded.tags) t),
      imported_stats = coalesce(excluded.imported_stats, c.imported_stats),
      consent = case when c.consent = 'opt_out' or excluded.consent = 'unknown' then c.consent else excluded.consent end,
      consent_source = case when c.consent = 'opt_out' or excluded.consent = 'unknown' then c.consent_source else excluded.consent_source end,
      consent_at = case when c.consent = 'opt_out' or excluded.consent = 'unknown' or excluded.consent = c.consent then c.consent_at else now() end
    returning (xmax = 0) as inserted
  )
  select (select count(*) from src), count(*) filter (where inserted), count(*) filter (where not inserted) into valid, ins, upd from up;

  perform log_audit(p_ws, 'customers.import', null, jsonb_build_object('rows', total, 'inserted', ins, 'updated', upd, 'skipped', total - valid));
  return jsonb_build_object('inserted', ins, 'updated', upd, 'skipped', total - valid);
end $$;

revoke execute on function create_workspace(text, text), add_member(uuid, text, member_role), my_workspaces(), import_customers(uuid, jsonb) from anon, public;
grant execute on function create_workspace(text, text), add_member(uuid, text, member_role), my_workspaces(), import_customers(uuid, jsonb) to authenticated;
