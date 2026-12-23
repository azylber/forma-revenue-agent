# Cérebro da Forma

A memória da empresa dentro do repositório: o que foi decidido, por quem, quando, onde está no código e que teste
prova. Vale para qualquer pessoa ou IA que for mexer no sistema. Se um chat sumir, nada se perde: está tudo aqui.

| Arquivo | O que guarda |
|---|---|
| [`forma.md`](forma.md) | A empresa e a plataforma: como trabalhamos com o Adriano, segurança, custos, decisões de negócio, clientes |
| [`sales.md`](sales.md) | Leo (sales.): atendente do WhatsApp, assistente do site e página de cardápio, para qualquer cliente |
| [`leve-a-mesa.md`](leve-a-mesa.md) | Tudo o que foi combinado para a Leve à Mesa e as lições dos erros no atendente dela |
| [`rights.md`](rights.md) | Ivo (rights.): proteção de marca |
| [`contracts.md`](contracts.md) | Clara (contracts.): comparação de contratos |
| [`revenue.md`](revenue.md) | Vera (revenue.): campanhas e copiloto do dono |

## Como usar (obrigatório)

1. Antes de mexer em um assunto, leia o arquivo dele e as regras vizinhas. Nada de contradizer ou perder condição de regra existente.
2. Decisão nova, combinado novo ou defeito achado em uso real: entra aqui no mesmo trabalho, com data e quem pediu.
3. Regra que precisa acontecer sempre fica com o sistema (código), não com a IA.
4. O que está em "Em aberto" não é regra: não publique como decidido.
5. `tests/brain.test.ts` confere estes arquivos a cada rodada de testes.

## Formato de cada entrada

```
### ID — título curto
- Regra: o que vale, em uma ou duas frases.
- Origem: quem decidiu e a data (dd/mm/aaaa). Decisão tirada do código: "código, publicado em dd/mm/aaaa".
- Onde: `caminho/do/arquivo` que cumpre a regra.
- Teste: `trecho do nome do teste` que prova (quando existe).
```

No arquivo da Leve à Mesa cada entrada tem ainda `Garante` (sistema ou IA) e, se a IA participa, `Bateria`.

## De onde veio o conteúdo (23/12/2026)

Histórico de publicações do repositório (185, de 26/11 a 23/12/2026), comentários e documentos do código, regras gravadas
no banco e o registro das conversas de 19 a 23/12/2026. Combinado feito só de boca antes de 19/12 e que não virou
código não está aqui: quando aparecer, entra.
