-- Hardening after Supabase security advisors:
-- - No function is callable by anonymous (not signed-in) requests.
-- - Trigger functions are never callable directly through the API (triggers still fire).
-- - Helper/RPC functions stay available to signed-in users; each one checks membership/roles itself.
alter function forbid_mutation() set search_path = public;

revoke execute on all functions in schema public from anon, public;
alter default privileges in schema public revoke execute on functions from anon, public;

revoke execute on function guard_automation(), guard_campaign(), guard_consent(), guard_weekly_automation(), track_consent(), forbid_mutation() from authenticated;

grant execute on function is_member(uuid), has_role(uuid, member_role[]), is_agency_staff(), agency_has_grant(uuid),
  log_audit(uuid, text, text, jsonb, text), agency_read_customers(uuid), agency_pause_agent(uuid, boolean, text),
  agency_set_limits(uuid, jsonb, jsonb), lgpd_export_customer(uuid), lgpd_delete_customer(uuid) to authenticated;
