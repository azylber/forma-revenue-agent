# Forma — instruções para quem mexe neste repositório

## Antes de qualquer mudança: leia o cérebro

`docs/cerebro/README.md` é o índice da memória da empresa: o que foi decidido, por quem, quando, onde está no código e
que teste prova. Leia o arquivo do assunto antes de mexer:

- `docs/cerebro/forma.md` — como trabalhamos com o Adriano, segurança, custos, plataforma, clientes
- `docs/cerebro/sales.md` — atendente do WhatsApp, assistente do site e página de cardápio
- `docs/cerebro/leve-a-mesa.md` — tudo o que foi combinado para a Leve à Mesa e as lições dos erros
- `docs/cerebro/rights.md` (Ivo), `docs/cerebro/contracts.md` (Clara), `docs/cerebro/revenue.md` (Vera)

## Procedimento, sem exceção

1. Leia a seção do assunto no cérebro e as outras regras do mesmo assunto. Não contradiga nem perca condição de regra existente.
2. O que precisa acontecer sempre é feito por código (texto fixo, botões, contas, avisos). Não deixe com a IA.
3. Não invente exceção em regra do cliente. Se ele disse "sempre", é sempre.
4. Não publique como decidido o que ficou como pergunta em aberto para o Adriano (seções "Em aberto").
5. Decisão nova ou combinado novo entra no cérebro no mesmo trabalho, com data e quem pediu.
6. Todo defeito achado em uso real vira: entrada no cérebro, teste com o caso exato e, se a IA participa, caso na bateria (`LEVE_CASES`).
7. Antes de publicar: `npm run typecheck`, `npm run build`, `npm test`. Os arquivos `api/*.mjs` gerados entram no commit.
8. Ao avisar que está pronto, diga o que foi verificado e o que não foi, com o placar da bateria (os testes simulam a IA; só a bateria e a conversa real provam a IA de verdade).
9. Ao terminar um pedido do Adriano, compare o que foi entregue com o que ele pediu, palavra por palavra, antes de dizer que está feito.
10. Mudanças específicas de um cliente ficam restritas a esse cliente.

Serviço pago novo, recurso externo novo, migração destrutiva e envio de qualquer coisa para fora exigem o ok do Adriano
(`docs/cerebro/forma.md`, W1 a W5).

## Bateria do atendente

Toda publicação que mexe no atendente dispara a bateria sozinha (`.github/workflows/bateria.yml`). Depois de publicar:

1. Espere a publicação ficar pronta e leia o resultado da versão publicada:
   `https://app.agentsbyforma.com/api/whatsapp/eval-auto?ws=2163177c-9414-49e5-a44c-976da20953c1&build=<7 primeiros caracteres do commit>`
   (se o GitHub Actions não estiver rodando, chamar esse endereço várias vezes faz a rodada andar; ele nunca roda duas vezes na mesma versão).
2. Se alguma resposta falhou, leia as respostas no banco (`wa_eval_runs`), corrija, registre no cérebro e publique de novo, antes de qualquer outra tarefa.
3. Só diga "pronto" com o placar da bateria na versão que está no ar. Sem bateria inteira certa, o atendente não é liberado para clientes.

Uma rodada custa cerca de US$ 0,20 com o Haiku 5.5 (estimativa) e há limite de 20 por dia, contado nas últimas 24 horas.
