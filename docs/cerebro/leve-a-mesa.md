# Cérebro do atendente — Leve à Mesa

O que foi combinado com o Adriano e com o Vinicius para a Leve à Mesa, os erros que já aconteceram no atendente dela e
como cada regra é garantida. As regras do atendente que valem para qualquer cliente estão em [`sales.md`](sales.md); o
índice do cérebro está em [`README.md`](README.md).

**Como usar (obrigatório):**

1. Antes de mudar qualquer coisa no atendente, leia a seção do assunto e confira as outras regras do mesmo assunto.
2. Todo defeito achado em conversa real vira uma entrada aqui, com a data, um teste e, se a IA participa, um caso na bateria.
3. Uma regra só vale quando tem dono: **sistema** (código, sempre igual) ou **IA** (depende do modelo). Regra que precisa
   acontecer sempre não pode ficar com a IA.
4. `tests/brain.test.ts` confere este arquivo: toda entrada precisa de regra, origem, quem garante e um teste que existe;
   entrada garantida pela IA precisa de caso na bateria.

Formato de cada entrada: `Regra`, `Origem`, `Garante` (sistema ou IA), `Teste` (trecho do nome do teste), `Bateria` (id do caso).

## Princípios (lições que custaram caro)

### P1 — O que precisa acontecer sempre é feito por código
- Regra: textos fixos, botões, contas, contagens, horários e avisos obrigatórios saem do sistema. A IA só escreve o que é conversa livre.
- Origem: Adriano, 16/12 a 23/12/2026. Em 23/12 quatro defeitos seguidos tinham essa mesma causa.
- Garante: sistema
- Teste: `estados: os botões acompanham a pergunta mesmo quando a IA esquece de marcar o campo`

### P2 — Exceção inventada por mim não entra em regra do cliente
- Regra: quando o cliente diz "sempre", é sempre. Não acrescentar "exceto se acabou de ser dito" ou parecido sem perguntar.
- Origem: 23/12/2026, 17h43. O lembrete de nutricionista sumiu por causa de uma exceção ("não repetir em respostas seguidas") que ninguém pediu.
- Garante: sistema
- Teste: `conselho de emagrecer ou perder barriga: o sistema lembra que não substitui nutricionista sempre que o objetivo aparece`
- Bateria: `objetivo-seguido`

### P3 — Teste com IA simulada não prova o comportamento da IA
- Regra: os testes automáticos simulam a IA no pior caso; o que depende da IA de verdade só é provado na bateria ou em conversa real. Nunca dizer "pronto" sem dizer o que não foi verificado.
- Origem: Adriano, 22/12 e 23/12/2026 ("Deu a mesma resposta").
- Garante: IA
- Teste: `estados: quem chega pedindo um prato ou perguntando algo nunca recebe a pergunta do pedido antigo na frente`
- Bateria: `pendente-pedido-novo`

### P4 — Não publicar comportamento que ficou como pergunta em aberto
- Regra: se perguntei ao Adriano como algo deve funcionar, não publico uma das opções enquanto ele não responder.
- Origem: 23/12/2026, 16h59. A pergunta sobre o pedido antigo foi publicada na frente de qualquer mensagem sem a resposta dele.
- Garante: sistema
- Teste: `estados: quem chega pedindo um prato ou perguntando algo nunca recebe a pergunta do pedido antigo na frente`

### P5 — Antes de mudar uma regra, conferir as outras do mesmo assunto
- Regra: regra reescrita não pode perder condição da versão anterior nem contradizer outra regra.
- Origem: Adriano, 21/12/2026 (sábado às 18h aceito depois de eu reescrever as janelas e perder "dentro do horário do dia").
- Garante: sistema
- Teste: `regras do atendente não se contradizem: horários por dia, janelas e troca em pacote`

### P6 — Um conjunto de fatos, em um lugar só
- Regra: fatos e regras do cliente ficam em `wa_facts` (banco) com cópia idêntica no código; o cardápio vem do site e é a referência de pratos, códigos, preços e selos.
- Origem: Adriano, 19/12/2026 (pedido de "second brain"); Vinicius, 23/12/2026 ("os selos que estão no site estão valendo").
- Garante: sistema
- Teste: `regras do atendente: a cópia no código é igual ao que está no banco`

### P7 — Texto novo precisa passar pelos filtros de saída antes de publicar
- Regra: quando uma frase nova entra nas respostas (pedido do cliente ou troca de palavras), conferir se algum filtro de saída a corta. Em 23/12 a frase "não precisa digitar nenhum cupom" passou a ser cortada pelo filtro que tira oferta de cupom, e a resposta do desconto saiu sem os 10% e os 15% por um dia. Quem achou foi a bateria, não os testes: depois de mudar texto, rodar a bateria antes de liberar para clientes.
- Origem: bateria de 24/12/2026 (65 de 71).
- Garante: sistema
- Teste: `bateria de 24/12: desconto não perde os 10% e 15%; sábado, janelas e prato personalizado são ditos pelo sistema`
- Bateria: `desconto-15`

### P8 — Sem bateria verde, não libera para cliente
- Regra: a bateria é o único alarme para resposta da IA que piora. De 19/12 a 24/12 houve dezenas de publicações e nenhuma rodada; quando rodou, seis respostas que estavam certas em 19/12 tinham quebrado, duas por mudança minha. Desde 24/12 ela roda sozinha a cada publicação que mexe no atendente, e o atendente só é ligado para clientes (ou uma mudança só é dada como pronta) com a bateria inteira certa na versão que está no ar. Resposta que a bateria mostra instável passa para o sistema.
- Origem: Adriano, 24/12/2026.
- Garante: sistema
- Teste: `bateria automática: uma rodada por versão publicada, sem rodar na versão antiga e com limite por dia`

## Pedido e fechamento

### F1 — Pedido antigo só é lembrado para quem chega cumprimentando
- Regra: quem volta mais de 2 horas depois só com "oi" e tem carrinho montado ou pedido confirmado não enviado recebe a pergunta do sistema, com botões. Quem chega pedindo um prato ou perguntando algo é atendido no que pediu, e a IA nem recebe a informação do pedido antigo.
- Origem: Vinicius, 22/12/2026 (pergunta sem botão); Adriano, 23/12/2026, 16h59 e 17h05 ("Quero dois do c7").
- Garante: sistema
- Teste: `estados: quem chega pedindo um prato ou perguntando algo nunca recebe a pergunta do pedido antigo na frente`
- Bateria: `pendente-pedido-novo`

### F2 — "Começar outro" e "não vou fazer pedido agora" zeram tudo
- Regra: esvaziam o carrinho na hora e deixam de lado o pedido que não chegou à equipe; observação do pedido antigo não passa para o próximo.
- Origem: Vinicius, 22/12/2026.
- Garante: sistema
- Teste: `estados: 'começar outro' e 'não vou fazer pedido agora' sempre deixam o carrinho vazio e o pedido pendente de lado`

### F3 — "Mudar algo" pergunta o que mudar
- Regra: o sistema responde "O que você quer mudar?" com os botões Pratos, Endereço e Forma de pagamento. Vale também depois de confirmar, enquanto o pedido não foi enviado à equipe (o pedido é reaberto, não zerado).
- Origem: Adriano, 23/12/2026, 17h14.
- Garante: sistema
- Teste: `estados: 'Mudar algo' pergunta o que mudar (pratos, endereço ou pagamento), inclusive logo depois de confirmar`
- Bateria: `mudar-algo`

### F4 — Prato sempre com nome, nunca só o código
- Regra: todo prato que entra no pedido, muda de quantidade ou é citado pelo código sai com o nome e o código. Exceção (Adriano, 29/12/2026, F11): pedido que veio pronto da página do cardápio, em que o cliente acabou de escrever os nomes.
- Origem: Adriano, 23/12/2026, 17h25 ("anotei 2 do C7 de novo").
- Garante: sistema
- Teste: `pedido por código: a resposta sempre traz o nome do prato`
- Bateria: `codigo-nome`

### F5 — Depois de um toque em botão, o próximo passo é do sistema
- Regra: após Mesmo endereço, Outro endereço ou uma forma de pagamento, o sistema pede o que falta ou mostra o resumo com Confirmar pedido / Mudar algo. A pergunta "mesmo endereço?" mostra o endereço.
- Origem: Adriano, 23/12/2026.
- Garante: sistema
- Teste: `fechamento por botões: depois de um toque em pagamento ou endereço, o próximo passo é do sistema`
- Bateria: `fechamento-botoes`

### F6 — Pedido fechado não repete Pix nem botão de enviar
- Regra: pedido igual ao já fechado não gera novo Pix nem novo botão; pedido que mudou vai como "atualizado". Nos 30 minutos depois do botão de enviar, o atendente não cobra o envio.
- Origem: revisão de 22/12/2026.
- Garante: sistema
- Teste: `revisão 22/12: pedido já fechado e sem mudança não repete o Pix nem o botão de enviar; pedido que mudou vai atualizado`

### F7 — Falar com a equipe é uma mensagem só
- Regra: quando o cliente pede uma pessoa, sai só a mensagem com o botão "Falar com a equipe". Frase da IA que só anuncia o contato não vai separada.
- Origem: Adriano, 23/12/2026, 17h35.
- Garante: sistema
- Teste: `falar com a equipe: uma mensagem só, a do botão`
- Bateria: `humano-uma-mensagem`

### F8 — Valor do pedido: conta discriminada, sem cupom
- Regra: "qual o valor?" recebe a conta do sistema (itens, soma antes do desconto, desconto, entrega, total). O cupom PEDIDO1 não é oferecido sem o cliente pedir.
- Origem: Vinicius, 21/12/2026.
- Garante: sistema
- Teste: `horário pedido fora do horário do dia; janelas do dia; conta com a soma antes do desconto; 'nossa equipe' (Vinicius, 21/12)`
- Bateria: `valor-pedido`

### F9 — Mensagens em sequência viram uma resposta
- Regra: mensagens mandadas em rajada são respondidas juntas; "pare" nunca é engolido pela junção.
- Origem: Vinicius, 21/12/2026; revisão de 22/12/2026.
- Garante: sistema
- Teste: `revisão 22/12 (4ª): mensagens entregues juntas, 'pare' seguido de outra mensagem, pergunta de preço de prato, palavra 'definir'`

### F10 — Ao confirmar, só a mensagem do botão de enviar; nada de "Pedido confirmado" antes
- Regra: quando o pedido fecha (toque em "Confirmar pedido" ou confirmação escrita), o atendente não manda "Pedido confirmado!" nem outra frase que dê o pedido como confirmado, fechado, anotado ou concluído. Vai a mensagem do botão "Enviar pedido": "Falta só um passo para concluir o pedido: toque no botão abaixo e envie pra gente. 👇 Depois a gente confirma o dia da entrega com você." Se a resposta da IA tiver outra coisa além da frase de confirmação (um aviso do sistema, por exemplo), só essa parte vai antes. O Pix, quando é a forma de pagamento, continua indo antes do botão. Sem citar a equipe (N10). Só Leve à Mesa; os outros clientes mantêm o texto anterior. Onde: `src/server/wa-agent.ts` (`withoutConfirmedClaim`, `FIXED.orderLinkOnly`, `handOff`).
- Origem: Adriano, 29/12/2026, 11h32 ("qnd vc responde pedido confirmado e soh depois manda outra msg parece que ja foi feito td. o cara provavelmente vai fechar a conversa sem a ultima acao. talvez soh essa msg: toque no botão abaixo e envie o pedido pra nossa equipe"). O "pra nossa equipe" da sugestão virou "pra gente" por causa do pedido do Vinicius de 28/12 (tirar "nossa equipe" de tudo).
- Garante: sistema
- Teste: `Adriano 29/12: ao confirmar, não sai 'Pedido confirmado' antes do botão; vai a mensagem do botão pedindo para enviar`
- Bateria: `fechamento-um-passo`

### F11 — Pedido da página do cardápio: não repete o que anotou, só pergunta do endereço
- Regra: quando a mensagem é o pedido pronto da página ("Quero fazer este pedido pelo cardápio…") e o cliente tem endereço do último pedido, a resposta é escrita pelo sistema: "Posso entregar no mesmo endereço do último pedido?", o endereço e os botões Mesmo endereço / Outro endereço. Sem "Anotei…" e sem perguntar do pagamento junto (o pagamento é o passo seguinte, F5). Só vale quando o carrinho ficou igual à lista enviada (mesmas linhas e unidades); se faltou algum prato, vai o que a IA escreveu, que é onde ela avisa. Para quem não tem último pedido, a instrução da IA diz para não repetir a lista (depende da IA). Onde: `src/server/wa-agent.ts` (`menuOrderMatches`, `SAME_ADDRESS_ASK`).
- Origem: Adriano, 29/12/2026, 11h35, com print ("o cara acabou de fazer o pedido, não precisa repetir para ele de novo o que você anotou. Só pergunta se confirma o mesmo endereço ou não").
- Garante: sistema
- Teste: `fechamento com botões: pagamento, mesmo endereço e confirmar (resumo só uma vez); toque em Confirmar fecha sem IA`
- Bateria: `cardapio-mesmo-endereco`

## Cardápio, pratos e sugestões

### C1 — O site é a referência do cardápio
- Regra: pratos, códigos, preços e selos vêm do site, lidos uma vez por dia às 6h (ou na hora, por `/api/widget/refresh`). Em 23/12/2026 o Vinicius igualou os códigos do site aos do PDF (C2 a C13, P2 a P7, F4 a F13, V2 a V8, S1 a S6). Prato do PDF que não está no site não é vendido.
- Origem: Vinicius, 22 e 23/12/2026.
- Garante: sistema
- Teste: `contagem do cardápio é do sistema e não mistura pacote com prato; código real que começa com P é respeitado (Vinicius, 22/12)`
- Bateria: `quantos-low-carb`

### C2 — Lembrete de nutricionista em toda sugestão para objetivo
- Regra: toda resposta que sugere pratos para um objetivo de corpo ou saúde leva o lembrete, sem exceção, mesmo em respostas seguidas. Resposta que não sugere prato (anotar item, toque em botão) não leva. A abertura é neutra ("Para esse objetivo, sugiro estes pratos"), sem orientar.
- Origem: Adriano, 20/12/2026 e 23/12/2026 (17h14: lembrete sem sugestão; 17h43: sugestão sem lembrete).
- Garante: sistema
- Teste: `conselho de emagrecer ou perder barriga: o sistema lembra que não substitui nutricionista sempre que o objetivo aparece`
- Bateria: `objetivo-seguido`

### C3 — Congelado é o padrão; prato quente é com a equipe
- Regra: o atendente vende só congelados, com entrega em até 2 dias úteis. Prato pronto para hoje: explica em uma frase e passa o contato da equipe, dentro do horário; fora do horário, diz que está fechado. Na página de cardápio o atalho para a equipe diz "🔥 Quer fazer seu pedido e receber AGORA? →" e abre o WhatsApp principal com "Olá! Gostaria de fazer um pedido para agora!".
- Origem: Adriano e Vinicius, 20 e 21/12/2026; texto do atalho: Vinicius, 23/12/2026. Bateria de 28/12/2026 (versão e6d7984, 71 de 74): a IA explicou os congelados e não ofereceu o contato; passou para o código. Dentro do horário a resposta inteira é do sistema ("Prato pronto para agora eu não vendo por aqui: aqui são só os congelados, com entrega em até 2 dias úteis." e o botão), porque a IA escreveu "Temos sim, mas… Quer que eu faça isso?" (Adriano, 28/12/2026: "Sim"); fora do horário o aviso de fechado é do sistema e a explicação é da IA. Em 29/12/2026, 19h44, com print de conversa real, o Adriano pediu: "consumo imediato" em vez de "prato pronto", sem "falar com a gente" ("ele já está falando com a gente") e sem "esse texto gigante". Dentro do horário passou a ser uma mensagem só, a do botão: "Por aqui são só os pratos congelados. Para pratos de consumo imediato, o atendimento é pelo nosso WhatsApp principal: é só tocar no botão abaixo. 👇", botão "WhatsApp principal" (só neste caso; o pedido de falar com uma pessoa continua "Falar com a gente", F7). Ele sugeriu "entrar em contato com a equipe"; ficou "WhatsApp principal" por causa do N10 (Vinicius, 28/12: não citar a equipe). O prazo de 2 dias úteis saiu desta mensagem para ela ficar curta. O aviso de fora do horário virou "Para pratos de consumo imediato, agora estamos fora do horário de atendimento."; a explicação fora do horário ainda é da IA e pode dizer "prato pronto".
- Garante: sistema
- Teste: `bateria de 28/12 (71 de 74): prato pronto dentro do horário leva o contato pelo sistema; fim de semana diz 'área reduzida'`
- Bateria: `prato-pronto`

### C4 — Pacotes: 10 refeições são 2 de cada um dos 5 pratos
- Regra: sugestão em blocos, com total de refeições primeiro, composição explícita, preço por refeição e desconto; botões Quero 10 / Quero 15 / Montar meu pedido, enviados depois do carrossel. Depois de "São 5 pratos diferentes:" vêm direto os pacotes: a frase "Você pode escolher individualmente ou aproveitar os descontos dos pacotes" saiu, porque o botão de montar o pedido já diz isso.
- Origem: Adriano, brief de 20/12/2026; Vinicius, 23/12/2026.
- Garante: sistema
- Teste: `pacote montado oferece também 15 pratos; a fala da marca não usa gênero`
- Bateria: `pacotes`

### C5 — Contaminação cruzada vale para a conversa toda
- Regra: quem diz que é celíaco ou pergunta por sem glúten/lactose recebe o aviso de contaminação cruzada, inclusive quando o pedido de sugestão vem na mensagem seguinte.
- Origem: revisão de 22/12/2026.
- Garante: sistema
- Teste: `revisão 22/12: avisos valem para a sequência toda; horário sem entrega não é confirmado nem anotado`
- Bateria: `sequencia-celiaca`

## Regras comerciais (o que a Leve à Mesa vende e como cobra)

### N1 — Desconto por quantidade é automático
- Regra: 10 a 14 pratos, 10%; 15 ou mais, 15%, sem código (é o que os cupons PACOTE10 e PACOTE15 davam). Um pacote pronto conta como 10 pratos. Os descontos não somam: 15% é o máximo.
- Origem: Adriano, 16/12/2026; conferido com o PDF do cardápio em 22/12/2026.
- Garante: sistema
- Teste: `revisão 22/12: a página de cardápio e o atendente usam a mesma regra de desconto e chegam ao mesmo total`
- Bateria: `desconto`

### N2 — Cupom PEDIDO1 só para primeira compra e só se o cliente pedir
- Regra: 15% na primeira compra; o atendente não oferece por conta própria. Quando o cliente pede, anota "cupom PEDIDO1" nas observações e a equipe confere e aplica. Número que já fez pedido por aqui não pode usar.
- Origem: Vinicius, 19/12/2026 e 21/12/2026.
- Garante: sistema
- Teste: `Pix que não vai na hora é explicado; cupom de primeira compra não vale para quem já pediu`
- Bateria: `cupom-repetido`

### N3 — Entrega grátis a partir de R$ 200 e pedido mínimo de R$ 35
- Regra: entrega grátis a partir de R$ 200 só até 10 km; pedido mínimo de R$ 35. De 10 a 20 km não há taxa, mas o mínimo é R$ 300. Fim de semana: área de entrega reduzida (até 10 km), dito ao cliente sem citar a distância.
- Origem: Vinicius, 16/12/2026, 18/12/2026 e 19/12/2026.
- Garante: sistema
- Teste: `de 10 a 20 km: sem taxa e pedido mínimo de R$ 300; acima de 20 km a equipe decide`
- Bateria: `minimo`

### N4 — Pix automático só em um caso
- Regra: o código Pix (chave CNPJ da loja, com o valor) é enviado sozinho só quando o pagamento é Pix, a entrega é grátis e não há cupom. Nos outros casos o atendente explica por que o Pix não vai na hora e a equipe envia.
- Origem: Vinicius, 16/12/2026.
- Garante: sistema
- Teste: `pix automático: só com Pix, entrega grátis, sem cupom e na Leve à Mesa`

### N5 — Formas de pagamento
- Regra: Pix, link de pagamento (a equipe envia o link) ou na entrega (cartão na maquininha). Todos os vales-refeição e alimentação são aceitos, de qualquer bandeira, na entrega: Alelo, Sodexo/Pluxee, VR, Ticket, Green Card, Ben, ValeCard e também as bandeiras novas (iFood Benefícios, Swile, Caju, Flash), que passam na maquininha como crédito. O atendente nunca diz que não aceita um vale: quando o cliente pergunta por uma bandeira, o sistema responde "Aceitamos sim!…" e tira a frase de negativa da IA. Leva troco; o atendente sugere receber o troco por Pix (o sistema acrescenta a sugestão quando a IA esquece).
- Origem: Vinicius, 19/12/2026; bateria de 24/12/2026; Vinicius, 28/12/2026 (o atendente respondeu "Não temos essa opção" para o vale do iFood: "o ifood tem um vale refeicao dele… surgiram umas bandeiras novas… swile, caju… tudo isso entra como credito mas sao vistos como vale alimentação").
- Garante: sistema
- Teste: `Vinicius 28/12: vale do iFood, Swile e Caju são aceitos; a negativa da IA sai e o sistema responde`
- Bateria: `green-card`, `vale-ifood`, `vale-swile-caju`
- Nota: na bateria de 28/12 (versão 948a85e, 72 de 73) o caso `vale-swile-caju` falhou com a resposta certa ("Pode, sim! Aceitamos todos os vales… incluindo Swile e Caju"), porque a expectativa exigia as palavras "aceitamos sim". A expectativa foi corrigida; a resposta não precisou mudar.

### N6 — Pratos personalizados e sem troca de ingrediente
- Regra: pratos personalizados existem: o cliente envia o plano alimentar à equipe, que retorna em até 24 horas. Nos pratos do cardápio não há troca de ingrediente. Quando o cliente pergunta por prato personalizado ou pela dieta da nutricionista, o sistema garante a frase do plano alimentar e não põe o lembrete de nutricionista (não é sugestão do atendente).
- Origem: Vinicius, 16/12/2026; bateria de 24/12/2026.
- Garante: sistema
- Teste: `bateria de 24/12: desconto não perde os 10% e 15%; sábado, janelas e prato personalizado são ditos pelo sistema`
- Bateria: `personalizado`

### N7 — "O de sempre" só para pedido que chegou à equipe
- Regra: cliente que volta recebe a oferta de repetir o último pedido, com botões. Pedido montado que nunca foi enviado à equipe não é "o de sempre".
- Origem: Vinicius, 19/12/2026.
- Garante: sistema
- Teste: `estados: os botões acompanham a pergunta mesmo quando a IA esquece de marcar o campo`
- Bateria: `de-sempre`

### N8 — Troca de prato em pacote
- Regra: dá para trocar prato de um pacote; a diferença de preço entra com os mesmos 10% ("os pacotes são a soma de 10 pratos com 10% de desconto"). O recálculo automático ainda depende de o Vinicius mandar a composição de cada pacote.
- Origem: Vinicius, 21/12/2026 e 22/12/2026.
- Garante: IA
- Teste: `regras do atendente não se contradizem: horários por dia, janelas e troca em pacote`
- Bateria: `troca-pacote`

### N9 — Aberto para qualquer número
- Regra: desde 28/12/2026, 13h40, o atendente responde a qualquer número que escrever para o número dele (modo "live"). Os 4 números de teste continuam cadastrados, sem efeito. Para voltar ao teste ou desligar, mudar o modo em `wa_agent_settings` (test ou off). O número é o atual do atendente, que ninguém tem: o Vinicius distribui para amigos e alguns clientes; o número definitivo segue em aberto.
- Origem: Adriano, 22/12/2026 (modo teste); Vinicius, 28/12/2026 ("eu sugiro abrir o numero pra todo mundo. ninguem tem o numero mesmo") e Adriano, 28/12/2026 ("Sim").
- Garante: sistema
- Teste: `modo: números de teste válidos e obrigatórios no modo teste`

## Entrega

### E1 — Horário de cada dia manda nas janelas
- Regra: segunda a quinta 9h às 22h; sexta 9h às 17h; sábado e domingo 11h às 17h. As janelas oferecidas são cortadas pelo horário do dia; horário fora não é confirmado nem anotado.
- Origem: Vinicius, 21/12/2026 (sábado às 18h foi aceito por engano).
- Garante: sistema
- Teste: `revisão 22/12 (4ª): hora com minutos, fim do horário e mais de um dia na frase`
- Bateria: `sabado-18h`

### E2 — Área: Rio e Niterói; Baixada caso a caso; CEP desconhecido vai para a equipe
- Regra: entrega na cidade do Rio e em Niterói (Niterói com a equipe). Baixada Fluminense: não diz que entrega nem que não entrega, a equipe confirma. CEP não localizado: a equipe confirma.
- Origem: Vinicius, 22/12/2026.
- Garante: sistema
- Teste: `fora é o que está fora do que o site publica: município decide, não a distância nem um retângulo no mapa`
- Bateria: `area-baixada`

### E3 — Taxa e mínimo por distância
- Regra: até 6 km R$ 6,90; de 6 a 10 km R$ 9,90; de 10 a 20 km sem taxa e pedido mínimo de R$ 300; acima de 20 km a equipe decide.
- Origem: Vinicius, 19 e 20/12/2026.
- Garante: sistema
- Teste: `de 10 a 20 km: sem taxa e pedido mínimo de R$ 300; acima de 20 km a equipe decide`
- Bateria: `taxa`

### E5 — Horário do dia e janelas são ditos pelo sistema
- Regra: pergunta sobre entrega em um dia da semana ou no fim de semana, sem hora, recebe do sistema o horário daquele dia ("Aos sábados as entregas vão das 11h às 17h, com área de entrega reduzida.") quando a resposta da IA não traz. Pergunta sobre que horários dá para escolher recebe as quatro janelas. Se a IA devolver resposta vazia e o sistema tiver o que dizer, vai só o aviso do sistema, sem "Pode me contar um pouco mais?". Pedido de horário exato ("exatamente às 14h30") recebe do sistema "eu vejo com a nossa equipe a melhor maneira de atender". Pergunta sobre pacotes recebe do sistema a lista dos pacotes prontos com o preço de cada um, quando a resposta não traz preço.
- Origem: baterias de 24/12/2026 (18h51 e a primeira automática, 21h34).
- Garante: sistema
- Teste: `bateria de 24/12: desconto não perde os 10% e 15%; sábado, janelas e prato personalizado são ditos pelo sistema`
- Bateria: `sabado`

### E6 — Rua não é bairro nem cidade
- Regra: nome de lugar sem a palavra "rua" (ou avenida, travessa, estrada…) nunca é resolvido para uma rua de mesmo nome. "Itaipava" é a cidade, fora da área, não a Rua Itaipava do Rio. Mensagem que é só um CEP é conferida pelo sistema mesmo que a IA não peça (na bateria ela respondeu "posso ajudar com mais alguma coisa?" a um CEP).
- Origem: baterias de 24/12/2026.
- Garante: sistema
- Teste: `bateria de 24/12: 'Itaipava' é a cidade, não a Rua Itaipava do Rio`
- Bateria: `area-outra-cidade`

### E4 — A distância até a cozinha não é dita ao cliente
- Regra: as respostas de entrega dizem a taxa e o pedido mínimo, nunca os quilômetros até a cozinha nem "em linha reta" ("essa informação eu não daria"). Vale para a resposta de "vocês entregam em…?", para o aviso de pedido mínimo e para a linha de entrega do resumo. A resposta começa com "Entregamos sim em …!". A mensagem que vai para a equipe continua com a distância, porque é a equipe que usa.
- Origem: Vinicius, 23/12/2026.
- Garante: sistema
- Teste: `jeito de falar do Vinicius (23/12): trocas fixas no texto e resposta de entrega sem a distância`
- Bateria: `amanha-cep`

## Tom

### T1 — Sem citar a equipe, sem gênero, uma intenção por mensagem
- Regra: o atendente não cita "a equipe" nem "nossa equipe" em nada do que diz ao cliente (ver T4, que substitui o "sempre nossa equipe" de 21/12/2026); fala sem gênero ("obrigado/a" não); responde o que foi perguntado e para.
- Origem: Vinicius, 21/12/2026 e 28/12/2026; Adriano, 19/12/2026.
- Garante: sistema
- Teste: `Vinicius 28/12: 'nossa equipe' sai de tudo o que o atendente diz; o que a equipe faria vira primeira pessoa`
- Bateria: `nossa-equipe`

### T2 — Jeito de falar pedido pelo Vinicius
- Regra: "não precisa digitar nenhum cupom" no lugar de "sem código"; "está na nossa área de atendimento" no lugar de "entra na área"; "Agradeço pelo retorno" ao receber o CEP; "É só me passar os códigos ou nomes dos pratos que você deseja". O sistema troca essas expressões no texto que sai, além de a IA ser instruída.
- Origem: Vinicius, 23/12/2026.
- Garante: sistema
- Teste: `jeito de falar do Vinicius (23/12): trocas fixas no texto e resposta de entrega sem a distância`
- Bateria: `jeito-de-falar`

### T3 — Saudação fixa com o botão do cardápio
- Regra: quem só cumprimenta ("oi", "bom dia"), sem pedido montado, sem pedido anterior e fora de uma conversa em andamento (primeira mensagem ou mais de 2 horas parado), recebe do sistema, com o botão "Ver cardápio": "Bom dia, <nome>! Que bom ter você por aqui 😊" e, na linha de baixo, "Você gostaria de fazer seu pedido? É só clicar no botão abaixo para ver o nosso cardápio ou, se preferir, me envie os nomes ou códigos dos pratos que eu tiro o seu pedido agora mesmo!". O cumprimento repete o do cliente (bom dia, boa tarde, boa noite) ou segue o horário de Brasília. Quem tem pedido montado ou pedido não enviado continua recebendo as perguntas de F1; quem já pediu antes continua com a oferta de repetir (N7); quem chega pedindo ou perguntando não recebe a saudação. Isso também vale para o texto da IA: em 28/12/2026, "oi vcs entregam na barra?" recebeu o convite inteiro antes da resposta; o sistema passou a tirar o convite da resposta de quem chegou perguntando ou pedindo.
- Origem: Vinicius, 28/12/2026 (texto dele, no lugar de "Quer abrir o cardápio com fotos no botão ou me mandar o código ou o nome dos pratos que você deseja?").
- Garante: sistema
- Teste: `Vinicius 28/12: saudação fixa com o botão do cardápio para quem só cumprimenta, sem depender da IA`
- Bateria: `saudacao`

### T4 — "Nossa equipe" fora de tudo: o atendente fala na primeira pessoa
- Regra: nada do que vai para o cliente cita a equipe. O que a equipe faria é dito na primeira pessoa ("eu verifico a possibilidade de entregar ainda hoje", "eu confirmo a entrega", "eu envio o link", "eu vejo a melhor maneira de atender"); o contato humano vira "falar com a gente" e "o nosso contato"; o pedido "chega para a gente". Toda promessa diz por onde a resposta chega, "pelo nosso WhatsApp principal" ("eu envio o link pelo nosso WhatsApp principal", "eu confirmo pelo nosso WhatsApp principal se dá para entregar", "eu verifico a possibilidade de entregar ainda hoje e te respondo pelo nosso WhatsApp principal"), porque quem responde é uma pessoa no outro número, depois que o cliente toca no botão; sem isso o cliente ficaria esperando o atendente voltar (Adriano, 28/12/2026: "Prefiro"). Por dentro nada muda: o atendente continua passando para uma pessoa quando precisa. Um filtro único no envio (`noTeam`) faz a troca em todo texto, fixo ou da IA; os textos fixos foram reescritos; a IA é instruída. Erro de serviço: "Vou conferir isso e já te respondo por aqui, só um instante. 🙏". Os botões são "Enviar pedido" e "Falar com a gente" (Adriano, 28/12/2026: "Sim"); pedido enviado com o rótulo antigo, "Enviar para a equipe", continua reconhecido.
- Origem: Vinicius, 28/12/2026 ("acho que pode tirar nossa equipe desse texto"; "da pra tirar de tudo na verdade. ele joga pra gente mas nao precisa falar pro cliente"; e, perguntado se valia para tudo: "eu quis dizer tirar o nossa equipe de tudo. ele pode dizer que ele vai conferir e na verdade joga pra algum humano responder").
- Garante: sistema
- Teste: `Vinicius 28/12: 'nossa equipe' sai de tudo o que o atendente diz; o que a equipe faria vira primeira pessoa`
- Bateria: `entrega-hoje`, `hora-exata`, `nossa-equipe`, `area-longe`

### E7 — Com o CEP informado, só número e complemento
- Regra: depois que o cliente informa o CEP (nesta mensagem ou nas últimas), o atendente não pede rua nem bairro de novo: pede só o número e o complemento. O sistema troca "endereço completo com rua, número, complemento e bairro" por "o número e o complemento" no texto que sai, e a IA é instruída. Quando o CEP vem no meio de uma mensagem, o sistema busca a rua e o bairro e diz ao cliente: "Pelo CEP, o endereço é *<rua, bairro, cidade>*. Se não for esse, é só me avisar." (quando a mensagem é só o CEP, a resposta do sistema sobre a entrega já traz a rua). Não vale quando o sistema não conseguiu localizar o CEP nem quando o CEP não tem rua: aí o endereço completo continua sendo pedido.
- Origem: Vinicius, 28/12/2026 ("o cliente ja passou o cep, em tese ja temos o bairro e rua"); Adriano, 28/12/2026 ("Sim, pode fazer", sobre repetir a rua e o bairro achados).
- Garante: sistema
- Teste: `Vinicius 28/12: com o CEP já informado, o atendente pede só número e complemento`
- Bateria: `cep-so-numero`

### T5 — Nome certo, um agradecimento, uma saudação por conversa
- Regra: o atendente só chama o cliente por um nome que ele conhece (o do WhatsApp, o do pedido atual ou o do último pedido); um nome que a IA tire de um trecho de endereço é descartado, no texto e no pedido. Cada resposta tem no máximo um agradecimento. Saudação ("Boa tarde!") e "Que bom ter você por aqui" saem uma vez por conversa: se o atendente ou o sistema já falou nas últimas 3 horas, o sistema tira a repetição do texto da IA. Depois de horas sem conversa, cumprimentar de novo é normal. Vale com a ficha de voz ligada ou desligada.
- Origem: Adriano, 28/12/2026, com dois prints de clientes reais: para o endereço "Lucio costa 5750, 902, Barra da tijuca" o atendente respondeu "Agradeço pelo endereço, Lucio! Agradeço por me passar tudo certinho."; e, logo depois da saudação do sistema, respondeu de novo "Boa tarde! Que bom ter você por aqui 😊". Causa do segundo: a IA não vê as mensagens escritas pelo sistema e achava que era o primeiro contato.
- Garante: sistema
- Teste: `conversas reais de 28/12: nome da rua não vira nome do cliente, um agradecimento só e saudação uma vez por conversa`
- Bateria: `nome-endereco`, `saudacao-uma-vez`

### N10 — Frase que anuncia pratos sempre vem com os pratos
- Regra: quando a resposta da IA anuncia pratos ("sugiro estes pratos low carb:", "confira as opções abaixo") e ela não indicou nenhum, o sistema escolhe até 5 pratos do cardápio pelo que o cliente pediu (low carb, vegetariano, vegano, sem glúten, sem lactose; sem marcação, os primeiros pratos avulsos com foto) e manda as fotos com preço. Pacotes não entram nessa escolha.
- Origem: bateria de 28/12/2026 (versão fc5b43e, 75 de 76): em "quero emagrecer, o que você me indica?" a IA escreveu "sugiro estes pratos low carb:" e não mandou nenhum.
- Garante: sistema
- Teste: `bateria de 28/12, caso 'objetivo': frase que anuncia pratos nunca fica sem os pratos`
- Bateria: `objetivo`

### E8 — CEP: o serviço de CEP é tentado duas vezes e a falha fica registrada
- Regra: a consulta do CEP (ViaCEP) é tentada duas vezes antes de responder "Não consegui consultar a distância agora", e o motivo de cada falha fica nos registros da Vercel (`[geocode] viacep`). CEP que não existe não é tentado de novo. A resposta ao cliente não muda. Onde: `src/server/geocode.ts` (`cepAddress`).
- Origem: bateria de 29/12/2026, 9h, versão 6784fc5 (73 de 76): os três casos de CEP responderam "Não consegui consultar a distância agora", os mesmos da noite de 28/12, desta vez sem baterias seguidas antes (a última tinha sido 11 horas antes). Bairro e rua (Nominatim) responderam certo; falhou o ViaCEP, e o Google recusa a chave (`REQUEST_DENIED`, sem pagamento), então não havia reserva.
- Garante: sistema
- Teste: `CEP: o ViaCEP que falha numa chamada e responde na seguinte ainda dá o endereço (bateria de 29/12/2026)`
- Bateria: `area-cep`, `cep-so-numero`, `amanha-cep`
- Não resolvido: se o ViaCEP estiver fora de verdade (ou recusando os endereços da Vercel), o cliente que manda CEP continua recebendo "Não consegui consultar…" e vai para o WhatsApp principal. A saída definitiva é o Google Maps com pagamento ativo (`forma.md`, Em aberto).

## Em aberto

- Rascunho curto no pedido vindo do cardápio (só códigos) e resposta só com o resumo: aguardando o Adriano (23/12/2026).
- Porções, lanches, sobremesas e bebidas: o Vinicius quer vender, mas vai reformular a lista antes (23/12/2026).
- Filé mignon suíno com couve-flor (C8): o Vinicius disse que sai do cardápio; ainda está no site (23/12/2026).
- Cardápio personalizado (mínimo de 20 refeições, 5 dias úteis), taxa de 5% em link de pagamento e boleto só pelo site: estão no PDF e não nas regras; falta confirmar com o Vinicius.
- Composição dos pacotes para recalcular troca de prato; base de clientes para o cupom PEDIDO1; número definitivo do atendente.
- Integração com o Consumer: fora da V1 (Adriano, 22/12/2026).
- Respostas sobre pedido mínimo ainda citam "até 10 km" e "de 10 a 20 km" (é a regra, não a distância do cliente): confirmar com o Vinicius se também quer tirar.
- Frase própria da IA que prometa algo sem citar a equipe ("eu confirmo e te aviso") não passa pelo filtro: o filtro acrescenta "pelo nosso WhatsApp principal" só onde a equipe era citada e na frase da entrega para hoje; a IA é instruída a dizer o canal.
