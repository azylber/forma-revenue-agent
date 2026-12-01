-- Copiloto do dono (Revenue Agent): o dono recebe no WhatsApp PESSOAL os resumos que escolher e aprova
-- campanhas por lá. O número do dono equivale a uma aprovação de owner, por isso só o owner define o número
-- e liga o copiloto; admins só ajustam o que ele recebe. Tudo que o servidor faz em nome do dono passa por
-- funções service_role que conferem o número cadastrado de novo.

create table if not exists copilot_settings (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  enabled boolean not null default false,
  owner_name text check (char_length(owner_name) <= 60),
  owner_phone text check (owner_phone ~ '^\+[1-9][0-9]{9,14}$'),
  digest text not null default 'diario' check (digest in ('cada_pedido', 'diario', 'semanal', 'alertas', 'nenhum')),
  approvals boolean not null default true,
  -- modelo de "utilidade" aprovado pela Meta para falar com o dono fora da janela de 24h (opcional)
  notice_template text check (notice_template ~ '^[a-z0-9_]{1,512}$'),
  notice_language text not null default 'pt_BR' check (notice_language ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  last_inbound_at timestamptz,
  last_daily_on date,
  last_weekly_on date,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table copilot_settings enable row level security;
drop policy if exists copilot_settings_select on copilot_settings;
create policy copilot_settings_select on copilot_settings for select
  using (agent_enabled(workspace_id, 'revenue') and has_role(workspace_id, array['owner', 'admin']::member_role[]));
-- sem políticas de escrita: só pela função abaixo (e pelo servidor)

-- Campanhas avisadas ao dono e o que ele decidiu (uma linha por campanha).
create table if not exists copilot_approvals (
  campaign_id uuid primary key references campaigns(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  notified_at timestamptz,
  decision text check (decision in ('aprovar', 'pular')),
  decided_at timestamptz,
  result text
);
alter table copilot_approvals enable row level security;
drop policy if exists copilot_approvals_select on copilot_approvals;
create policy copilot_approvals_select on copilot_approvals for select
  using (agent_enabled(workspace_id, 'revenue') and is_member(workspace_id));

-- Conversa do copiloto com o dono (texto apagado pela retenção; serve para histórico e depuração).
create table if not exists copilot_messages (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  kind text not null,
  body text,
  wamid text unique,
  at timestamptz not null default now()
);
create index if not exists copilot_messages_ws on copilot_messages (workspace_id, at desc);
alter table copilot_messages enable row level security;
drop policy if exists copilot_messages_select on copilot_messages;
create policy copilot_messages_select on copilot_messages for select
  using (agent_enabled(workspace_id, 'revenue') and has_role(workspace_id, array['owner', 'admin']::member_role[]));

-- Configuração pelo Workspace. Número e liga/desliga: só o owner. O que receber: owner ou admin.
create or replace function set_copilot_settings(p_ws uuid, p jsonb) returns copilot_settings
language plpgsql security definer set search_path = public as $$
declare
  cur copilot_settings;
  is_owner boolean := has_role(p_ws, array['owner']::member_role[]);
  phone text := nullif(regexp_replace(coalesce(p->>'owner_phone', ''), '[^0-9+]', '', 'g'), '');
begin
  if not agent_enabled(p_ws, 'revenue') then raise exception 'agent not enabled for this workspace'; end if;
  if not has_role(p_ws, array['owner', 'admin']::member_role[]) then raise exception 'only owners or admins can change the copilot'; end if;
  select * into cur from copilot_settings where workspace_id = p_ws;
  if cur.workspace_id is null then
    insert into copilot_settings (workspace_id) values (p_ws) returning * into cur;
  end if;
  if (p ? 'owner_phone' and phone is distinct from cur.owner_phone) or (p ? 'enabled' and (p->>'enabled')::boolean is distinct from cur.enabled) then
    if not is_owner then raise exception 'only the owner can set the phone or turn the copilot on'; end if;
  end if;
  if phone is not null and phone !~ '^\+' then phone := '+' || phone; end if;
  update copilot_settings set
    enabled = case when p ? 'enabled' then (p->>'enabled')::boolean else enabled end,
    owner_phone = case when p ? 'owner_phone' then phone else owner_phone end,
    owner_name = case when p ? 'owner_name' then nullif(btrim(p->>'owner_name'), '') else owner_name end,
    digest = coalesce(p->>'digest', digest),
    approvals = coalesce((p->>'approvals')::boolean, approvals),
    notice_template = case when p ? 'notice_template' then nullif(btrim(p->>'notice_template'), '') else notice_template end,
    updated_at = now(), updated_by = auth.uid()
  where workspace_id = p_ws returning * into cur;
  if cur.enabled and cur.owner_phone is null then raise exception 'set the owner phone before turning the copilot on'; end if;
  perform log_audit(p_ws, 'copilot_settings', p_ws::text,
    jsonb_build_object('enabled', cur.enabled, 'digest', cur.digest, 'approvals', cur.approvals, 'phone_changed', p ? 'owner_phone'));
  return cur;
end $$;
revoke all on function set_copilot_settings(uuid, jsonb) from public, anon;
grant execute on function set_copilot_settings(uuid, jsonb) to authenticated;

-- Decisão do dono vinda do WhatsApp (servidor). Confere de novo: copiloto ligado, aprovações pelo WhatsApp,
-- número igual ao cadastrado, campanha deste workspace e aguardando aprovação. A trava de envio real
-- (features.real_sending) continua valendo: se estiver desligada, a aprovação é recusada e explicada.
create or replace function copilot_decide(p_ws uuid, p_campaign uuid, p_phone text, p_decision text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s copilot_settings;
  c campaigns;
  tpl template_status;
  target campaign_status;
begin
  if auth.role() <> 'service_role' and current_user not in ('postgres', 'service_role') then raise exception 'server only'; end if;
  if p_decision not in ('aprovar', 'pular') then raise exception 'invalid decision'; end if;
  select * into s from copilot_settings where workspace_id = p_ws;
  if s.workspace_id is null or not s.enabled or not s.approvals or s.owner_phone is distinct from p_phone then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  select * into c from campaigns where id = p_campaign and workspace_id = p_ws for update;
  if c.id is null then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if c.status <> 'aguardando_aprovacao' then return jsonb_build_object('ok', false, 'reason', 'already_decided', 'status', c.status); end if;
  if p_decision = 'pular' then
    target := 'rascunho';
  else
    select status into tpl from message_templates where id = c.template_id;
    target := case when tpl = 'aprovado' then 'agendada' else 'aguardando_meta' end;
    if target = 'agendada' and not c.simulated
       and not coalesce((select (features->>'real_sending')::boolean from workspaces where id = p_ws), false) then
      return jsonb_build_object('ok', false, 'reason', 'real_sending_off');
    end if;
  end if;
  update campaigns set status = target where id = c.id;
  update campaign_events set note = case when p_decision = 'aprovar' then 'aprovada pelo WhatsApp do dono' else 'devolvida para rascunho pelo WhatsApp do dono' end
   where id = (select max(id) from campaign_events where campaign_id = c.id);
  insert into copilot_approvals (campaign_id, workspace_id, notified_at, decision, decided_at, result)
  values (c.id, p_ws, now(), p_decision, now(), target::text)
  on conflict (campaign_id) do update set decision = excluded.decision, decided_at = excluded.decided_at, result = excluded.result;
  insert into audit_logs (workspace_id, actor_type, action, target, data)
  values (p_ws, 'agent', 'copilot_' || p_decision, c.id::text, jsonb_build_object('status', target, 'via', 'whatsapp_owner'));
  return jsonb_build_object('ok', true, 'status', target);
end $$;
revoke all on function copilot_decide(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function copilot_decide(uuid, uuid, text, text) to service_role;

-- O dono também pode mudar o que recebe escrevendo no WhatsApp ("só o resumo da noite").
create or replace function copilot_set_digest(p_ws uuid, p_phone text, p_digest text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and current_user not in ('postgres', 'service_role') then raise exception 'server only'; end if;
  update copilot_settings set digest = p_digest, updated_at = now(), updated_by = null
   where workspace_id = p_ws and enabled and owner_phone = p_phone;
  if found then
    insert into audit_logs (workspace_id, actor_type, action, target, data)
    values (p_ws, 'agent', 'copilot_digest', p_ws::text, jsonb_build_object('digest', p_digest, 'via', 'whatsapp_owner'));
  end if;
  return found;
end $$;
revoke all on function copilot_set_digest(uuid, text, text) from public, anon, authenticated;
grant execute on function copilot_set_digest(uuid, text, text) to service_role;

-- Leitura para a tela do Workspace (owner/admin): configuração + se o WhatsApp oficial está conectado.
create or replace function get_copilot_settings(p_ws uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s copilot_settings;
begin
  if not agent_enabled(p_ws, 'revenue') then raise exception 'agent not enabled for this workspace'; end if;
  if not has_role(p_ws, array['owner', 'admin']::member_role[]) then raise exception 'only owners or admins can see the copilot'; end if;
  select * into s from copilot_settings where workspace_id = p_ws;
  return jsonb_build_object(
    'enabled', coalesce(s.enabled, false), 'owner_name', s.owner_name, 'owner_phone', s.owner_phone,
    'digest', coalesce(s.digest, 'diario'), 'approvals', coalesce(s.approvals, true), 'notice_template', s.notice_template,
    'last_inbound_at', s.last_inbound_at,
    'whatsapp', exists (select 1 from integrations i where i.workspace_id = p_ws and i.provider = 'whatsapp' and i.status = 'conectado'),
    'sent_7d', (select count(*) from copilot_messages m where m.workspace_id = p_ws and m.direction = 'out' and m.wamid is not null and m.at > now() - interval '7 days'));
end $$;
revoke all on function get_copilot_settings(uuid) from public, anon;
grant execute on function get_copilot_settings(uuid) to authenticated;
