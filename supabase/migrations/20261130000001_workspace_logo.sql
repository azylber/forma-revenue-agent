-- Customer logo shown discreetly at the top of their workspace and agent apps ("powered by forma").
-- Stored inline as a small data URL (≤ ~220 KB): no extra storage bucket, readable only by members/staff.
alter table workspaces add column if not exists logo text
  check (logo is null or (length(logo) <= 300000 and logo ~ '^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$'));

create or replace function workspace_logo(p_ws uuid) returns text
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_member(p_ws) or is_agency_staff()) then raise exception 'not allowed'; end if;
  return (select logo from workspaces where id = p_ws);
end $$;

create or replace function set_workspace_logo(p_ws uuid, p_logo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_agency_staff() or has_role(p_ws, array['owner','admin']::member_role[])) then raise exception 'not allowed'; end if;
  update workspaces set logo = nullif(p_logo, '') where id = p_ws;
  perform log_audit(p_ws, case when nullif(p_logo, '') is null then 'workspace.logo_removed' else 'workspace.logo_updated' end, null, '{}'::jsonb,
    case when is_agency_staff() then 'agency' else 'user' end);
end $$;

revoke execute on function workspace_logo(uuid), set_workspace_logo(uuid, text) from anon, public;
grant execute on function workspace_logo(uuid), set_workspace_logo(uuid, text) to authenticated;
