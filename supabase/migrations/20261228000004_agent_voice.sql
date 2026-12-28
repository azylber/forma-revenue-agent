-- Ficha de voz por empresa e por agente (Adriano, 28/12/2026): como o agente fala, separado das regras.
-- Desligada por padrão. Só o servidor lê e grava (sem política de acesso direto). Aplicada em produção em 28/12/2026,
-- com a ficha do Leo (Leve à Mesa, agente "sales") gravada e desligada.
create table if not exists agent_voice (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id text not null,
  enabled boolean not null default false,
  card jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (workspace_id, agent_id)
);
alter table agent_voice enable row level security;
