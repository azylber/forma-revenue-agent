# Manual da Forma

Como a Forma funciona, onde cada coisa vive e como colocar um cliente novo no ar sem depender de nenhum chat.
Leia isto primeiro (pessoa ou IA) antes de mexer no sistema.

## 1. Onde tudo vive (contas do Adriano)

| O quê | Onde | Observação |
|---|---|---|
| Código do app e dos agentes | GitHub `azylber/forma-revenue-agent`, branch `main` | `main` publica o app sozinho na Vercel. Mudanças grandes entram por outra branch e só vão para `main` com aprovação. |
| Site agentsbyforma.com | mesmo repositório, branch `site` (fontes em `v2/src/*.dc.html`, build com `python3 v2/build.py`) | O site **não** publica sozinho: a publicação é feita na Vercel (projeto `forma-ai-studio`). |
| App (painel dos clientes e Control) | app.agentsbyforma.com (Vercel, projeto `forma-revenue-agent`) | `#/workspace` = clientes · `#/admin` = Forma Control (só equipe da Forma). |
| Banco de dados | Supabase, projeto `fhpldqsybyvmlvrxdaxg` | Toda tabela de cliente tem RLS: cada empresa só vê o que é dela. Mudanças de estrutura ficam em `supabase/migrations/` e são aditivas. |
| Segredos | Variáveis de ambiente na Vercel | Nunca no código, nunca no chat. Tokens de clientes (ex.: WhatsApp) ficam criptografados no banco. |

Se um chat sumir, nada se perde: o produto está no ar e o código explica tudo. Um chat novo ou um dev recomeça daqui.

## 2. Os agentes

| Agente | Persona | O que faz | Estado |
|---|---|---|---|
| revenue. | Vera | Encontra clientes parados e prepara campanhas que só saem com aprovação. Copiloto do dono no WhatsApp (resumos, perguntas, aprovação por botão). | No ar |
| sales. | Leo | Assistente no site (cardápio, dúvidas, monta o pedido e leva ao WhatsApp) e atendente no WhatsApp oficial. | No ar |
| rights. | Ivo | Procura cópias das fotos da marca e prepara notificações com revisão humana. Limite de custo mensal. | No ar (MVP) |
| contracts. | Clara | Compara versões de contratos e aponta o que mudou. | No ar |
| support. / knowledge. / operations. | Nina / Ella / Adrian | — | Em breve |

Regras que valem para todos: nada sai para clientes finais sem a regra de aprovação do agente; números que não conseguimos medir aparecem como "não disponível", nunca inventados; dados de uma empresa nunca aparecem para outra.

## 3. Modelos (o "snapshot" da Forma)

Um **modelo** é uma receita pronta: o que o agente faz, passo a passo, e quais dados da empresa ele precisa.
O catálogo de modelos fica no código, em `src/domain/flow-templates.ts` (com versão). Quando um modelo é aplicado a uma
empresa, o banco guarda **só os dados dessa empresa** na tabela `workspace_flows` (uma linha por empresa e modelo).

| Modelo | Agente | Estado |
|---|---|---|
| Atendente de pedidos no WhatsApp | sales. (Leo) | Pronto |
| Pedido de avaliação no Google | sales. (Leo) | Em construção (respeitando as regras do Google: sem brinde, sem filtrar quem recebe) |
| Reativação de clientes parados | revenue. (Vera) | Em construção como modelo (o agente já funciona) |
| Monitoramento de cópias de fotos | rights. (Ivo) | Em construção como modelo (o agente já funciona) |

### Aplicar a um cliente (Forma Control → Modelos)

1. Abra app.agentsbyforma.com/#/admin/models.
2. Arraste o agente ou o modelo (pela alça ⠿) até a empresa. Sem arrastar: botão **Aplicar a…** e escolha a empresa.
3. O painel mostra em destaque **"Empresa: <nome>"**. Confira.
4. Preencha os dados (os obrigatórios têm *). Para o atendente: nome, o que vende, formas de pagamento, regras de
   entrega, entrega grátis a partir de (opcional), horário, cardápio (Nome | preço | etiquetas, se não houver catálogo
   sincronizado), perguntas frequentes e regras extras.
5. **Revisar** → confira a lista → escolha Ativo ou Pausado → **Salvar em <empresa>**.
6. Se o agente do modelo ainda não estava ativo na empresa, ele é ativado junto (sem valores; ajuste em Workspaces).
7. Editar, pausar ou remover: botão **Editar** no cartão da empresa. Remover arquiva (fica no histórico).

Segurança: só a equipe da Forma aplica modelos (verificado no banco); não existe "copiar dados de outra empresa";
dados desconhecidos são descartados; toda aplicação, edição e mudança de status fica no log de auditoria.

### Depois de aplicar o "Atendente de pedidos no WhatsApp"

1. Na conta Meta da empresa: número próprio (chip novo, sem WhatsApp instalado), cartão cadastrado, app publicado,
   webhook `https://app.agentsbyforma.com/api/whatsapp/webhook` com o campo **messages** ativo.
2. Usuário do sistema na Meta com acesso ao app e à conta do WhatsApp → token permanente (validade "Nunca") com
   `whatsapp_business_messaging` e `whatsapp_business_management`.
3. No app do cliente: **Sales → WhatsApp** → colar o ID da conta do WhatsApp (o número depois de `selected_asset_id=` em Configurações → Contas do WhatsApp), o token do usuário do sistema e um PIN de 6 dígitos → **Testar e conectar**. A Forma acha o número da conta, registra o número na Cloud API com o PIN e inscreve o app nos webhooks da conta (sem isso as mensagens não chegam). O PIN não é guardado: anote-o. Phone Number ID só se a conta tiver mais de um número.
4. Modo **Teste** com o seu celular → conversar → só então **Ligado para todos**.
5. Opcional: WhatsApp de quem atende + **Criar modelo de aviso** (a Meta aprova em minutos).

Custos da Meta (Brasil): atendimento (o cliente escreveu primeiro) tem 1.000 mensagens grátis por mês e depois
centavos; marketing cobra por mensagem e só sai com aprovação. A IA tem limite mensal por agente (sales.: US$ 40).

## 4. Para quem programa

- Modelo novo: adicione em `TEMPLATES` (`src/domain/flow-templates.ts`) com `availability: "soon"` até o agente ler
  os dados dele; o agente lê os dados pela linha da empresa em `workspace_flows` (veja `attendantFlowOf` em
  `src/server/wa-agent.ts`). Só então mude para `"live"`.
- Mudou a estrutura de dados de um modelo? Suba a `version` e trate versões antigas na leitura.
- Testes antes de qualquer publicação: `npm test`, `python3 tests/portal_e2e.py`, `python3 tests/e2e.py`,
  `python3 tests/agents_e2e.py`, `python3 tests/auth_e2e.py`, `python3 tests/real_e2e.py` e o RLS
  (`supabase/tests/run.sh`).
- Publicar app, aplicar migração no banco ou publicar o site: sempre com o ok do Adriano.
