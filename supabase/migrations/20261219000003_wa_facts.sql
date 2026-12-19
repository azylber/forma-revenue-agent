-- Fonte única do que o atendente do WhatsApp sabe sobre a empresa: cada linha é um fato, com de onde veio e quando.
-- O atendente lê estas linhas a cada resposta. Só o servidor lê e grava (service role); o painel passa pelo endpoint.
create table if not exists public.wa_facts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  topic text not null,
  body text not null,
  source text,
  decided_on date default current_date,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create index if not exists wa_facts_ws_idx on public.wa_facts (workspace_id, active, position);
alter table public.wa_facts enable row level security;
