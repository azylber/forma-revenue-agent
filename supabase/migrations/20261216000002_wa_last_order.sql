-- Último pedido de cada cliente no WhatsApp (para oferecer "o de sempre"). Coluna nova, opcional: nada é apagado.
alter table public.wa_conversations add column if not exists last_order jsonb
  check (last_order is null or (jsonb_typeof(last_order) = 'object' and pg_column_size(last_order) <= 20000));
comment on column public.wa_conversations.last_order is 'Último pedido passado para a equipe (itens, nome, endereço, pagamento). Usado para repetir o pedido.';
