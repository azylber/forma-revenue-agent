-- Modelos (fluxos) aplicados por empresa. O catálogo de modelos vive no código (src/domain/flow-templates.ts,
-- versionado); aqui fica só "qual modelo, em qual empresa, com quais dados". Cada linha pertence a UMA empresa:
-- aplicar um modelo nunca copia dados de outra empresa, só a configuração que a equipe da Forma preenche.
-- Escrita só pela equipe da Forma (agency_staff), por funções que conferem o papel e registram auditoria. Aditivo.

create table if not exists workspace_flows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  template_id text not null check (template_id ~ '^[a-z0-9-]{1,60}$'),
  template_version int not null default 1 check (template_version between 1 and 1000),
  params jsonb not null default '{}' check (jsonb_typeof(params) = 'object' and octet_length(params::text) <= 60000),
  -- active: em uso · paused: guardado, sem efeito · archived: removido da empresa (fica no histórico)
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid,
  updated_by uuid,
  unique (workspace_id, template_id)
);
create index if not exists workspace_flows_template on workspace_flows (template_id, status);
alter table workspace_flows enable row level security;
drop policy if exists workspace_flows_select on workspace_flows;
create policy workspace_flows_select on workspace_flows for select using (is_agency_staff() or is_member(workspace_id));
revoke insert, update, delete on workspace_flows from anon, authenticated;

-- Aplica (ou atualiza) um modelo numa empresa.
create or replace function admin_apply_flow(p_ws uuid, p_template text, p_version int, p_params jsonb, p_status text default 'active')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_old jsonb;
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  if not exists (select 1 from workspaces where id = p_ws) then raise exception 'workspace not found'; end if;
  if p_status not in ('active', 'paused') then raise exception 'invalid status'; end if;
  if p_params is null or jsonb_typeof(p_params) <> 'object' then raise exception 'invalid params'; end if;
  select params into v_old from workspace_flows where workspace_id = p_ws and template_id = p_template;
  insert into workspace_flows (workspace_id, template_id, template_version, params, status, created_by, updated_by)
  values (p_ws, p_template, coalesce(p_version, 1), p_params, p_status, auth.uid(), auth.uid())
  on conflict (workspace_id, template_id) do update
    set template_version = excluded.template_version, params = excluded.params, status = excluded.status,
        updated_at = now(), updated_by = auth.uid()
  returning id into v_id;
  perform log_audit(p_ws, case when v_old is null then 'flow.applied' else 'flow.updated' end, p_template,
    jsonb_build_object('version', p_version, 'status', p_status, 'keys', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(p_params) k)), 'agency');
  return v_id;
end $$;

create or replace function admin_set_flow_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_tpl text;
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  if p_status not in ('active', 'paused', 'archived') then raise exception 'invalid status'; end if;
  update workspace_flows set status = p_status, updated_at = now(), updated_by = auth.uid() where id = p_id
  returning workspace_id, template_id into v_ws, v_tpl;
  if v_ws is null then raise exception 'flow not found'; end if;
  perform log_audit(v_ws, 'flow.status', v_tpl, jsonb_build_object('status', p_status), 'agency');
end $$;

-- Todos os modelos aplicados, para o painel da Forma (só equipe da Forma).
create or replace function admin_flows()
returns table (id uuid, workspace_id uuid, template_id text, template_version int, params jsonb, status text, updated_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not is_agency_staff() then raise exception 'not allowed'; end if;
  return query select f.id, f.workspace_id, f.template_id, f.template_version, f.params, f.status, f.updated_at
    from workspace_flows f order by f.updated_at desc;
end $$;

revoke execute on function admin_apply_flow(uuid, text, int, jsonb, text), admin_set_flow_status(uuid, text), admin_flows() from anon, public;
grant execute on function admin_apply_flow(uuid, text, int, jsonb, text), admin_set_flow_status(uuid, text), admin_flows() to authenticated;
