-- Aviso para quem atende (não o dono): o agente avisa no WhatsApp da atendente quando um pedido é fechado ou um
-- cliente pede uma pessoa. Fora de uma conversa aberta a Meta só deixa a empresa escrever com um modelo aprovado,
-- então o aviso usa um modelo de utilidade criado pelo painel. Aditivo.
alter table wa_agent_settings add column if not exists team_phone text check (team_phone ~ '^\+[1-9][0-9]{9,14}$');
alter table wa_agent_settings add column if not exists team_template text check (team_template ~ '^[a-z0-9_]{1,512}$');
alter table wa_agent_settings add column if not exists team_template_status text check (team_template_status in ('pendente', 'aprovado', 'rejeitado'));
