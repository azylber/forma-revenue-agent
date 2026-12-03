-- Atendimento no WhatsApp (agente Sales): o cliente final conversa com o número oficial da empresa, o agente
-- responde com o que a empresa publica (cardápio, entrega, pagamento), monta o pedido com preço calculado pelo
-- servidor e passa para a equipe fechar (lançar no sistema, mandar o Pix, combinar a entrega).
-- Tudo aditivo. Escrita só pelo servidor (service role) ou por funções que conferem o papel do usuário.

-- ───────────── configuração por workspace ─────────────
create table if not exists wa_agent_settings (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  -- off: não responde ninguém · test: só os números de teste · live: todos os clientes
  mode text not null default 'off' check (mode in ('off', 'test', 'live')),
  test_numbers text[] not null default '{}' check (cardinality(test_numbers) <= 10),
  -- de onde vem o cardápio (widget_catalogs.client); sem catálogo o agente não monta pedidos
  catalog_client text check (catalog_client ~ '^[a-z0-9_-]{1,40}$'),
  -- instruções da equipe (ex.: "pedidos para Niterói: confirmar com a equipe")
  team_note text check (char_length(team_note) <= 2000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table wa_agent_settings enable row level security;
drop policy if exists wa_agent_settings_select on wa_agent_settings;
create policy wa_agent_settings_select on wa_agent_settings for select
  using (agent_enabled(workspace_id, 'sales') and is_member(workspace_id));
revoke insert, update, delete on wa_agent_settings from anon, authenticated;

-- ───────────── conversas e mensagens ─────────────
create table if not exists wa_conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  wa_id text not null check (wa_id ~ '^[0-9]{8,15}$'),
  contact_name text check (char_length(contact_name) <= 120),
  -- bot: o agente responde · human: a equipe assumiu · closed: encerrada · optout: o cliente pediu para parar
  status text not null default 'bot' check (status in ('bot', 'human', 'closed', 'optout')),
  -- pedido montado pelo agente, sempre com preços do catálogo calculados pelo servidor
  order_data jsonb,
  order_status text check (order_status in ('building', 'ready', 'handed_off')),
  handoff_reason text check (char_length(handoff_reason) <= 300),
  handoff_at timestamptz,
  last_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (workspace_id, wa_id)
);
create index if not exists wa_conversations_ws on wa_conversations (workspace_id, last_message_at desc);
alter table wa_conversations enable row level security;
drop policy if exists wa_conversations_select on wa_conversations;
create policy wa_conversations_select on wa_conversations for select
  using (agent_enabled(workspace_id, 'sales') and is_member(workspace_id));
revoke insert, update, delete on wa_conversations from anon, authenticated;

create table if not exists wa_messages (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  conversation_id uuid not null references wa_conversations(id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  author text not null check (author in ('customer', 'agent', 'team', 'system')),
  body text check (char_length(body) <= 4096),
  kind text not null default 'text',
  wamid text unique,
  at timestamptz not null default now()
);
create index if not exists wa_messages_conv on wa_messages (conversation_id, at);
alter table wa_messages enable row level security;
drop policy if exists wa_messages_select on wa_messages;
create policy wa_messages_select on wa_messages for select
  using (agent_enabled(workspace_id, 'sales') and is_member(workspace_id));
revoke insert, update, delete on wa_messages from anon, authenticated;

-- ───────────── retenção: mesmas regras das outras mensagens ─────────────
create or replace function apply_retention() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from messages m using workspaces w
   where m.workspace_id = w.id and m.at < now() - make_interval(days => w.retention_days);
  get diagnostics n = row_count;
  delete from wa_messages m using workspaces w
   where m.workspace_id = w.id and m.at < now() - make_interval(days => w.retention_days);
  delete from webhook_events where received_at < now() - interval '30 days';
  return n;
end $$;
revoke execute on function apply_retention() from public, anon, authenticated;
