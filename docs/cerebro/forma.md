# Forma — a empresa e a plataforma

## Como trabalhamos com o Adriano

### W1 — Publicar em produção
- Regra: a regra de origem é pedir aprovação antes de publicar. Desde 16/12/2026 o Adriano autorizou publicar direto correções e trabalhos que ele pediu ("pode autorizar automaticamente, não precisa me pedir"). Continua exigindo o ok dele: serviço pago novo, recurso externo novo, migração destrutiva, mudança que ele deixou como pergunta em aberto.
- Origem: Adriano, briefs de 26/11/2026 e autorização de 16/12/2026.
- Onde: `docs/manual-da-forma.md`

### W2 — Nada de gasto novo sem aprovação
- Regra: não contratar serviço, não introduzir dependência ou provedor pago e não comprar nada sem aprovação explícita. Provedor pago fica desligado até a chave ser configurada por ele.
- Origem: Adriano, briefs de 26/11 a 20/12/2026.
- Onde: `src/server/agents/providers.ts`

### W3 — Não destruir
- Regra: migrações só aditivas; não apagar dados existentes; não remover funcionalidade que funciona; não mexer em outros projetos, repositórios, configurações globais ou outras publicações da Vercel dele.
- Origem: Adriano, briefs de 26/11 a 20/12/2026.
- Onde: `supabase/migrations`

### W4 — Nada inventado
- Regra: nunca inserir resultado falso em conta real de cliente; não inventar funcionalidade, métrica, integração, preço, desconto, produto ou disponibilidade; dado indisponível aparece como "não disponível", nunca como zero; busca que falhou nunca aparece como "zero resultados"; não dizer que algo está operacional se usa simulação.
- Origem: Adriano, briefs de 26/11 a 20/12/2026.
- Onde: `src/agents/rights-weekly.ts`
- Teste: `semana sem varredura é dita como tal, não como 'zero infrações'`

### W5 — Nada sai sozinho para fora
- Regra: nenhuma denúncia, notificação ou pedido de remoção é enviado automaticamente; campanhas do Revenue só saem com aprovação humana; não contatar clientes finais automaticamente; não criar contas externas nem publicar configurações externas sem autorização.
- Origem: Adriano, briefs de 26/11 a 20/12/2026.
- Onde: `src/server/rights/draft.ts`

### W6 — Segredos e dados de clientes
- Regra: credenciais nunca aparecem no navegador, em logs, em respostas de API, no GitHub ou no chat; chaves ficam criptografadas no servidor; dado de um cliente nunca aparece para outro; arquivo com dados de clientes vai em privado, nunca no grupo. O Adriano faz os logins; eu nunca digito senha.
- Origem: Adriano, briefs de 26/11 a 20/12/2026.
- Onde: `src/server/crypto.ts`
- Teste: `secrets: AES-GCM round trip, tenant binding and tamper detection`

### W7 — Dados de cliente não viram exemplo público
- Regra: não usar informações da Enseg nem de qualquer cliente em exemplos públicos sem autorização. Demos usam dados fictícios.
- Origem: Adriano, briefs de 26/11 a 20/12/2026.
- Onde: `src/portal/demo.ts`

### W8 — "Pronto" só com o que foi verificado
- Regra: antes de dizer que algo está feito, conferir no código e em produção; ao avisar, dizer o que foi verificado e o que não foi. Antes de publicar mudança de regra, conferir tudo o que já foi combinado sobre o assunto.
- Origem: Adriano, 21/12/2026 e 22/12/2026.
- Onde: `CLAUDE.md`

### W9 — Jeito de responder a ele e aos clientes dele
- Regra: português, direto, curto e em linguagem simples. Instrução que ele vai repassar a um cliente é conferida antes (caminho certo, sem chute), para ele não parecer leigo.
- Origem: Adriano, 19/12/2026.
- Onde: `CLAUDE.md`

### W10 — Bateria de perguntas roda sozinha depois de cada publicação que mexe no atendente
- Regra: toda publicação que mexe no atendente dispara a bateria sozinha (GitHub Actions chama o servidor, que roda uma rodada por versão publicada e só uma, com limite de 20 por dia). Se alguma resposta estiver errada, o GitHub marca a publicação como falha e avisa por e-mail; eu confiro o resultado depois de cada publicação e corrijo antes de qualquer outra coisa. Custo estimado de uma rodada com o Haiku 5.5: cerca de US$ 0,20 (a estimativa antiga de US$ 1 estava errada). O Adriano continua podendo rodar pelo painel. A chave de disparo antiga não é lida para dentro de uma conversa.
- Origem: Adriano, 19/12/2026; bateria automática autorizada por ele em 24/12/2026, depois de cinco dias de mudanças sem nenhuma rodada.
- Onde: `src/server/wa-panel.ts`, `.github/workflows/bateria.yml`
- Teste: `disparo por chave: sem chave, chave errada ou revogada não roda nada`

## Plataforma

### PL1 — Onde tudo vive
- Regra: código em `azylber/forma-revenue-agent`; a branch `main` publica sozinha o app em app.agentsbyforma.com (Vercel, projeto forma-revenue-agent). O site agentsbyforma.com é outro projeto na Vercel e não publica sozinho. Banco no Supabase (projeto `fhpldqsybyvmlvrxdaxg`).
- Origem: código, publicado em 10/12/2026.
- Onde: `docs/manual-da-forma.md`

### PL2 — Arquivos gerados entram no commit
- Regra: as funções em `api/*.mjs` são geradas por `npm run build` e ficam versionadas; todo commit que muda o servidor leva o build junto.
- Origem: código, publicado em 27/11/2026.
- Onde: `vercel.json`

### PL3 — Limite de funções do plano
- Regra: o plano Hobby da Vercel aceita 12 funções; por isso WhatsApp, Rights e o assistente do site atendem várias ações em uma função cada. O plano guarda só 1 hora de logs.
- Origem: código, publicado em 28/11/2026.
- Onde: `src/api/whatsapp/[action].ts`

### PL4 — Sete agentes, contratados à parte
- Regra: revenue. (Vera), sales. (Leo), rights. (Ivo), contracts. (Clara) no ar; support. (Nina), knowledge. (Ella) e operations. (Adrian) "em breve" e não podem ser ativados. O antigo agente site. virou a primeira capacidade do sales. Cada cliente só abre os agentes contratados; os outros aparecem trancados.
- Origem: código, publicado em 29/11/2026.
- Onde: `src/portal/catalog.ts`
- Teste: `coming-soon agents can't be activated, and new registry agents start not operational`

### PL5 — Isolamento entre empresas é no banco
- Regra: toda tabela de cliente tem RLS; agente suspenso ou nunca contratado não devolve dado nem por chamada direta; a equipe da Forma vê só metadados no Control, e toda ação de administrador vai para o log de auditoria.
- Origem: código, publicado em 28/11/2026.
- Onde: `src/portal/live.ts`
- Teste: `a customer only ever sees their own organization`

### PL6 — Workspace e Control
- Regra: `#/workspace` é a área do cliente; `#/admin` é o Forma Control, só para a equipe da Forma. A equipe tem atalho para o Control em todas as telas e "Abrir workspace" em cada cliente (com acesso de admin). O login cai no Workspace, não no Revenue.
- Origem: Adriano, 18/12/2026 e 19/12/2026.
- Onde: `src/portal/live.ts`

### PL7 — Convite para quem já tem conta
- Regra: quem já tem conta recebe link de entrada, nunca e-mail de "redefinir senha".
- Origem: Adriano, 18/12/2026.
- Onde: `src/api/admin/invite.ts`, `supabase/migrations/20261201000001_auth_invites.sql`
- Teste: `convite para quem já tem conta manda link de entrada, nunca 'redefinir senha'`

### PL8 — Modelos (receitas prontas por empresa)
- Regra: o catálogo de modelos fica no código, com versão; aplicar um modelo a uma empresa guarda só os dados daquela empresa. Só a equipe da Forma aplica, no Control, com revisão antes de salvar. Modelo pausado ou removido: o agente para de responder naquela empresa.
- Origem: código, publicado em 10/12/2026.
- Onde: `src/domain/flow-templates.ts`
- Teste: `modelo pausado ou removido: o atendente não responde nessa empresa`

### PL9 — IA: saída estruturada e limite mensal
- Regra: a IA só preenche um formato fechado (saída estruturada da Anthropic, sem escolha de ferramenta forçada, que o Claude Sonnet 5.5 recusa). Cada agente tem limite mensal de gasto por empresa (sales.: US$ 40; Rights e Contracts: US$ 25 de IA); sem orçamento ou com erro, a conversa vai para a equipe.
- Origem: código, publicado em 15/12/2026.
- Onde: `src/agent/strict-schema.ts`, `src/server/agents/http.ts`
- Teste: `structuredTurn: pede output_config.format, sem tool_choice, e lê o JSON do bloco de texto`

### PL10 — Aba aberta pega a versão nova sozinha
- Regra: quem está com o app aberto passa a carregar a versão publicada sem precisar limpar o navegador.
- Origem: Adriano, 19/12/2026.
- Onde: `scripts/build.mjs`

### PL11 — Cobrança é manual
- Regra: taxas de implantação, mensalidades e pagamentos são registrados à mão no Control; não há provedor de pagamento. Custos medidos (IA, WhatsApp) ficam separados dos estimados e dos pagos pelo cliente.
- Origem: código, publicado em 28/11/2026.
- Onde: `docs/portal.md`
- Teste: `MRR is kept per currency and costs separate measured / estimated / customer-paid`

### PL12 — Ficha de voz por empresa e por agente
- Regra: como um agente fala fica numa ficha separada das regras (tabela `agent_voice`, uma linha por empresa e agente, desligada por padrão): nome, formalidade, simpatia, humor, emojis, tamanho, proatividade de venda, região, palavras preferidas e proibidas, como agir em reclamação e objeção, e exemplos aprovados. A ficha entra em três pontos: no fim das instruções da IA, numa orientação por mensagem conforme o humor do cliente (pressa, irritado, indeciso, achou caro, pesquisando, decidido, brincando) e num filtro que ajusta só o texto que a IA escreveu (frase proibida, saudação repetida, excesso de emoji e de exclamação). A ficha nunca muda preço, prazo, regra nem texto combinado com o cliente da Forma; textos fixos e avisos do sistema não passam pelo filtro, e os avisos combinados como "sempre" (nutricionista, contaminação cruzada) continuam saindo sempre. O agente tem nome, mas diz que é assistente virtual quando perguntam e nunca finge ser pessoa. Sem ficha ligada, o agente fala como sempre falou.
- Origem: Adriano, 28/12/2026 (pedido de naturalidade, com o caso da Sierra como referência; "pode fazer as etapas 1 e 2"; o atendente da Leve à Mesa "se chama Leo").
- Onde: `src/domain/voice.ts`
- Teste: `ficha de voz: desligada, nada muda; ligada, entra nas instruções, orienta o tom e ajusta só o texto da IA`

## Clientes (estado em 23/12/2026)

### CL1 — Leve à Mesa
- Regra: primeiro cliente. Agentes revenue. e sales. ativos. Dono: Vinicius. Atendente do WhatsApp no número +55 21 99764-5409, em modo teste (só quatro números de teste recebem resposta); o WhatsApp principal da equipe é 21 96875-7990. A V1 é o que existe hoje, sem integração com o Consumer. Detalhes em `leve-a-mesa.md`.
- Origem: Adriano, 22/12/2026.
- Onde: `docs/cerebro/leve-a-mesa.md`

### CL2 — Enseg
- Regra: agentes contracts. e rights. ativos. Informações da Enseg não entram em exemplos públicos.
- Origem: banco, conferido em 23/12/2026.
- Onde: `docs/cerebro/contracts.md`

### CL3 — Osklen
- Regra: agente rights. ativo; limite de US$ 30 por mês, rigor "só cópias" e semelhança mínima de 60%. A varredura semanal automática está desligada: até 23/12/2026 só houve 10 buscas manuais (em 18/12), cobrindo 9 das 72 imagens do acervo, com 132 achados (3 exatos, 9 parciais, 120 só parecidos). Mercado Livre, Apify e busca na web estão desligados.
- Origem: banco, conferido em 23/12/2026.
- Onde: `docs/cerebro/rights.md`

### CL4 — Nike (teste)
- Regra: workspace de teste do rights.; rigor "também as parecidas" e semelhança mínima de 93%. Não é cliente. Varredura semanal automática desligada.
- Origem: banco, conferido em 23/12/2026.
- Onde: `docs/cerebro/rights.md`

### CL5 — Forma (testes internos)
- Regra: workspace da própria Forma para testar contracts. e rights.
- Origem: banco, conferido em 23/12/2026.
- Onde: `docs/cerebro/README.md`

## Em aberto
- Ficha de voz do Leo (Leve à Mesa): em 29/12/2026, na versão 291cfe0, a bateria de regras fechou 76 de 76 com a voz desligada e 76 de 76 com a voz ligada (`291cfe0:voz-regras`). A ficha ficou desligada até o Adriano confirmar de novo (combinado de 28/12 à noite, que valia sobre o "Sim" anterior e sobre o lembrete das 9h). **Ligada em 29/12/2026 às 11h25** (`agent_voice.enabled = true`, Leve à Mesa, agente `sales`), depois de o Adriano confirmar ("sim"). Vale na hora, sem publicação: a ficha é lida a cada mensagem. Para desligar: `update agent_voice set enabled=false` nessa linha. A bateria automática lê a mesma configuração do atendente, então passa a rodar com a voz ligada. Não verificado no dia: conversa real de cliente com a voz ligada.
- Google Maps (endereço): em 28/12/2026 o Adriano ativou a Geocoding API no projeto do Google Cloud "forma-agents", criou uma chave restrita a essa API e a colocou na Vercel como `GOOGLE_MAPS_API_KEY` (produção, sensível). **Ainda não funciona:** o Google recusa a chave (`REQUEST_DENIED` nos registros da Vercel, 28/12 22h) porque o projeto não tem forma de pagamento aceita; o Adriano não conseguiu cadastrar o cartão. Enquanto isso todo endereço continua vindo do serviço público gratuito (Nominatim), que parou de responder na noite de 28/12 depois de várias baterias seguidas e voltou sozinho. Lição: variável presente e bateria certa não provam que o provedor pago respondeu; conferir nos registros (`[geocode] google`). Em qual projeto está a chave do Vision ele não sabe; não está registrado. `/api/agents/status` mostra `googleMaps`.
- Ficha de voz (PL12), estado em 28/12/2026: publicada com a ficha do Leo gravada e DESLIGADA (clientes não veem diferença). Comparação antes e depois: 50 conversas simuladas (`VOICE_CASES`), rodadas pelo endereço `/api/whatsapp/eval-voice?ws=…&build=…&mode=off|on`, gravadas em `wa_eval_runs` com a versão terminada em ":voz-off" / ":voz-on", com limite próprio de 6 por dia (não gastam as 12 da bateria). Falta: tela da ficha no painel, divisão de resposta longa em duas mensagens e a decisão do Adriano de ligar. Diagnóstico das conversas reais da Leve à Mesa (6 dias, 74 respostas): resposta 6,6 vezes maior que a mensagem do cliente; 42% das perguntas curtas receberam resposta longa; 22% com "Que bom ter você por aqui".
- Comparação de voz de 28/12/2026 (versão 428df4d, 50 conversas, ficha desligada e ligada): tamanho médio da resposta 361 → 269 caracteres; respostas acima de 300 caracteres 44% → 22%; frases feitas 6% → 0%; palavras informais 14% → 60%; emoji 64% → 44%. Bateria de regras na mesma versão: 74 de 74 (com a ficha desligada). Dois problemas achados: (1) com a ficha LIGADA, em "quero 2 do C7" seguido de "na verdade tira um", a IA esvaziou o carrinho em vez de deixar 1 (com a ficha desligada ficou 1): investigar antes de ligar; (2) com a ficha DESLIGADA, que é o que está no ar, a pergunta "oi vcs entregam na barra?" recebeu o texto inteiro de boas-vindas antes da resposta, efeito da instrução de primeiro contato escrita em 28/12 (T3): a saudação do Vinicius era para quem só cumprimenta. Os dois corrigidos no código na mesma noite: "tira um" refeito pelo sistema (quantidade cai em 1) e convite de boas-vindas tirado da resposta de quem chegou perguntando ou pedindo. Limite da bateria subiu de 12 para 20 nas últimas 24 horas (Adriano, 28/12/2026: "sim"). A ficha segue desligada até o Adriano decidir. Segunda rodada (versão 71ed6ef): os dois corrigidos, mas a correção do convite deixou "quero fazer um pedido" recebendo só "Que bom ter você por aqui 😊" com o botão, e um emoji solto no começo de uma resposta; refinado na mesma noite (o convite de abrir o cardápio fica quando ele é a própria resposta; só a pergunta repetida sai). Bateria de regras com a voz LIGADA (versão 0472354): 75 de 76; falhou `objetivo-seguido`, porque a ficha mandava "entender a necessidade antes de recomendar" e a IA trocou a sugestão por uma pergunta, deixando o lembrete de nutricionista sem sugestão (o defeito de 23/12). A ficha passou a dizer que, quando as regras mandam sugerir, a sugestão vem já na resposta. Versão d40761c (28/12, 21h15): bateria de regras 73 de 76 com a voz desligada e 67 de 70 com a voz ligada, nos dois casos pelos mesmos três casos de CEP (`area-cep`, `cep-so-numero`, `amanha-cep`), todos com "Não consegui consultar a distância agora": o serviço externo de endereço e distância parou de responder depois de várias baterias seguidas e duas rodando ao mesmo tempo. Lição: nunca rodar a bateria automática e a de voz ao mesmo tempo; esperar uma terminar. A ficha de voz NÃO foi ligada (a condição era bateria inteira com a voz ligada). Refazer com o serviço normalizado antes de ligar.

- treg: conta do Adriano (aberta fora desta conversa). Em 28/12/2026 ele criou uma chave própria para a Forma e a colocou na Vercel como `TREG_TOKEN` (produção, sensível). Uso atual: busca na web do Ivo (`docs/cerebro/rights.md`, R20). O saldo e os limites da conta ficam com ele no painel do treg.
- `GOOGLE_MAPS_API_KEY`: falta o Adriano criar e colocar na Vercel (sem ela a localização usa o OpenStreetMap).
- Token da Meta que apareceu em conversa (começa com EAAX) deve ser revogado por ele.
- Webhook do WhatsApp responde depois de processar; a Meta recomenda confirmar primeiro. Mudar isso precisa do ok do Adriano.
- Atualização do cardápio mais frequente ou botão "Atualizar cardápio" no painel: perguntado, sem resposta.
- Brief 2 (SEO/GEO) e itens da Enseg: não iniciados.
- Relatórios mensais ao vivo e conectores além de arquivo CSV/Consumer: não construídos.
