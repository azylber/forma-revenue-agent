-- O pedido só chega à equipe quando o cliente toca em "Enviar para a equipe". order_sent_at marca esse toque;
-- order_link guarda o endereço do WhatsApp da equipe com a mensagem pronta, para o botão passar pelo nosso servidor.
alter table public.wa_conversations add column if not exists order_sent_at timestamptz;
alter table public.wa_conversations add column if not exists order_link text;
-- Pedidos anteriores ao rastreio contam como enviados, menos a conversa de 19/12 em que o cliente disse não ter concluído.
update public.wa_conversations set order_sent_at = coalesce(handoff_at, last_message_at) where last_order is not null and order_sent_at is null and id <> 'ea94223a-31ea-4f31-a226-d2c522ae2a33';
