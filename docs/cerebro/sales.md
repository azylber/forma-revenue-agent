# Leo (sales.) — atendente do WhatsApp, assistente do site e página de cardápio

Regras que valem para qualquer cliente do sales. O que é só da Leve à Mesa está em [`leve-a-mesa.md`](leve-a-mesa.md).

## Atendente do WhatsApp

### S1 — Só a API oficial da Meta, no número da empresa
- Regra: o atendente usa a Cloud API oficial, nunca automação do WhatsApp Web. Cada empresa usa a própria conta, o próprio número e a própria cobrança da Meta; o token fica criptografado e nunca volta ao navegador.
- Origem: código, publicado em 03/12/2026.
- Onde: `src/server/whatsapp/client.ts`

### S2 — Três modos: desligado, teste e ligado para todos
- Regra: desligado não responde ninguém; teste responde só os números de teste cadastrados; ligado responde todos. Liga-se para todos só depois de conversar em modo teste.
- Origem: código, publicado em 03/12/2026.
- Onde: `src/server/wa-agent.ts`, `src/server/wa-panel.ts`
- Teste: `modo: números de teste válidos e obrigatórios no modo teste`

### S3 — Conectar o número pelo painel
- Regra: conecta-se com o ID da conta do WhatsApp, o token do usuário do sistema e um PIN de 6 dígitos; a Forma acha o número, registra na Cloud API e inscreve o app nos webhooks. O PIN não é guardado. Erro de conexão mostra a explicação completa da Meta.
- Origem: código, publicado em 14/12/2026.
- Onde: `src/server/wa-panel.ts`
- Teste: `conectar: acha o número pela conta, registra com o PIN, liga o app e guarda o token criptografado`

### S4 — Webhook: assinatura conferida e cada mensagem uma vez só
- Regra: todo evento da Meta tem a assinatura conferida; a Meta reenvia eventos, então cada mensagem é registrada pelo identificador e processada uma única vez. Falha ao guardar devolve erro para a Meta tentar de novo.
- Origem: código, publicado em 27/11/2026.
- Onde: `src/server/whatsapp/route.ts`
- Teste: `route: POST rejects missing or forged signatures and never stores them`

### S5 — A IA escolhe pratos; a conta é do sistema
- Regra: a IA só escolhe produtos (pelo código) e quantidades. Preço, subtotal, desconto, frete e total são calculados pelo sistema a partir do cardápio publicado pela empresa.
- Origem: código, publicado em 03/12/2026.
- Onde: `src/domain/wa-order.ts`
- Teste: `carrinho: preços calculados aqui, e o resumo não é repetido a cada mensagem`

### S6 — Responde só o que a empresa publica
- Regra: o atendente responde com o que está no cardápio e nas regras da empresa; o que não sabe, não inventa. Fatos da empresa ficam no banco (`wa_facts`), lidos a cada resposta, com origem e data.
- Origem: Adriano, 19/12/2026.
- Onde: `src/server/wa-agent.ts`
- Teste: `fonte única: o atendente lê os fatos gravados para a empresa; sem nenhum gravado, valem os de partida`

### S7 — Passagem para a equipe é por botão para o WhatsApp principal
- Regra: pedido fechado, pedido de falar com uma pessoa ou falha da IA mandam um botão que abre o WhatsApp principal da empresa com a mensagem já escrita, começando por "Encaminhado pelo atendente virtual". O pedido só chega à equipe quando o cliente toca e envia.
- Origem: código, publicado em 15/12/2026.
- Onde: `src/server/wa-agent.ts`
- Teste: `atendimento humano pelo WhatsApp principal: pedido de pessoa leva o assunto; falha da IA manda o botão; sem botão vira link em texto`

### S8 — A equipe não é oferecida à toa
- Regra: o atendente não oferece a equipe na primeira mensagem; só quando o cliente trava, reclama ou pede. Em reclamação ou pergunta sem resposta, pede desculpas e pergunta se o cliente quer falar com a equipe.
- Origem: Adriano, 16/12/2026.
- Onde: `src/server/wa-agent.ts`

### S9 — Depois de passar o pedido, a conversa seguinte começa do zero
- Regra: pedido passado para a equipe sai do carrinho; a próxima conversa começa com carrinho vazio. Se a equipe não responder em 12 horas, um pedido novo volta para o atendente.
- Origem: código, publicado em 15/12/2026.
- Onde: `src/server/wa-agent.ts`

### S10 — Pedido de parar é respeitado na hora
- Regra: "sair", "parar", "descadastrar" e frases equivalentes encerram as mensagens para aquele número, com uma confirmação curta. A detecção é explícita, para não descadastrar por engano.
- Origem: código, publicado em 27/11/2026.
- Onde: `src/domain/optout.ts`
- Teste: `opt-out detection is explicit, not trigger-happy`

### S11 — Anexo vai direto para a equipe
- Regra: arquivo ou foto (ex.: plano alimentar) não passa pela IA: o cliente recebe um botão para enviar direto à equipe. Áudio e outros formatos recebem o aviso de que o atendente só lê texto. Reação a mensagem não recebe resposta.
- Origem: Adriano, 16/12/2026 e 21/12/2026.
- Onde: `src/server/wa-agent.ts`
- Teste: `arquivo ou foto (ex.: plano alimentar): leva direto à equipe com botão, sem chamar a IA`

### S12 — Fotos e carrossel
- Regra: sugestões de pratos saem em carrossel, em uma mensagem, com o botão "Quero este" que abre o cardápio com o prato marcado; no máximo 5 fotos. As fotos sobem para a Meta antes do envio (reaproveitadas por 7 dias).
- Origem: Adriano, 16/12/2026 e 20/12/2026.
- Onde: `src/server/whatsapp/client.ts`
- Teste: `'Quero este' abre o cardápio com o prato marcado: link, página e formato do cartão`

### S13 — Modelo de IA do atendente
- Regra: o atendente roda no Claude Haiku 5.5, o modelo mais rápido e mais barato, escolhido em 15/12/2026 para a resposta sair depressa. Troca-se pela variável `WA_CLAUDE_MODEL` na Vercel, sem mudar código; ela não está configurada, então vale o padrão. Conferido em 23/12/2026 na Vercel e no registro de uso do banco (o registro de 22/12 que dizia Sonnet 5.5 estava errado). Resposta com até 3.000 tokens; "digitando…" aparece assim que a mensagem chega. Trocar de modelo muda custo e velocidade: decisão do Adriano.
- Origem: código, publicado em 15/12/2026; conferido em 23/12/2026.
- Onde: `src/server/wa-agent.ts`

### S14 — Resposta da equipe pelo painel só na janela de 24 horas
- Regra: a equipe pode responder pelo painel só dentro de 24 horas da última mensagem do cliente (regra do WhatsApp); fora disso o envio é bloqueado.
- Origem: código, publicado em 03/12/2026.
- Onde: `src/server/wa-panel.ts`
- Teste: `resposta da equipe fora da janela de 24h é bloqueada`

### S15 — Bateria de perguntas
- Regra: perguntas comuns de cliente rodam no atendente de verdade (mesmo modelo, instruções, cardápio e consulta de distância) em uma conversa de mentira: nada é enviado, nada é gravado e a equipe não é avisada. Simula texto, toque em botão e cliente com pedido pendente. Em 23/12/2026 são 69 perguntas na Leve à Mesa.
- Origem: Adriano, 19/12/2026 e 23/12/2026.
- Onde: `src/server/wa-eval.ts`
- Teste: `a bateria roda no atendente real numa conversa de mentira: não envia, não grava e não avisa a equipe`

### S16 — Pix copia e cola
- Regra: o sistema monta o código Pix com o valor já preenchido. Não há confirmação automática de pagamento: a equipe confere no extrato.
- Origem: código, publicado em 16/12/2026.
- Onde: `src/domain/pix.ts`
- Teste: `pix: copia e cola tem chave, valor, moeda, país, nome, cidade e CRC válido`

### S17 — Taxa de entrega por distância, sem chute
- Regra: a distância é em linha reta a partir do ponto de saída da loja. O endereço é localizado pelo Google quando há chave, com o OpenStreetMap de reserva; só vale quando a rua certa foi achada e os resultados não se contradizem. Sem localização confiável, a equipe confirma. Falha do serviço é dita como falha, não como "endereço não encontrado".
- Origem: código, publicado em 18/12/2026.
- Onde: `src/domain/delivery.ts`, `src/server/geocode.ts`
- Teste: `falha do serviço é 'indisponível', não 'endereço não encontrado'`

## Assistente do site

### S18 — Respostas por regras, sem IA e sem custo
- Regra: o assistente do site responde só com a base publicada pela empresa; o que não sabe, diz que não sabe e oferece o WhatsApp. Perguntas de saúde, dieta e alergia recebem respostas seguras, sem orientação médica.
- Origem: código, publicado em 27/11/2026.
- Onde: `src/widget/engine.ts`
- Teste: `widget: no health or diet advice; allergies always go to label + team`

### S19 — O pedido do site é enviado ao WhatsApp, não fechado no site
- Regra: o assistente monta o pedido e abre o WhatsApp da empresa com ele escrito; a equipe confirma entrega, taxa e pagamento.
- Origem: código, publicado em 27/11/2026.
- Onde: `src/widget/cart.ts`
- Teste: `cart: totals, free-shipping and package hints, WhatsApp message`

### S20 — "Monte meu cardápio" usa só o cardápio real
- Regra: a seleção da semana sai do cardápio e dos selos que o site publica; nunca estima calorias ou macros nem dá conselho de dieta. As respostas ficam só na memória da página.
- Origem: código, publicado em 27/11/2026.
- Onde: `src/widget/planner.ts`

### S21 — Sem cookies e sem dados pessoais
- Regra: o assistente roda isolado do site (Shadow DOM), não usa cookies e manda só contadores anônimos (chat aberto, prato adicionado, pedido aberto no WhatsApp), nunca o que foi digitado. O código de instalação aparece só para a equipe da Forma.
- Origem: código, publicado em 29/11/2026.
- Onde: `src/widget/chat.ts`

### S22 — Cardápio lido do site todo dia, com conferência
- Regra: o cardápio é lido das páginas públicas da própria empresa uma vez por dia (6h de Brasília). Só é publicado se passar nas conferências; se vier quebrado ou suspeito, o último cardápio bom continua no ar e o problema fica registrado. Selos (low carb, sem glúten, vegano) vêm só do que a empresa escreve.
- Origem: código, publicado em 29/11/2026.
- Onde: `src/server/widget/leveamesa.ts`, `vercel.json`
- Teste: `menu refresh: a broken or suspicious menu is held, not published`

## Página de cardápio

### S23 — Página própria de cardápio, com pedido pelo WhatsApp
- Regra: página para celular com fotos, códigos, filtros, busca e +/−. "Enviar pedido" abre o WhatsApp do atendente com o pedido escrito (código, nome e quantidade, sem preços). Os preços da página são só para acompanhar: quem calcula o pedido é o servidor. Nada é guardado fora da memória da página.
- Origem: código, publicado em 15/12/2026.
- Onde: `src/menu-page/main.ts`
- Teste: `página de cardápio: mensagem do pedido com código e nome, sem preços; entrega grátis`

### S24 — Uma página web não escreve dentro do WhatsApp
- Regra: o único caminho do site para a conversa é abrir o WhatsApp com um texto pronto para o cliente enviar. Por isso o pedido do cardápio chega como mensagem do cliente.
- Origem: Adriano, 23/12/2026 (pergunta sobre o rascunho do pedido).
- Onde: `src/menu-page/main.ts`

### S25 — Cardápio e atendente fazem a mesma conta
- Regra: a regra de desconto por quantidade fica em um lugar só, usado pela página de cardápio e pelo atendente, para os dois chegarem ao mesmo total.
- Origem: revisão de 22/12/2026.
- Onde: `src/domain/leveamesa.ts`
- Teste: `revisão 22/12: a página de cardápio e o atendente usam a mesma regra de desconto e chegam ao mesmo total`

## Em aberto

- Assistente do site ainda usa os textos próprios do site ("no horário que você escolher", Baixada, troca em pacote), diferentes das regras novas do atendente.
- Modelo "Pedido de avaliação no Google": em construção (sem brinde e sem filtrar quem recebe, pelas regras do Google).
- Rascunho curto do pedido vindo do cardápio: aguardando o Adriano (23/12/2026).
- Trocar o modelo do atendente de Haiku 5.5 para Sonnet 5.5 (segue melhor as instruções; mais caro e mais lento): aguardando o Adriano (23/12/2026).
