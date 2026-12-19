-- Bateria de perguntas do atendente do WhatsApp: cada rodada guarda as respostas e o que passou ou falhou.
-- Só o servidor lê e grava (service role); o painel busca pelo endpoint, que confere o papel de quem pede.
create table if not exists public.wa_eval_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  created_by uuid,
  build text,
  total int not null default 0,
  done int not null default 0,
  passed int not null default 0,
  results jsonb not null default '[]'::jsonb
);
create index if not exists wa_eval_runs_ws_idx on public.wa_eval_runs (workspace_id, created_at desc);
alter table public.wa_eval_runs enable row level security;
