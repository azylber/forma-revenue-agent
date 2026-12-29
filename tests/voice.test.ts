// Ficha de voz (Adriano, 28/12/2026): instruções, humor do cliente e filtro do texto da IA.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEO_CARD, moodLine, moodOf, parseVoice, voiceFilter, voicePrompt } from "../src/domain/voice";

test("voz: a ficha vira instruções com nome, tom, tamanho, palavras proibidas e exemplos; e diz que as regras valem sempre", () => {
  const p = voicePrompt(LEO_CARD);
  for (const re of [/As regras e os textos combinados acima valem sempre/, /Seu nome é Leo\. Você é um assistente virtual/, /nunca finja ser uma pessoa/, /Tom: informal, caloroso/, /Pergunta curta recebe uma ou duas frases curtas/, /Uma pergunta por vez/, /no máximo um, e não em toda mensagem/, /responda a pergunta primeiro: nada de roteiro de boas-vindas/, /Nunca use: "Excelente escolha"/, /"Fico feliz em ajudar"/, /Cliente: "vou pensar" → Leo: "Tranquilo! Quando quiser é só chamar 😊"/, /Só confirme o que foi feito de verdade/]) assert.match(p, re);
  assert.match(p, /sugira já nesta resposta, sem trocar a sugestão por uma pergunta/); // bateria com a voz ligada, 28/12: "objetivo-seguido"
  assert.ok(p.length < 4600, `instruções enxutas (${p.length})`);
  // outra empresa, outro idioma: mesma estrutura, outra personalidade
  const roof = voicePrompt({ ...LEO_CARD, name: "Sam", language: "en-US", region: "Texas", formality: 3, warmth: 3, humor: 0, emoji: "none", preferred: ["sure thing"], banned: ["Great choice"], style: "A straight-talking roofing estimator.", complaints: undefined, objections: undefined, examples: [{ customer: "how much for a new roof?", agent: "Depends on size and material. What's the address?" }] });
  for (const re of [/HOW YOU TALK/, /Your name is Sam\. You are a virtual assistant/, /Tone: neutral, friendly; humor: none\. Speak like people from Texas/, /Emoji: never/, /Never use: "Great choice"/, /Customer: "how much for a new roof\?" → Sam:/]) assert.match(roof, re);
  assert.doesNotMatch(roof, /Cliente:|Tom:/);
});

test("voz: humor do cliente vira uma orientação curta para a resposta; sem sinal claro, nada", () => {
  for (const [t, m] of [["meu pedido tá atrasado de novo", "upset"], ["preciso disso rápido", "hurry"], ["achei meio caro", "price"], ["não sei o que pedir, qual você indica?", "undecided"], ["vou pensar", "browsing"], ["pode fechar", "ready"], ["kkkk boa", "joking"]] as const) assert.equal(moodOf(t), m, t);
  for (const t of ["oi", "quero dois do C7", "vocês entregam na Barra?", "22245-070"]) assert.equal(moodOf(t), null, t);
  assert.match(moodLine(LEO_CARD, "meu pedido não chegou"), /^ \[tom desta resposta: O cliente está insatisfeito: acolha em uma frase curta/);
  assert.equal(moodLine(LEO_CARD, "quero dois do C7"), "");
  assert.match(moodLine({ ...LEO_CARD, language: "en-US" }, "this is terrible"), /The customer is unhappy/);
});

test("voz: o filtro tira frase proibida, saudação repetida e excesso de emoji e exclamação, sem nunca esvaziar a resposta", () => {
  const f = (t: string, first = false, recentEmoji = false) => voiceFilter(LEO_CARD, t, { first, recentEmoji });
  // caso real de 28/12: "Gostaria de fazer um pedido"
  assert.equal(f("Boa tarde! Que bom ter você por aqui 😊 Fico feliz em ajudar com o seu pedido. Me diz os pratos que você quer."), "Me diz os pratos que você quer.");
  assert.equal(f("Excelente escolha! Anotei 2 do C7. Quer mais alguma coisa?"), "Anotei 2 do C7. Quer mais alguma coisa?");
  assert.equal(f("Oi! Entregamos sim! Me passa seu CEP! 😊😊", true), "Oi! Entregamos sim. Me passa seu CEP. 😊");
  assert.equal(f("Tranquilo! Quando quiser é só chamar 😊", false, true), "Tranquilo! Quando quiser é só chamar");
  assert.equal(voiceFilter({ ...LEO_CARD, emoji: "none" }, "Pronto 😊 tirei um 🙌", { first: false }), "Pronto tirei um");
  // a primeira resposta pode cumprimentar; nada é perdido além do combinado
  assert.equal(f("Oi! Que bom ter você por aqui 😊 Me passa seu CEP que eu confiro.", true), "Oi! Que bom ter você por aqui 😊 Me passa seu CEP que eu confiro.");
  // preço, código e número não são tocados
  assert.equal(f("O C7 sai por R$ 38,00. Com 10 pratos tem 10% de desconto."), "O C7 sai por R$ 38,00. Com 10 pratos tem 10% de desconto.");
  // emoji que sobraria sozinho no começo sai (comparação de 28/12)
  assert.equal(f("Que bom ter você por aqui 😊\n\nEntregamos sim em *Barra da Tijuca*."), "Entregamos sim em *Barra da Tijuca*.");
  // resposta que seria apagada inteira volta como veio
  assert.equal(f("Fico feliz em ajudar!"), "Fico feliz em ajudar!");
  assert.equal(f(""), "");
});

test("voz: ficha vinda do banco é lida com limites; lixo vira o padrão", () => {
  assert.equal(parseVoice(null), null); assert.equal(parseVoice("x"), null);
  const c = parseVoice({ name: " Leo ", formality: 99, humor: -3, emoji: "muitos", banned: ["a", 3, ""], examples: [{ customer: "oi", agent: "Oi!" }, { customer: "sem resposta" }, "x"] })!;
  assert.equal(c.name, "Leo"); assert.equal(c.formality, 5); assert.equal(c.humor, 0); assert.equal(c.emoji, "rare"); assert.equal(c.language, "pt-BR");
  assert.deepEqual(c.banned, ["a"]); assert.deepEqual(c.examples, [{ when: undefined, customer: "oi", agent: "Oi!" }]);
  assert.deepEqual(parseVoice(JSON.parse(JSON.stringify(LEO_CARD))), LEO_CARD);
});

test("voz: 50 conversas de comparação, com ids únicos; e as rodadas de voz não gastam o limite diário da bateria", async () => {
  const { VOICE_CASES, LEVE_CASES } = await import("../src/server/wa-eval");
  const { autoPlan } = await import("../src/server/wa-panel");
  assert.equal(VOICE_CASES.length, 50); assert.equal(new Set(VOICE_CASES.map((c) => c.id)).size, 50);
  assert.ok(!LEVE_CASES.some((c) => c.id.startsWith("voz-")), "a bateria de regras não muda");
  const now = Date.parse("2026-12-28T23:00:00Z"); const at = new Date(now - 3_600_000).toISOString();
  const battery = Array.from({ length: 19 }, (_, i) => ({ id: `b${i}`, created_at: at, finished_at: at, build: `old${i}` }));
  const voice = Array.from({ length: 4 }, (_, i) => ({ id: `v${i}`, created_at: at, finished_at: at, build: `abc1234:voz-${i % 2 ? "on" : "off"}` }));
  assert.deepEqual(autoPlan("abc1234", [...battery, ...voice], now), { kind: "start" }, "19 da bateria + 4 de voz: ainda cabe a 20ª");
  assert.deepEqual(autoPlan("abc1234", [...battery, { id: "b19", created_at: at, finished_at: at, build: "old19" }, ...voice], now), { kind: "limit" });
});
