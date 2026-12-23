# Clara (contracts.) — comparação de contratos

### K1 — A comparação é determinística; a IA só explica
- Regra: as diferenças entre as versões saem de um motor sem IA (alinha cláusulas, compara palavra a palavra, detecta mudanças de valor, percentual, prazo, data, parte e foro). A IA pode refinar o texto e dizer se a mudança ajuda ou prejudica, mas cada afirmação dela é conferida contra o contrato e contra as regras: o que não pode ser conferido é descartado; o que contradiz as regras vira "Requer verificação".
- Origem: código, publicado em 28/11/2026 e 16/12/2026.
- Onde: `src/ci/engine.ts`, `src/ci/analysis.ts`
- Teste: `perspective changes interpretation only, never the objective differences`

### K2 — Uma fonte única para tudo o que a pessoa vê
- Regra: a tela, os contadores, o resumo executivo e o PDF leem a mesma lista validada de achados.
- Origem: Adriano, 16/12/2026.
- Onde: `src/ci/analysis.ts`

### K3 — Cada número é lido na própria frase
- Regra: um número que muda (15 para 30 dias, 2% para 5%) só significa algo quando se sabe a que obrigação pertence; a redação mais próxima decide. Prazo de rescisão não é prazo de pagamento. Quando duas leituras empatam ou nada sustenta uma leitura, o achado aparece como "Requer verificação", sem conclusão de impacto.
- Origem: Adriano, 16/12/2026.
- Onde: `src/ci/context.ts`
- Teste: `prazo de rescisão não é prazo de pagamento, mesmo com pagamento citado ao lado`

### K4 — O que não é alteração
- Regra: renumeração sem mudança de texto, formatação e grafia são editoriais; cláusula idêntica não aparece como nova nem removida; linhas de assinatura, comentários e rodapés não são texto do contrato. Negação e parte responsável são sempre mudanças materiais.
- Origem: código, publicado em 28/11/2026 e 16/12/2026.
- Onde: `src/ci/engine.ts`
- Teste: `negação e parte responsável são mudanças materiais, nunca editoriais`

### K5 — Respostas com citação da página
- Regra: perguntas sobre os documentos são respondidas só com as páginas deles, com citação (documento, página e trecho). Obrigações e prazos: só o que o texto diz.
- Origem: código, publicado em 28/11/2026.
- Onde: `src/server/agents/claude.ts`
- Teste: `source references point to real clauses and pages`

### K6 — Leitura de PDF
- Regra: PDF digital ou escaneado é lido pelo Claude em lotes de 8 páginas, até 100 páginas ou 32 MB; arquivo de texto é dividido sem IA. O progresso mostrado é o real.
- Origem: código, publicado em 28/11/2026.
- Onde: `src/server/agents/claude.ts`
- Teste: `plain-text contracts are split on page markers without AI`

### K7 — Perspectiva e pontos para negociar
- Regra: a análise pode ser feita da perspectiva de uma das partes ou imparcial; a perspectiva muda só a interpretação. Pontos para negociar aparecem só onde a mudança não é favorável.
- Origem: código, publicado em 28/11/2026.
- Onde: `src/ci/analysis.ts`
- Teste: `negotiation points only where the change is not favourable`

### K8 — Assistente de negociação não envia nem grava
- Regra: o rascunho de negociação parte dos pontos marcados, é conferido com o contrato, não é enviado e não é gravado.
- Origem: Adriano, 16/12/2026.
- Onde: `src/ui/agents/ci-analysis.tsx`

### K9 — Telas
- Regra: cabeçalho enxuto e abas Resumo, Todas as alterações, Pontos para negociar, Obrigações e prazos e Documentos. O logo da empresa aparece no workspace da organização.
- Origem: Adriano, 16/12/2026.
- Onde: `src/ui/agents/ci-analysis.tsx`

### K10 — Nada de reprocessamento em massa sem autorização
- Regra: não reprocessar em massa documentos reais sem o ok do Adriano. Limites por empresa: US$ 25 de IA e 300 chamadas por mês.
- Origem: Adriano, briefs de 28/11 a 16/12/2026.
- Onde: `src/server/agents/http.ts`

## Em aberto

- Achados por regra e suas explicações saem em inglês; a explicação da IA segue o idioma do usuário.
- Contratos escritos como "Cláusula Primeira" (sem numeração) são comparados como texto inteiro.
- Itens da Enseg: registrados como pendentes, sem detalhe neste repositório.
