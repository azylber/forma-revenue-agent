# Forma — instruções para quem mexe neste repositório

## Atendente do WhatsApp (Leve à Mesa)

Antes de qualquer mudança em `src/server/wa-agent.ts`, `src/domain/wa-order.ts`, `src/server/wa-eval.ts`, na página de
cardápio ou nas regras (`wa_facts`), leia `docs/cerebro/leve-a-mesa.md`. É a memória do projeto: o que foi combinado,
os erros que já aconteceram e quem garante cada regra.

Procedimento, sem exceção:

1. Leia a seção do assunto no cérebro e as outras regras do mesmo assunto. Não contradiga nem perca condição de regra existente.
2. O que precisa acontecer sempre é feito por código (texto fixo, botões, contas, avisos). Não deixe com a IA.
3. Não invente exceção em regra do cliente. Se ele disse "sempre", é sempre.
4. Não publique como decidido o que ficou como pergunta em aberto para o Adriano.
5. Todo defeito achado em conversa real vira: entrada no cérebro, teste com o caso exato e, se a IA participa, caso na bateria (`LEVE_CASES`).
6. Antes de publicar: `npm run typecheck`, `npm run build`, `npm test`. Os arquivos `api/*.mjs` gerados entram no commit.
7. Ao avisar que está pronto, diga o que foi verificado e o que não foi (os testes simulam a IA; só a bateria e a conversa real provam a IA de verdade).
8. Mudanças específicas da Leve à Mesa ficam restritas a esse cliente.

A bateria custa cerca de US$ 1 por rodada e é disparada pelo Adriano no painel ("Rodar bateria"), só depois de mudanças.
