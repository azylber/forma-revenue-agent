# Ivo (rights.) — proteção de marca

## Princípios

### R1 — O Ivo sugere; uma pessoa decide
- Regra: nada é enviado, denunciado ou submetido pelo sistema. As notificações são rascunhos que uma pessoa edita e aprova; um rascunho precisa ser aprovado antes de poder ser marcado como enviado. Semelhança visual não é infração.
- Origem: Adriano, briefs de 28/11/2026 e do Rights V2 (16/12/2026).
- Onde: `src/server/rights/draft.ts`

### R2 — Três coisas separadas: semelhança, risco e confirmação
- Regra: a correspondência visual (o que a comparação de imagens diz), a pontuação de risco (prioridade, de 0 a 100) e a confirmação (decisão de uma pessoa) nunca se misturam. A pontuação ordena a fila; não é probabilidade e não confirma infração. A distância do PDQ não é apresentada como confiança estatística.
- Origem: Adriano, brief do Rights V2 (16/12/2026).
- Onde: `src/rights/risk.ts`
- Teste: `pontuação: idêntica 50, perceptual 35, nunca as duas; contexto só soma com correspondência visual`

### R3 — Nada estimado, nada fictício
- Regra: relatórios e painéis usam só os registros da própria empresa: sem receita perdida ou recuperada estimada, sem projeções. Busca que falhou é erro, nunca "zero infrações". Semana sem varredura é dita como tal.
- Origem: Adriano, brief do Rights V2 (16/12/2026).
- Onde: `src/agents/rights-weekly.ts`
- Teste: `semana sem varredura é dita como tal, não como 'zero infrações'`

### R4 — Só fontes autorizadas
- Regra: descoberta por APIs oficiais (Google Cloud Vision, API do Mercado Livre) e, opcionalmente, Apify e busca na web; cada provedor fica desligado até a credencial existir. Leitura de páginas públicas sem navegador: sem login, sem burlar CAPTCHA, respeitando o robots.txt, só https e nunca endereços privados.
- Origem: código, publicado em 30/11/2026.
- Onde: `src/server/rights/web.ts`, `src/server/agents/providers.ts`

## Detecção

### R5 — Catálogo vem do site oficial da marca
- Regra: o catálogo é importado da loja pública da marca (Shopify, WooCommerce, mapa do site ou a própria página). A página "Minha marca" é a entrada única: site, referências em lote, logotipos, acervo e varredura; mostra quantos produtos vieram do site, permite importar o que falta e avisa, com o motivo, quando o site não entrega nenhum produto.
- Origem: Adriano, 18/12/2026.
- Onde: `src/server/rights/catalog.ts`

### R6 — Impressão digital da imagem (PDQ)
- Regra: a comparação usa o PDQ, calculado no navegador; distância até 31 é correspondência; as imagens do acervo guardam as 8 variações espelhadas e giradas. Imagem mais próxima do catálogo só vale como "original" quando a impressão digital bate.
- Origem: código, publicado em 28/11/2026 e 17/12/2026.
- Onde: `src/rights/pdq.ts`
- Teste: `near-copies stay within the match threshold (≤ 31)`

### R7 — Semelhança mínima em porcentagem, por marca
- Regra: o corte de semelhança vai de 60% a 100%, definido por marca e ajustável na fila e nos resultados de Descobrir. Imagem só parecida e sem medida some quando o corte sobe acima do mínimo; correspondência parcial do buscador segue o mesmo corte. "Mostrar" deixa ver o que ficou abaixo do corte sem mudar o corte; a tela diz "mostrando também N abaixo do corte", e mexer no controle volta a esconder (em 23/12/2026 a fila em 98% mostrava um resultado de 63% porque o "Mostrar" tinha ficado ligado).
- Origem: Adriano, 18/12/2026 e 23/12/2026.
- Onde: `src/ui/agents/rights-review.tsx`, `supabase/migrations/20261218000004_rights_min_similarity.sql`

### R8 — Rigor por marca e por busca
- Regra: cada marca escolhe "só cópias" ou "também as parecidas"; a tela mostra a contagem do que ficou de fora.
- Origem: Adriano, 18/12/2026.
- Onde: `src/server/rights/scan.ts`, `supabase/migrations/20261218000003_rights_match_scope.sql`

### R9 — Site clonado exige dois sinais independentes
- Regra: uma página só é chamada de possível clone com pelo menos dois sinais independentes. Domínio parecido sozinho, ou loja feita no mesmo modelo sozinha, nunca basta. O site da própria marca nunca é clone; revendedor que só cita a marca também não.
- Origem: código, publicado em 16/12/2026.
- Onde: `src/rights/clone.ts`
- Teste: `mesmo template ou domínio parecido, sozinhos, não são clone`

### R10 — Autorizados com escopo estreito
- Regra: autorizar um vendedor em um marketplace não libera o marketplace inteiro. Achado em domínio ou vendedor autorizado é marcado como autorizado, com o motivo, e pode ser reaberto por uma pessoa.
- Origem: código, publicado em 16/12/2026.
- Onde: `src/rights/allow.ts`
- Teste: `autorizados: um vendedor no marketplace não libera o marketplace inteiro`

### R11 — Tipo de violação é sugestão
- Regra: o sistema sugere o tipo (imagem copiada, suspeita de falsificação, cópia de produto, uso indevido da marca, vendedor possivelmente não autorizado ou "não está claro") a partir de sinais observáveis. O domínio da própria marca nunca é sinalizado. Uma pessoa confirma o tipo.
- Origem: código, publicado em 30/11/2026.
- Onde: `src/rights/classify.ts`
- Teste: `classify: the brand's own domain is never flagged`

## Fila de revisão e evidências

### R12 — Fila agrupada e ordenada
- Regra: o mesmo arquivo de imagem em várias páginas é um grupo só; a ordem é nível, força do sinal, repetições e depois o mais novo. Uma correspondência exata nunca é recomendada para confirmação sem as duas imagens. A decisão cobre o grupo inteiro só quando é um único site.
- Origem: código, publicado em 16/12/2026.
- Onde: `src/agents/rights-queue.ts`
- Teste: `an exact match is never recommended for confirmation without both images`

### R13 — Análise simplificada
- Regra: a tela de análise tem três decisões, cabeçalho com o nível de correspondência, o que o Ivo encontrou, a recomendação, detalhes técnicos recolhidos e desfazer. Aviso de "site não verificado" ao lado do link.
- Origem: Adriano, 16/12/2026 e 18/12/2026.
- Onde: `src/ui/agents/rights-review.tsx`

### R14 — Evidência incompleta é dita como incompleta
- Regra: ocorrência sem a imagem original aparece como evidência incompleta; nada é inventado. A imagem achada é preservada em cópia privada, com SHA-256 e hora da captura; a evidência não pode ser editada depois.
- Origem: código, publicado em 16/12/2026.
- Onde: `src/agents/rights-evidence.ts`, `src/server/rights/preserve.ts`
- Teste: `ocorrência sem imagem original: evidência incompleta, nada é inventado`

### R15 — Miniaturas
- Regra: post sem imagem ganha miniatura pelo oEmbed oficial do YouTube e do TikTok ou pela imagem de prévia da página (respeitando o robots.txt), com cópia privada porque os links expiram. Instagram e Facebook ficam "sem prévia". "Abrir página" e "Abrir imagem" são links separados; a capa do post é marcada como capa e nunca tratada como a imagem copiada.
- Origem: Adriano, 16/12/2026.
- Onde: `src/server/rights/thumb.ts`
- Teste: `thumb: Instagram and Facebook have no public preview and are not fetched`

## Custo e rotina

### R16 — Limite de gasto por empresa
- Regra: orçamento mensal por empresa (padrão US$ 30), conferido antes de cada chamada paga; resultados em cache por 7 dias para não pagar duas vezes pela mesma imagem; cada rodada registra o custo e se foi medido ou estimado.
- Origem: código, publicado em 30/11/2026.
- Onde: `src/server/rights/scan.ts`

### R17 — Varredura semanal
- Regra: a rotina roda todo dia às 7h UTC e cada empresa varre no seu dia da semana (padrão 20 imagens), continuando nos dias seguintes se o tempo cortar. Prioridade: produtos de prioridade alta, depois os ligados a reincidentes, depois os menos varridos.
- Origem: código, publicado em 30/11/2026.
- Onde: `src/server/rights/cron.ts`

### R18 — Relatório semanal e painel da agência
- Regra: relatório semanal no painel, com gráficos de detecção; no Control há o painel da agência e a troca rápida de cliente dentro do Ivo.
- Origem: Adriano, 17/12/2026 e 18/12/2026.
- Onde: `src/agents/rights-weekly.ts`
- Teste: `relatório semanal: só o que está nos registros, na janela de sete dias`

### R19 — Tema claro por padrão
- Regra: Ivo e Clara abrem no tema claro; o escuro é opcional e lembrado no aparelho. Quem já usa vê a Home operacional; apresentação e primeiros passos só no primeiro acesso.
- Origem: Adriano, 16/12/2026.
- Onde: `src/ui/styles.css`

### R20 — Busca na web pelo treg
- Regra: a busca na web por nome da marca usa o treg (resultados do Google, em português do Brasil) quando a chave `TREG_TOKEN` existe na Vercel; sem ela, usa o Brave, se houver chave. Cada chamada leva teto de US$ 0,02 e a etiqueta da empresa (para o gasto por cliente aparecer no treg). O custo registrado é o real, devolvido pelo treg em cada chamada; sem esse dado, vale a estimativa de US$ 0,001. Falha (chave recusada, sem saldo, limite, resposta ilegível) aparece como erro, nunca como "zero resultados". Segue valendo o limite de gasto por empresa (R16) e o liga/desliga por marca.
- Origem: Adriano, 28/12/2026 ("o treg nao consegue fazer isso pra gente?"; ele criou a chave e a colocou na Vercel). Conferido em produção no mesmo dia: busca "osklen outlet" na Osklen, 17 resultados, resposta lida em `output.results`, custo real de US$ 0,001 (o dobro da estimativa da tabela, por pedir 20 resultados).
- Onde: `src/server/rights/websearch.ts`
- Teste: `treg: a chamada leva a chave, o teto de custo, a etiqueta da empresa e a busca em português do Brasil`

### R21 — Google Lens pelo treg
- Regra: segunda busca reversa de imagem, ao lado do Google Vision, usada na tela Descobrir (produto do catálogo, catálogo por prioridade, imagem enviada ou URL). Com o Lens ligado, o padrão de "Buscar com" é "Os dois": a mesma imagem passa pelo Google Vision e pelo Google Lens, os resultados aparecem juntos e contam 2 varreduras; dá para escolher só um. Se o Lens falhar, os resultados do Vision ficam e o erro é mostrado. Só aparece com `TREG_TOKEN` na Vercel e com o Google Lens ligado na configuração da marca (desligado por padrão). A imagem do catálogo vai para o treg como link temporário de 15 minutos, e nada mais da empresa é enviado. Cada chamada leva teto de US$ 0,02 e a etiqueta da empresa; o custo registrado é o real (tabela: US$ 0,003 por imagem, cobrado mesmo sem resultado). Todo resultado entra como "semelhante": quem mede a proximidade é a impressão digital da imagem (R6) e o corte de semelhança da marca (R7). Falha aparece como erro, nunca como "zero resultados". Não entra na varredura automática. A comparação de fontes nos relatórios conta também Google Lens e busca na web.
- Origem: Adriano, 28/12/2026 ("sim" à pergunta "Posso construir o Google Lens pelo treg agora?"). No mesmo dia: "pq eu tenho q escolher entre google vision ou google lens?", e "Os dois" virou o padrão.
- Onde: `src/server/rights/lens.ts`
- Teste: `lens na varredura: desligado não chama ninguém; ligado manda um link temporário da imagem, grava custo real e salva como Google Lens`

### R22 — Marketplaces e anúncios pagos pelo treg
- Regra: dez fontes de busca por palavra-chave, escolhidas em "Marketplaces e anúncios" na tela Descobrir: Google Shopping, anúncios da Meta (filtro Brasil), Amazon (Brasil) e TikTok Shop (Brasil), pela busca da própria plataforma; Shopee, Mercado Livre, AliExpress, Temu, Shein e Alibaba, pela busca de imagens do Google restrita ao site do marketplace (cada anúncio vem com a foto, para medir a semelhança; se a busca de imagens falhar, cai na busca comum do mesmo site, sem foto), porque o treg não tem busca própria para eles. As "pelo Google" enxergam só o que o Google indexou e a tela diz isso. Cada fonte é ligada por marca (coluna `channels`, vazia por padrão) e só funciona com `TREG_TOKEN`. Cada busca é uma varredura paga, com teto de US$ 0,05 por chamada, etiqueta da empresa e custo real registrado; o limite de gasto da empresa (R16) vale. Fonte que falha aparece como erro com o nome dela, nunca como "zero resultados", e as outras seguem. Anúncio da Meta é guardado pelo endereço público da biblioteca de anúncios; link com token de acesso nunca é gravado. Resultado entra como "anúncio" para revisão humana (R1); preço e vendedor são gravados quando a fonte informa. Não entram na varredura automática.
- Origem: Adriano, 28/12/2026 ("pode botar tds esses pra ontem! Nao tem nada procurando no alibaba, temu, aliexpress, etc?").
- Onde: `src/server/rights/channels.ts`
- Teste: `canais: falha nunca vira 'zero resultados', e canal desligado na marca não chama ninguém`

### R23 — Busca completa: imagem e palavras em todas as fontes, uma lista só
- Regra: ao buscar por imagem (produto do catálogo, imagem enviada ou URL), o mesmo clique roda os buscadores de imagem (Google Vision e Google Lens) e, pelas palavras do produto, as fontes de marketplace e anúncio ligadas na marca (R22). As palavras vêm, nesta ordem: do que a pessoa digitou; da marca mais o nome do produto do catálogo; ou, para foto avulsa, do que o Google Vision reconheceu na foto (a marca da empresa só entra se o Google a enxergar na foto: em 28/12/2026 a foto de um short da Nike, buscada dentro da Osklen, trouxe sungas Osklen). Sem palavras, as fontes de texto não rodam e a tela diz isso. Os resultados de todas as fontes aparecem juntos na tela Descobrir, do mais parecido para o menos e, sem medida de semelhança, do mais arriscado para o menos. Vale também para "Catálogo por prioridade", que tem a opção "Catálogo inteiro"; ali as palavras de cada produto são a marca mais o nome dele. A opção vem marcada e pode ser desmarcada; cada fonte continua sendo uma busca paga e uma varredura do limite mensal. Achado vindo de busca por palavras não é associado ao produto como se fosse cópia da imagem: a semelhança é medida contra o catálogo (R6, R7).
- Origem: Adriano, 28/12/2026 ("não deveria ser uma busca geral... busca por combinações entre texto, foto, matching de imagem, em vários desses plataformas... traz o resultado uniforme por ordem de matching, de similaridade e de risco").
- Onde: `src/ui/agents/rights-discover.tsx`

### R24 — Na busca, "sua imagem" é sempre a imagem buscada
- Regra: na tela Descobrir, cada resultado aparece ao lado da imagem que foi buscada (a foto enviada, a foto do endereço colado ou a imagem do produto do catálogo escolhido) e a semelhança é medida contra ela, nunca contra outra imagem do catálogo que por acaso pareça. Para isso a foto buscada por endereço é guardada, e as buscas por palavras feitas no mesmo clique registram de qual imagem são. Sem foto no resultado, fica "semelhança: sem medida". O achado de busca por palavras não é ligado ao produto como cópia.
- Origem: Adriano, 28/12/2026: buscou a foto de um short da Nike e a tela mostrou uma sunga do catálogo como "sua imagem" ("A minha imagem deveria ser sempre a minha imagem e pronto").
- Onde: `src/ui/agents/rights-discover.tsx`
- Teste: `busca por endereço de imagem guarda a foto buscada como referência, e as outras buscas do mesmo clique apontam para ela`

### R25 — A imagem buscada vale também para buscas antigas e na Fila de revisão
- Regra: um achado de busca com foto avulsa mostra a imagem buscada em "Sua imagem" também na Fila de revisão, inclusive o de busca feita antes de 28/12/2026 12h05 (quando a imagem passou a ser guardada). Busca antiga por endereço de imagem guardou só o endereço: na primeira vez que o achado é aberto, o servidor baixa a imagem desse endereço, guarda, e grava a referência em todas as buscas do mesmo endereço naquela empresa (`/api/rights/image?run=`). Se o endereço saiu do ar, a tela mostra erro em vez de imagem vazia. Para achado de foto avulsa, a tela não mostra a porcentagem de semelhança medida contra o catálogo (seria contra outra imagem): fica "sem medida".
- Origem: Adriano, 31/12/2026, com print da Fila de revisão ("como q n tem a nossa imagem original? vc n tinha dito q tinha fix isso?"; "corrigi retroativo tb"). O R24 só cobria a tela Descobrir e buscas novas, e isso não foi dito a ele. Lição: ao corrigir como um dado é gravado, dizer o que acontece com o que já estava gravado e corrigir junto.
- Onde: `src/server/rights/ref.ts`
- Teste: `busca antiga por endereço de imagem: a imagem buscada é baixada uma vez, guardada e gravada em todas as buscas do mesmo endereço`
- Dados acertados à mão em 31/12/2026 (Osklen): as 12 buscas do clique de 28/12 11h57 (foto do short da Nike, palavras "Osklen underpants") receberam a referência que já estava guardada desde 12h10 (mesma imagem). As 4 buscas das duas fotos da Lululemon (11h23 e 11h28) se acertam sozinhas na primeira abertura. Nada foi apagado.

## Em aberto

- Automação acima de 98% de semelhança; botão "Anexar print"; CLIP; busca no Mercado Livre (faltam `ML_CLIENT_ID` e `ML_CLIENT_SECRET`); contador na barra lateral; rótulos; catálogos em PDF; texto do modelo de e-mail.
- Apify (`APIFY_TOKEN`, `APIFY_ACTORS`) e Voyage (`VOYAGE_API_KEY`): pagos ou com crédito, desligados até o Adriano aprovar e configurar.
- Google Lens (R21): conferido em produção em 28/12/2026 (duas buscas do Adriano: imagem do catálogo pelo link temporário e imagem por URL; 60 resultados cada, resposta lida em `organic`, custo real de US$ 0,003). Não entra na varredura automática; imagem WebP enviada avulsa pode ser recusada pelo Lens.
- "Nosso produto não acha nada de cópia" (Adriano, 28/12/2026, comparando com a Bustem): diagnóstico pelos dados da Osklen. Todas as fontes ligadas hoje (Google Vision, Google Lens, busca na web) olham o índice aberto do Google, e o que volta são revendas autorizadas (Oqvestir, Shop2gether, Dafiti, Netshoes), outras marcas com produto parecido e notícias. Só 11 das 72 imagens do catálogo foram buscadas. Não há nenhuma fonte de marketplace nem de anúncio pago, que é onde a Bustem diz achar o volume (Amazon, TikTok Shop, Temu, Shein, lojas Shopify, anúncios da Meta, AliExpress, eBay, com varredura por palavra-chave e equipe humana). No catálogo do treg existem, sem chave própria: Google Shopping (de US$ 0,00015 a US$ 0,002 por busca), biblioteca de anúncios da Meta por palavra-chave (cerca de US$ 0,0015), Amazon (cerca de US$ 0,004) e TikTok Shop (cerca de US$ 0,001). Shopee e Mercado Livre seguem sem fonte. Construído no mesmo dia (R22).
- Marketplaces e anúncios (R22): buscas reais de 28/12/2026 conferidas no banco. Leitura certa: Google Shopping (9, US$ 0,002), Amazon (3, US$ 0,0135, mais de três vezes a tabela), Mercado Livre, AliExpress, Temu, Alibaba pelo Google (US$ 0,0005 a 0,001). Anúncios da Meta: 0 resultados e US$ 0,01 cobrado (sete vezes a tabela); TikTok Shop: 0 resultados e US$ 0,001; nos dois não dá para saber se não havia nada ou se a leitura está errada, e por isso a busca sem resultado passou a guardar o esqueleto da resposta (`summary.sketch`). Shopee e Shein estouraram 25 s na primeira tentativa. Uma busca completa real custou cerca de US$ 0,042, o dobro da estimativa dada ao Adriano (US$ 0,021); estimativas corrigidas no código. No treg não existe busca própria para AliExpress, Temu, Shein, Alibaba, Shopee nem Mercado Livre (só 1688).
- R24: o selo de tipo ("Correspondência parcial", "Evidência insuficiente") na tela Descobrir ainda vem da comparação com o catálogo, não com a imagem buscada; a porcentagem e a foto de referência já seguem a imagem buscada. A busca de imagens do Google por site (R22) foi publicada em 28/12/2026 sem busca real conferida.
- Busca completa (R23): "Catálogo por prioridade" também faz a busca completa por produto e ganhou a opção "Catálogo inteiro" (28/12/2026). Decisão do Adriano no mesmo dia: limite da Osklen em 2.000 varreduras por mês (`organization_agents.limits.monthly_discovery_runs`, feito no banco), frequência pensada como semanal, e a busca do catálogo inteiro só roda quando ele pedir. A varredura automática da Osklen segue desligada e as fontes novas não entram nela. Publicado sem teste no navegador e sem teste automático da tela. Deste ambiente não dá para disparar a busca (precisa do login dele): quem clica é ele.
- Teste com imagem da Lululemon em 28/12/2026 gravou 244 achados sem relação com a Osklen na fila da Osklen. Apagar só com o ok do Adriano.
- Captura de tela da página inteira: não existe (a Vercel não traz navegador).
- PDQ ainda não conferido contra os vetores oficiais da Meta.
- treg (treg.to), avaliado em 23/12/2026 a pedido do Adriano: é um intermediário de APIs pago por chamada, não uma ferramenta de proteção de marca. No catálogo há Google Lens por cerca de US$ 0,003 a chamada (Serper) e busca em Amazon, eBay, TikTok Shop e Lazada; a busca por Mercado Livre não devolveu nada e a de Shopee não mostrou a Shopee nos 15 primeiros de 41 resultados. Não contratado: decisão do Adriano. Antes disso, ligar a varredura semanal e rodar o acervo inteiro da Osklen (cerca de US$ 0,25), também aguardando ele.
- treg, segunda consulta ao catálogo em 28/12/2026: busca na web tem (Google orgânico a cerca de US$ 0,0005 por busca, busca aberta a cerca de US$ 0,0009) e serviria no lugar da chave do Brave; Shopee e Mercado Livre devolvem zero resultados; o treg só roda um ator qualquer do Apify com a chave do Apify do próprio cliente, então para Shopee a conta do Apify continua necessária. Nada contratado.
- Mercado Livre, conferido em 28/12/2026: a busca pública de anúncios da API oficial (`/sites/MLB/search`), que é a que o Ivo chama, vem devolvendo 403 para aplicações comuns desde 2025, segundo muitos relatos de desenvolvedores; a busca de catálogo (`/products/search`) ainda responde em um relato. Criar o app e pôr `ML_CLIENT_ID`/`ML_CLIENT_SECRET` não basta: o Ivo precisaria passar a usar a busca de catálogo e isso só se prova com credenciais reais. Antes eu tinha dito que bastavam as credenciais; estava errado.
