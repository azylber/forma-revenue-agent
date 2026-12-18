-- Rights for the agency: every workspace with the Rights agent active, with what needs attention in each.
-- Only Forma staff get rows; anyone else gets an empty list. Read-only: adds one function, changes no data.
create or replace function rights_agency_overview()
returns table (workspace_id uuid, name text, brand text, website text, assets integer, pending integer, open_cases integer, removed integer, last_scan timestamptz, failed_scans_7d integer, auto_scan boolean, frequency text)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, nullif(s.brand->>'name', ''), nullif(s.brand->>'website', ''),
    (select count(*) from rights_assets a where a.workspace_id = w.id and a.archived_at is null)::int,
    (select count(*) from rights_candidates c where c.workspace_id = w.id and c.status = 'new')::int,
    (select count(*) from rights_investigations i where i.workspace_id = w.id and i.status <> 'closed')::int,
    (select count(*) from rights_investigations i where i.workspace_id = w.id and i.enforcement_status = 'removed')::int,
    (select max(r.started_at) from rights_discovery_runs r where r.workspace_id = w.id),
    (select count(*) from rights_discovery_runs r where r.workspace_id = w.id and r.status = 'error' and r.started_at > now() - interval '7 days')::int,
    coalesce(s.weekly_scan, false), coalesce(s.scan_frequency, 'weekly')
  from workspaces w
  join organization_agents oa on oa.workspace_id = w.id and oa.agent_id = 'rights' and oa.status = 'active'
  left join rights_settings s on s.workspace_id = w.id
  where is_agency_staff()
  order by 6 desc, w.name;
$$;
revoke all on function rights_agency_overview() from public, anon;
grant execute on function rights_agency_overview() to authenticated;
