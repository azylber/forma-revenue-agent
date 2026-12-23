# Vera (revenue.) — campanhas e copiloto do dono

### V1 — A IA só preenche um formulário fechado
- Regra: o único resultado que a IA pode devolver é a intenção da campanha (objetivo, público, agenda, cupom, rascunho opcional). Campo desconhecido, SQL, "enviar agora" ou formato quebrado são rejeitados e nada roda. A IA nunca envia, consulta ou mexe no banco.
- Origem: código, publicado em 26/11/2026.
- Onde: `src/agent/schema.ts`
- Teste: `malicious or malformed model output is rejected before anything runs`

### V2 — Quem pode receber é decidido por código
- Regra: consentimento, pedido de saída, supressão, limite de frequência, horário de silêncio e orçamento são regras do sistema. Consentimento nunca é presumido. A importação nunca perde consentimento ou pedido de saída já registrados.
- Origem: código, publicado em 26/11/2026.
- Onde: `src/domain/eligibility.ts`
- Teste: `eligibility: consent, opt-out, suppression, frequency cap, manual exclusion`

### V3 — Campanha só sai com aprovação
- Regra: o chat nunca cria campanha; só "Revisar envio" e "Aprovar", depois de confirmação explícita. Modo assistido (padrão) prepara para aprovação; modo automático só roda regras que o dono autorizou, dentro do orçamento e nunca durante a parada de emergência.
- Origem: Adriano, briefs de 26/11/2026.
- Onde: `src/domain/automation.ts`

### V4 — Envio real bloqueado duas vezes
- Regra: o envio real depende de uma variável do servidor e de uma permissão por empresa conferida por gatilho no banco. O envio roda em fila, uma entrega por campanha e cliente, e confere de novo consentimento, parada de emergência e orçamento na hora de enviar.
- Origem: código, publicado em 26/11/2026.
- Onde: `src/server/sending.ts`, `supabase/migrations/20261126000001_init.sql`

### V5 — Texto editado vira modelo novo da Meta
- Regra: mensagem diferente de um modelo aprovado vai para "Aguardando aprovação da Meta" antes de poder ser agendada. Rascunho da IA com link, telefone, variável desconhecida ou alegação de saúde cai para o modelo aprovado.
- Origem: código, publicado em 26/11/2026.
- Onde: `src/domain/templates.ts`
- Teste: `model-written drafts with health claims or links fall back to the approved template`

### V6 — Receita atribuída só com regra clara
- Regra: um pedido conta para uma campanha só se o cliente recebeu a mensagem e comprou dentro da janela de atribuição (último toque). O resto fica sem atribuição. Comparações só aparecem quando os dois períodos têm campanhas suficientes.
- Origem: código, publicado em 26/11/2026.
- Onde: `src/domain/attribution.ts`

### V7 — Importação do relatório de vendas (Consumer)
- Regra: os pedidos do relatório são ligados aos clientes pelo nome (o relatório não traz telefone). Nome ambíguo ou sem cliente é informado, nunca adivinhado. É importação de arquivo, não integração.
- Origem: código, publicado em 27/11/2026.
- Onde: `src/domain/orders-import.ts`

### V8 — Copiloto do dono no WhatsApp
- Regra: o copiloto fala só com o número do dono cadastrado, nunca com clientes. O dono escolhe o resumo que quer receber, pergunta as vendas e aprova campanhas por botão. A lógica é determinística, sem IA. A rodada diária sai às 20h de Brasília. Texto livre e botões só na janela de 24 horas desde a última mensagem do dono; fora dela, só um modelo de utilidade aprovado pela Meta.
- Origem: código, publicado em 01/12/2026.
- Onde: `src/domain/copilot.ts`, `src/server/copilot.ts`
- Teste: `copiloto: só o dono cadastrado conversa com o copiloto`

### V9 — Preferências de produto só pelo que foi comprado
- Regra: as preferências dos clientes vêm só do que compraram, nunca de dado sensível ou de saúde.
- Origem: código, publicado em 26/11/2026.
- Onde: `src/domain/stats.ts`

### V10 — Acesso da agência aos dados é explícito
- Regra: a equipe da Forma vê só metadados. Ler dados de clientes exige permissão com prazo (até 30 dias) dada pelo dono, e cada acesso vai para o log de auditoria.
- Origem: código, publicado em 26/11/2026.
- Onde: `supabase/migrations/20261126000001_init.sql`

## Em aberto

- Integração com o Consumer (fila de pedidos online, plano premium): fora da V1 (Adriano, 22/12/2026). Só as informações foram levantadas.
- Categorias de produto ainda são fixas para comida no código.
- "Reativação de clientes parados" como modelo aplicável pelo Control: em construção.
