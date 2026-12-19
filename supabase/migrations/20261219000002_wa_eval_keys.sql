-- Chave que só dispara a bateria de perguntas do atendente (sem login). Guardada apenas como hash SHA-256.
-- Só o servidor lê (service role).
create table if not exists public.wa_eval_keys (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  key_hash text not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
alter table public.wa_eval_keys enable row level security;
