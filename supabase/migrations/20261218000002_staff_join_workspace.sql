-- Forma super admins can enter a client's workspace to operate its agents: the call adds them as an admin member,
-- which is the same access they already have where they were invited. Visible to the client in its member list.
-- Only agency staff with the 'admin' role; anyone else gets an error. Adds one function, changes no existing row.
create or replace function staff_join_workspace(p_ws uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from agency_staff s where s.user_id = auth.uid() and s.role = 'admin') then raise exception 'not allowed'; end if;
  if not exists (select 1 from workspaces w where w.id = p_ws) then raise exception 'workspace not found'; end if;
  if not exists (select 1 from workspace_members m where m.workspace_id = p_ws and m.user_id = auth.uid()) then
    insert into workspace_members (workspace_id, user_id, role) values (p_ws, auth.uid(), 'admin');
  end if;
  return 'admin';
end $$;
revoke all on function staff_join_workspace(uuid) from public, anon;
grant execute on function staff_join_workspace(uuid) to authenticated;
