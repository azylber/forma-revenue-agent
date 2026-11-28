-- Authentication redesign: invitation screen + stricter invite acceptance.
-- 1. my_pending_invites(): the invited person (signed in through the invitation link) sees which company invited
--    them, so the "Você foi convidado" screen can name it. Only their own, unexpired, unaccepted invites; only once
--    the e-mail address is confirmed.
-- 2. accept_my_invites(): now also requires a confirmed e-mail address, so creating an account with someone else's
--    address can never grant access to that company, even if e-mail confirmation were turned off in Auth settings.

create or replace function email_confirmed() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select exists (select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null)
$$;

create or replace function my_pending_invites() returns table (workspace_name text, role member_role, expires_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare em text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or em = '' or not email_confirmed() then return; end if;
  return query select w.name, i.role, i.expires_at from workspace_invites i join workspaces w on w.id = i.workspace_id
    where lower(i.email) = em and i.accepted_at is null and i.expires_at > now() order by i.created_at;
end $$;

create or replace function accept_my_invites() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; inv record; em text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null or em = '' or not email_confirmed() then return 0; end if;
  for inv in select * from workspace_invites where lower(email) = em and accepted_at is null and expires_at > now() loop
    insert into workspace_members (workspace_id, user_id, role) values (inv.workspace_id, auth.uid(), inv.role)
      on conflict (workspace_id, user_id) do nothing;
    update workspace_invites set accepted_at = now() where id = inv.id;
    insert into audit_logs (workspace_id, actor_id, actor_type, action, target) values (inv.workspace_id, auth.uid(), 'user', 'member.joined', em);
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function email_confirmed(), my_pending_invites(), accept_my_invites() from anon, public;
grant execute on function email_confirmed(), my_pending_invites(), accept_my_invites() to authenticated;
