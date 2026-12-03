import assert from "node:assert/strict";
import { test } from "node:test";
import { orderComplete, orderSummary, priceOrder, type MenuItem, type OrderData } from "../src/domain/wa-order";
import {
  chunks, FIXED, handleCustomerMessages, isStrictOptOut, stateLine, systemPrompt, toMessages,
  type Brain, type Conversation, type ConvPatch, type HistoryMsg, type Turn, type WaRepo, type WaSettings,
} from "../src/server/wa-agent";
import type { WebhookEvent } from "../src/server/whatsapp/webhook";

const MENU: MenuItem[] = [
  { name: "Sopa Detox de legumes", price: 20, category: "cremes_sopas", tags: ["vegano"], weight: "400g" },
  { name: "Carne com abobrinha", price: 32, category: "carnes", tags: ["low_carb"] },
  { name: "Pacote Leve Fit (10 pratos)", price: 307.8, was: 342, category: "pacotes", tags: [] },
];
const WS = "ws-1";
const CUSTOMER = "5521999990000"; // +55 21 99999-0000
const NOW = new Date("2026-12-03T22:00:00Z");

function fakeRepo(over: Partial<WaSettings> = {}, conv: Partial<Conversation> = {}) {
  const st = {
    settings: { workspaceId: WS, mode: "test", testNumbers: ["+5521999990000"], catalogClient: "leveamesa", teamNote: null, ...over } as WaSettings,
    conv: { id: "c1", workspaceId: WS, waId: CUSTOMER, contactName: "Ana", status: "bot", orderData: null, orderStatus: null, handoffAt: null, ...conv } as Conversation,
    history: [] as HistoryMsg[], seen: new Set<string>(), sent: [] as string[], patches: [] as ConvPatch[], notices: [] as string[],
    budget: true, owner: null as string | null, usage: 0,
  };
  const repo: WaRepo = {
    workspaceForPhoneNumber: async (p) => (p === "PN1" ? WS : null),
    settings: async () => st.settings,
    copilotOwnerPhone: async () => st.owner,
    conversation: async () => st.conv,
    logInbound: async (_c, wamid, body) => { if (st.seen.has(wamid)) return false; st.seen.add(wamid); st.history.push({ author: "customer", body }); return true; },
    history: async () => st.history.slice(-20),
    logOutbound: async (_c, author, body) => { st.history.push({ author, body }); },
    update: async (_id, patch) => { st.patches.push(patch); st.conv = { ...st.conv, ...(patch.status ? { status: patch.status } : {}), ...("order_data" in patch ? { orderData: patch.order_data ?? null } : {}), ...("order_status" in patch ? { orderStatus: patch.order_status ?? null } : {}), ...("handoff_at" in patch ? { handoffAt: patch.handoff_at ?? null } : {}) }; },
    menu: async () => MENU,
    sender: async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: `out${st.sent.length}` }; } }),
    budgetOk: async () => st.budget,
    recordUsage: async () => { st.usage++; },
    notifyTeam: async (_ws, text) => { st.notices.push(text); },
  };
  return { st, repo };
}

const msg = (text: string, wamid = `in-${Math.random()}`, extra: Partial<Extract<WebhookEvent, { type: "message" }>> = {}): WebhookEvent =>
  ({ type: "message", phoneNumberId: "PN1", from: CUSTOMER, wamid, at: NOW.toISOString(), text, kind: "text", contactName: "Ana", ...extra });

const turn = (t: Partial<Turn>): Turn => ({ reply: "Oi!", cart: [], name: null, address: null, payment: null, notes: null, stage: "conversa", handoff: false, handoff_reason: null, ...t });
const brainOf = (...turns: Partial<Turn>[]) => {
  const calls: Parameters<Brain>[0][] = [];
  const brain: Brain = async (input) => { calls.push(input); const t = turns.shift(); if (!t) throw new Error("no turn"); return { data: turn(t), usage: { input: 100, output: 20 } }; };
  return { brain, calls };
};

test("pedido: preços e subtotal vêm do cardápio, nunca da IA", () => {
  const p = priceOrder(MENU, [{ id: "P1", qty: 2 }, { id: "p1", qty: 1 }, { id: "P9", qty: 1 }, { id: "P2", qty: 0 }, { id: "P3", qty: 99 }]);
  assert.deepEqual(p.lines.map((l) => [l.id, l.qty, l.total]), [["P1", 3, 60], ["P3", 50, 15390]]);
  assert.deepEqual(p.dropped, ["P9", "P2"]);
  assert.equal(p.subtotal, 15450);
  assert.equal(p.freeDelivery, true);
  const small = priceOrder(MENU, [{ id: "P2", qty: 1 }]);
  assert.equal(small.freeDelivery, false);
  const sum = orderSummary({ ...small, name: "Ana", address: "Rua A, 1", payment: "cartao_entrega" });
  assert.match(sum, /1x Carne com abobrinha — R\$\s?32,00/);
  assert.match(sum, /Subtotal: \*R\$\s?32,00\*/);
  assert.match(sum, /a equipe confirma/);
  assert.match(sum, /maquininha/);
  assert.equal(orderComplete({ ...small, name: "Ana", address: "Rua A, 1" } as OrderData), false, "sem forma de pagamento não está completo");
});

test("modo: desligado ignora; teste só responde aos números de teste", async () => {
  const off = fakeRepo({ mode: "off" });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], off.repo, brainOf().brain, NOW), ["ignored"]);
  assert.equal(off.st.sent.length, 0);
  const other = fakeRepo({ testNumbers: ["+5521988887777"] });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], other.repo, brainOf().brain, NOW), ["stored"]);
  assert.equal(other.st.sent.length, 0, "cliente fora da lista de teste não recebe resposta");
  const ok = fakeRepo();
  const b = brainOf({ reply: "Oi, Ana! Como posso ajudar?" });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], ok.repo, b.brain, NOW), ["replied"]);
  assert.deepEqual(ok.st.sent, ["Oi, Ana! Como posso ajudar?"]);
  const live = fakeRepo({ mode: "live", testNumbers: [] });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], live.repo, brainOf({}).brain, NOW), ["replied"]);
});

test("mensagem repetida pela Meta é processada uma vez; número do dono fica com o copiloto", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "a" }, { reply: "b" });
  assert.deepEqual(await handleCustomerMessages([msg("oi", "W1"), msg("oi", "W1")], repo, b.brain, NOW), ["replied", "duplicate"]);
  assert.equal(st.sent.length, 1);
  const o = fakeRepo(); o.st.owner = "+5521999990000";
  assert.deepEqual(await handleCustomerMessages([msg("quanto vendi hoje?")], o.repo, brainOf().brain, NOW), ["ignored"]);
});

test("carrinho: resumo com valores calculados é acrescentado quando o carrinho muda", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Ótima escolha!", cart: [{ id: "P1", qty: 2 }], stage: "montando" }, { reply: "Qual o endereço?", cart: [{ id: "P1", qty: 2 }], name: "Ana", stage: "montando" });
  await handleCustomerMessages([msg("quero 2 sopas detox")], repo, b.brain, NOW);
  assert.match(st.sent[0], /^Ótima escolha!\n\n\*Resumo do pedido\*\n2x Sopa Detox de legumes — R\$\s?40,00/);
  assert.equal(st.conv.orderStatus, "building");
  assert.equal(st.conv.orderData?.subtotal, 40);
  await handleCustomerMessages([msg("sou a Ana")], repo, b.brain, NOW);
  assert.equal(st.sent[1], "Qual o endereço?", "carrinho igual: sem repetir o resumo");
  assert.equal(st.conv.orderData?.name, "Ana");
  assert.match(b.calls[1].messages.at(-1)!.content, /carrinho: P1 x2; nome: -/, "o estado vai junto com a última mensagem");
});

test("pedido confirmado e completo vai para a equipe, com aviso", async () => {
  const { st, repo } = fakeRepo({}, { orderData: { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 5, unit: 32, total: 160 }], subtotal: 160, freeDelivery: true, name: "Ana" } });
  const b = brainOf({ reply: "Pedido anotado! A equipe confirma a entrega por aqui.", cart: [{ id: "P2", qty: 5 }], address: "Rua A, 10 - Tijuca", payment: "pix", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("pode ser pix")], repo, b.brain, NOW), ["order"]);
  assert.equal(st.conv.status, "human");
  assert.equal(st.conv.orderStatus, "handed_off");
  assert.match(st.sent[0], /Subtotal: \*R\$\s?160,00\*/);
  assert.match(st.sent[0], /Entrega: grátis/);
  assert.match(st.notices[0], /Pedido de Ana/);
  assert.match(st.notices[0], /Pagamento: Pix/);
});

test("outra forma de pagamento fecha o pedido com a observação para a equipe", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Anotado!", cart: [{ id: "P1", qty: 2 }], name: "Ana", address: "Rua B, 2", payment: "outro", notes: "dinheiro, troco para R$ 100", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("vou pagar em dinheiro")], repo, b.brain, NOW), ["order"]);
  assert.match(st.sent[0], /Pagamento: Outra forma \(ver observações\)/);
  assert.match(st.sent[0], /Obs\.: dinheiro, troco para R\$ 100/);
  assert.match(st.notices[0], /dinheiro, troco/);
});

test("confirmado sem endereço não fecha o pedido", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Me passa o endereço?", cart: [{ id: "P1", qty: 1 }], name: "Ana", payment: "pix", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("fechado")], repo, b.brain, NOW), ["replied"]);
  assert.equal(st.conv.status, "bot");
  assert.equal(st.notices.length, 0);
});

test("pedido de atendimento humano: a conversa passa para a equipe e o agente para de responder", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Claro! Alguém da equipe continua por aqui.", handoff: true, handoff_reason: "quer falar com uma pessoa" });
  assert.deepEqual(await handleCustomerMessages([msg("quero falar com alguém")], repo, b.brain, NOW), ["handoff"]);
  assert.equal(st.conv.status, "human");
  assert.match(st.notices[0], /precisa de atendimento/);
  assert.deepEqual(await handleCustomerMessages([msg("oi?")], repo, b.brain, NOW), ["stored"]);
  assert.equal(st.sent.length, 1);
});

test("depois de 12h de um pedido entregue à equipe, uma mensagem nova volta para o agente", async () => {
  const old = new Date(NOW.getTime() - 13 * 3_600_000).toISOString();
  const { st, repo } = fakeRepo({}, { status: "human", orderStatus: "handed_off", handoffAt: old, orderData: { lines: [], subtotal: 0, freeDelivery: false } });
  assert.deepEqual(await handleCustomerMessages([msg("quero pedir de novo")], repo, brainOf({ reply: "Oba!" }).brain, NOW), ["replied"]);
  assert.equal(st.conv.status, "bot");
  const recent = fakeRepo({}, { status: "human", orderStatus: "handed_off", handoffAt: new Date(NOW.getTime() - 3_600_000).toISOString() });
  assert.deepEqual(await handleCustomerMessages([msg("e aí?")], recent.repo, brainOf().brain, NOW), ["stored"]);
});

test("saída só com pedido explícito; 'cancelar' fala do pedido", async () => {
  assert.equal(isStrictOptOut("PARAR"), true);
  assert.equal(isStrictOptOut("não quero mais receber mensagens"), true);
  assert.equal(isStrictOptOut("cancelar"), false);
  assert.equal(isStrictOptOut("não quero"), false);
  const { st, repo } = fakeRepo();
  assert.deepEqual(await handleCustomerMessages([msg("sair")], repo, brainOf().brain, NOW), ["replied"]);
  assert.equal(st.conv.status, "optout");
  assert.equal(st.sent[0], FIXED.optout);
  const b = brainOf({ reply: "Oi de novo!" });
  assert.deepEqual(await handleCustomerMessages([msg("oi, quero pedir")], repo, b.brain, NOW), ["replied"], "voltou a conversar: volta para o agente");
});

test("áudio/imagem: resposta fixa, sem IA; sem orçamento ou com erro da IA: chama a equipe", async () => {
  const a = fakeRepo();
  const b = brainOf();
  assert.deepEqual(await handleCustomerMessages([msg("[audio]", "A1", { kind: "audio" })], a.repo, b.brain, NOW), ["replied"]);
  assert.equal(a.st.sent[0], FIXED.media);
  assert.equal(b.calls.length, 0);
  const nb = fakeRepo(); nb.st.budget = false;
  assert.deepEqual(await handleCustomerMessages([msg("oi")], nb.repo, brainOf().brain, NOW), ["handoff"]);
  assert.equal(nb.st.sent[0], FIXED.fallback);
  const err = fakeRepo();
  assert.deepEqual(await handleCustomerMessages([msg("oi")], err.repo, brainOf().brain, NOW), ["handoff"], "brain sem resposta = erro da IA");
  assert.equal(err.st.conv.status, "human");
});

test("instruções: cardápio com códigos, sem total feito pela IA, recado da equipe", () => {
  const s = systemPrompt(MENU, { catalogClient: "leveamesa", teamNote: "Sexta não entregamos em Niterói." });
  assert.match(s, /P1 \| Sopa Detox de legumes \| R\$\s?20,00 \| 400g \| vegano/);
  assert.match(s, /P3 \| Pacote Leve Fit \(10 pratos\) \| R\$\s?307,80 \(antes R\$\s?342,00\)/);
  assert.match(s, /não escreva subtotal nem total/);
  assert.match(s, /Sexta não entregamos em Niterói/);
  assert.match(s, /Pix/);
  assert.match(s, /"outro"/, "opção de outra forma de pagamento");
  assert.match(s, /peça desculpas/);
  assert.match(s, /PERGUNTE se ele gostaria de falar com uma pessoa/);
  assert.match(s, /ofereceu falar com a equipe e o cliente aceitou/);
  assert.match(systemPrompt([], { catalogClient: null, teamNote: null }), /cardápio indisponível/);
});

test("histórico vira mensagens alternadas que começam e terminam no cliente", () => {
  const m = toMessages([{ author: "agent", body: "boas-vindas" }, { author: "customer", body: "oi" }, { author: "customer", body: "tudo bem?" }, { author: "team", body: "Olá!" }, { author: "system", body: "x" }, { author: "customer", body: "quero sopa" }], "[estado]");
  assert.deepEqual(m.map((x) => x.role), ["user", "assistant", "user"]);
  assert.equal(m[0].content, "oi\ntudo bem?");
  assert.equal(m[1].content, "[Equipe] Olá!");
  assert.equal(m[2].content, "[estado]\n\nquero sopa");
  assert.match(stateLine({ lines: [{ id: "P9", name: "Carne com abobrinha", qty: 2, unit: 32, total: 64 }], subtotal: 64, freeDelivery: false }, MENU), /carrinho: P2 x2/, "código do cardápio de hoje");
});

test("mensagens longas são divididas no limite do WhatsApp", () => {
  const parts = chunks(("palavra ".repeat(1200)).trim());
  assert.ok(parts.length >= 3);
  assert.ok(parts.every((p) => p.length <= 4000));
});
