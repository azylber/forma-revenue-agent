-- Pedido montado e não enviado à equipe que o cliente decidiu deixar de lado ("Começar outro"):
-- o atendente para de perguntar por ele. Nada é apagado; o pedido continua em last_order.
alter table public.wa_conversations add column if not exists order_dropped_at timestamptz;
