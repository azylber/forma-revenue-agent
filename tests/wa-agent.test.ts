import assert from "node:assert/strict";
import { test } from "node:test";
import { menuOrderMatches } from "../src/server/wa-agent";
import { orderComplete, orderSummary, priceOrder, type MenuItem, type OrderData } from "../src/domain/wa-order";
import {
  chunks, FIXED, handleCustomerMessages, isStrictOptOut, menuLink, nowSP, photoRule, stateLine, systemPrompt, toMessages,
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
    update: async (_id, patch) => { st.patches.push(patch); st.conv = { ...st.conv, ...(patch.status ? { status: patch.status } : {}), ...("order_data" in patch ? { orderData: patch.order_data ?? null } : {}), ...("order_status" in patch ? { orderStatus: patch.order_status ?? null } : {}), ...("handoff_at" in patch ? { handoffAt: patch.handoff_at ?? null } : {}), ...("order_dropped_at" in patch ? { orderDropped: !!patch.order_dropped_at } : {}), ...(patch.last_order ? { lastOrder: patch.last_order } : {}), ...("order_sent_at" in patch && patch.last_order ? { orderSent: !!patch.order_sent_at } : {}) }; },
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

test("carrinho: preços calculados aqui, e o resumo não é repetido a cada mensagem", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Ótima escolha!", cart: [{ id: "P1", qty: 2 }], stage: "montando" }, { reply: "Qual o endereço?", cart: [{ id: "P1", qty: 2 }], name: "Ana", stage: "montando" });
  await handleCustomerMessages([msg("quero 2 sopas detox")], repo, b.brain, NOW);
  assert.equal(st.sent[0], "Ótima escolha!\n\nNo pedido: 2x Sopa Detox de legumes (P1).", "sem resumo com preços no meio da conversa; o prato que entrou sai com o nome");
  assert.equal(st.conv.orderStatus, "building");
  assert.equal(st.conv.orderData?.subtotal, 40);
  await handleCustomerMessages([msg("sou a Ana")], repo, b.brain, NOW);
  assert.equal(st.sent[1], "Qual o endereço?", "carrinho igual: sem repetir o resumo");
  assert.equal(st.conv.orderData?.name, "Ana");
  assert.match(b.calls[1].messages.at(-1)!.content, /carrinho: P1 x2 \(Sopa Detox de legumes\); nome: -/, "o estado vai junto com a última mensagem");
});

test("pedido confirmado e completo vai para a equipe, com aviso", async () => {
  const { st, repo } = fakeRepo({}, { orderData: { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 5, unit: 32, total: 160 }], subtotal: 160, freeDelivery: true, name: "Ana" } });
  const b = brainOf({ reply: "Pedido anotado! A equipe confirma a entrega por aqui.", cart: [{ id: "P2", qty: 5 }], address: "Rua A, 10 - Tijuca", payment: "pix", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("pode ser pix")], repo, b.brain, NOW), ["order"]);
  assert.equal(st.conv.status, "human");
  assert.equal(st.conv.orderStatus, "handed_off");
  assert.match(st.sent[0], /Subtotal: \*R\$\s?160,00\*/);
  assert.match(st.sent[0], /Entrega: a taxa depende do endereço; eu confirmo pelo nosso WhatsApp principal \(grátis a partir de R\$\s?200,00\)/, "R$ 160 fica abaixo do frete grátis de R$ 200");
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

test("cardápio com fotos: até 5 fotos com nome e preço (sem código), só de pratos com foto; lista de categorias quando pedida", async () => {
  const { menuCategories, photoCaption, pickPhotos } = await import("../src/server/wa-agent");
  const menu: MenuItem[] = [
    { name: "Frango ao mel", price: 32, category: "frango", tags: ["sem_gluten"], weight: "400g", image: "https://cdn.awsli.com.br/300x300/a.jpg" },
    { name: "Strogonoff de frango", price: 32, category: "frango", tags: [], image: "https://cdn.awsli.com.br/300x300/b.jpg" },
    { name: "Frango sem foto", price: 30, category: "frango", tags: [] },
    { name: "Sopa Detox", price: 20, category: "cremes_sopas", tags: ["vegano"], image: "https://cdn.awsli.com.br/300x300/c.jpg" },
  ];
  assert.deepEqual(pickPhotos(menu, ["P1", "p2", "P3", "P1", "P99", "x", 4]).map((m) => m.name), ["Frango ao mel", "Strogonoff de frango"], "ignora sem foto, repetidos e códigos inválidos");
  assert.equal(pickPhotos(menu, Array(10).fill("P1").map((_, i) => `P${(i % 2) + 1}`)).length, 2);
  const cap = photoCaption(menu[0]);
  assert.equal(cap, "*Frango ao mel*\nR$ 32,00 · 400g · sem glúten".replace("R$ ", cap.includes("R$ ") ? "R$ " : "R$ "));
  assert.ok(!/P\d/.test(cap), "legenda sem código interno");
  assert.deepEqual(menuCategories(menu).map((c) => [c.title, c.count]), [["Frango", 3], ["Cremes e sopas", 1]]);

  // fluxo: pede categoria → lista; escolhe → texto curto + fotos
  const { st, repo } = fakeRepo();
  const images: { link: string; caption?: string }[] = [];
  const lists: { body: string; rows: { id: string; title: string }[] }[] = [];
  repo.menu = async () => menu;
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: `t${st.sent.length}` }; },
    sendImage: async (_to, link, caption) => { images.push({ link, caption }); return { wamid: `i${images.length}` }; },
    sendList: async (_to, body, _btn, rows) => { lists.push({ body, rows }); return { wamid: `l${lists.length}` }; },
  });
  const b = brainOf({ reply: "Claro! Qual tipo de prato você procura?", ask_category: true, photos: [] }, { reply: "Separei algumas opções de frango 👇 Qual você quer?", photos: ["P1", "P2", "P3"], ask_category: false });
  assert.deepEqual(await handleCustomerMessages([msg("quero ver o cardápio")], repo, b.brain, NOW), ["replied"]);
  assert.equal(lists.length, 1);
  assert.equal(lists[0].body, "Claro! Qual tipo de prato você procura?");
  assert.deepEqual(lists[0].rows.map((r) => r.title), ["Frango", "Cremes e sopas"]);
  assert.equal(st.sent.length, 0, "a resposta vai dentro da lista, sem texto duplicado");
  assert.deepEqual(await handleCustomerMessages([msg("Frango", undefined, { kind: "interactive" })], repo, b.brain, NOW), ["replied"]);
  assert.deepEqual(st.sent, ["Separei algumas opções de frango 👇 Qual você quer?"]);
  assert.deepEqual(images.map((i) => i.link), ["https://cdn.awsli.com.br/300x300/a.jpg", "https://cdn.awsli.com.br/300x300/b.jpg"]);
  assert.ok(images.every((i) => i.caption && !/P\d/.test(i.caption)));
  assert.ok(st.history.some((h) => h.author === "agent" && h.body.startsWith("[foto] Frango ao mel")), "fotos ficam no histórico da conversa");
});

test("cardápio com fotos: sem suporte a foto/lista, cai para texto; foto que falha não derruba a resposta", async () => {
  const menu: MenuItem[] = [{ name: "Frango ao mel", price: 32, category: "frango", tags: [], image: "https://cdn.awsli.com.br/a.jpg" }, { name: "Sopa", price: 20, category: "cremes_sopas", tags: [] }];
  const plain = fakeRepo();
  plain.repo.menu = async () => menu;
  const b1 = brainOf({ reply: "Qual tipo você procura?", ask_category: true, photos: ["P1"] });
  assert.deepEqual(await handleCustomerMessages([msg("cardápio")], plain.repo, b1.brain, NOW), ["replied"]);
  assert.deepEqual(plain.st.sent, ["Qual tipo você procura?"]);
  const broken = fakeRepo();
  broken.repo.menu = async () => menu;
  broken.repo.sender = async () => ({ sendText: async (_to, body) => { broken.st.sent.push(body); return { wamid: "t" }; }, sendImage: async () => { throw new Error("media fail"); } });
  const b2 = brainOf({ reply: "Olha essa opção 👇", photos: ["P1"] });
  assert.deepEqual(await handleCustomerMessages([msg("frango")], broken.repo, b2.brain, NOW), ["replied"]);
  assert.deepEqual(broken.st.sent, ["Olha essa opção 👇"]);
});

test("instruções: mensagens curtas, sem códigos para o cliente, fotos marcadas no cardápio", () => {
  const p = systemPrompt([{ name: "Frango ao mel", price: 32, category: "frango", tags: [], image: "https://cdn.awsli.com.br/a.jpg" }], { catalogClient: "leveamesa", teamNote: null });
  assert.match(p, /Códigos que começam com P seguido de número são internos/);
  assert.match(p, /Nunca mande o cardápio inteiro em texto/);
  assert.match(p, /P1 \| Frango ao mel \| .* \| foto/);
  assert.match(p, /leveamesa\.com\.br/);
});

test("instruções: sem fotos no cardápio, sugere até 5 pratos em texto e não promete fotos", () => {
  const p = systemPrompt([{ name: "Frango ao mel", price: 32, category: "frango", tags: [] }], { catalogClient: "leveamesa", teamNote: null });
  assert.match(p, /sugira no máximo 5 pratos/);
  assert.doesNotMatch(p, /Separei algumas opções/);
});

test("pedido já passado para a equipe: ao voltar para o agente, o carrinho começa vazio (sem resumo antigo)", async () => {
  const old: OrderData = { ...priceOrder(MENU, [{ id: "P2", qty: 1 }]), name: "Ana", address: "Rua A, 1", payment: "pix" };
  const { st, repo } = fakeRepo({}, { status: "bot", orderData: old, orderStatus: "handed_off", handoffAt: NOW.toISOString() });
  const b = brainOf({ reply: "Claro! Qual tipo de prato você procura?", ask_category: true });
  assert.deepEqual(await handleCustomerMessages([msg("me mostra o cardápio")], repo, b.brain, NOW), ["replied"]);
  assert.deepEqual(st.sent, ["Claro! Qual tipo de prato você procura?"], "sem o resumo do pedido anterior");
  assert.match(b.calls[0].messages.at(-1)!.content, /carrinho: vazio/);
  assert.ok(st.patches.some((p) => p.order_data === null && p.order_status === null));
});

test("atendimento humano pelo WhatsApp principal: pedido fechado manda botão com o pedido escrito e a conversa segue com o agente", async () => {
  const { st, repo } = fakeRepo();
  const ctas: { body: string; label: string; url: string }[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: `t${st.sent.length}` }; },
    sendCta: async (_to, body, label, url) => { ctas.push({ body, label, url }); return { wamid: `c${ctas.length}` }; },
  });
  const b = brainOf({ reply: "Pedido anotado, Ana! 😊", cart: [{ id: "P2", qty: 1 }], name: "Ana", address: "Rua A, 1", payment: "cartao_entrega", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("confirmo")], repo, b.brain, NOW), ["replied"], "R$ 32 está abaixo do pedido mínimo de R$ 35: não fecha");
  assert.match(st.sent.at(-1)!, /pedido mínimo é de R\$\s?35,00\. Seu pedido está em R\$\s?32,00, faltam \*R\$\s?3,00\*/);
  assert.equal(st.notices.length, 0, "a equipe não recebe pedido abaixo do mínimo");
  st.sent.length = 0; st.history.length = 0;
  const bOk = brainOf({ reply: "Pedido anotado, Ana! 😊", cart: [{ id: "P2", qty: 2 }], name: "Ana", address: "Rua A, 1", payment: "cartao_entrega", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("então manda 2")], repo, bOk.brain, NOW), ["order"]);
  assert.equal(ctas.length, 1);
  assert.equal(ctas[0].label, "Enviar pedido");
  const u = new URL(ctas[0].url);
  assert.equal(u.origin + u.pathname, "https://wa.me/5521968757990", "WhatsApp principal da Leve à Mesa");
  const text = u.searchParams.get("text")!;
  assert.match(text, /^🤖 \*Encaminhado pelo atendente virtual da Leve à Mesa\*\nOlá! Quero confirmar meu pedido \(#C1\):/);
  assert.match(text, /2x Carne com abobrinha — R\$\s?64,00/);
  assert.match(text, /Nome: Ana\nEndereço: Rua A, 1\nPagamento: Cartão na entrega/);
  assert.equal(st.conv.status, "bot", "não trava com a equipe");
  assert.equal(st.conv.orderStatus, "handed_off");
  assert.equal(st.notices.length, 1, "o painel continua sabendo");
  // próxima mensagem: o agente responde, com carrinho novo
  const b2 = brainOf({ reply: "Oi de novo! Quer pedir mais alguma coisa?" });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], repo, b2.brain, NOW), ["replied"]);
  assert.match(b2.calls[0].messages.at(-1)!.content, /carrinho: vazio/);
});

test("atendimento humano pelo WhatsApp principal: pedido de pessoa leva o assunto; falha da IA manda o botão; sem botão vira link em texto", async () => {
  const mk = (failCta = false) => {
    const w = fakeRepo();
    const ctas: { body: string; label: string; url: string }[] = [];
    w.repo.sender = async () => ({
      sendText: async (_to, body) => { w.st.sent.push(body); return { wamid: "t" }; },
      sendCta: async (_to, body, label, url) => { if (failCta) throw new Error("cta"); ctas.push({ body, label, url }); return { wamid: "c" }; },
    });
    return { ...w, ctas };
  };
  const a = mk();
  const b = brainOf({ reply: "Claro, vou te passar o contato da equipe 😊", handoff: true, handoff_reason: "quer trocar um prato do pedido de ontem" });
  assert.deepEqual(await handleCustomerMessages([msg("quero falar com alguém")], a.repo, b.brain, NOW), ["handoff"]);
  assert.deepEqual(a.st.sent, [], "uma mensagem só: a do botão (a frase que só anuncia o contato não vai separada)");
  assert.equal(a.ctas[0].body, FIXED.personLink);
  assert.equal(a.ctas[0].label, "Falar com a gente");
  assert.equal(new URL(a.ctas[0].url).searchParams.get("text"), "🤖 *Encaminhado pelo atendente virtual da Leve à Mesa*\nOlá! Vim do atendimento automático e preciso falar com alguém da equipe (#C1). Assunto: quer trocar um prato do pedido de ontem. Nome: Ana.");
  assert.equal(a.st.conv.status, "bot");

  const f = mk();
  const broken: Brain = async () => { throw new Error("AI provider error 400"); };
  // (desde 28/12/2026 um "oi" sozinho recebe a saudação do sistema, sem IA; a falha é testada com um pedido)
  assert.deepEqual(await handleCustomerMessages([msg("quero dois frangos")], f.repo, broken, NOW), ["handoff"]);
  assert.equal(f.st.sent.length, 0, "na falha vai só o botão");
  assert.equal(f.ctas[0].body, FIXED.fallbackLink);
  assert.doesNotMatch(new URL(f.ctas[0].url).searchParams.get("text")!, /Assunto/, "falha técnica não vira assunto");

  const t = mk(true);
  await handleCustomerMessages([msg("quero falar com alguém")], t.repo, brainOf({ reply: "Claro!", handoff: true, handoff_reason: "dúvida" }).brain, NOW);
  assert.match(t.st.sent.at(-1)!, /https:\/\/wa\.me\/5521968757990\?text=/, "sem botão, manda o link em texto");
});

test("WhatsApp principal: vem do modelo da empresa; inválido ou vazio mantém a equipe no painel", async () => {
  const { humanWhatsappOf } = await import("../src/server/wa-agent");
  assert.equal(humanWhatsappOf({ catalogClient: "leveamesa", flow: null }), "5521968757990");
  assert.equal(humanWhatsappOf({ catalogClient: null, flow: { status: "active", params: { humanWhatsapp: "(11) 98888-7777" } } }), "5511988887777");
  assert.equal(humanWhatsappOf({ catalogClient: null, flow: { status: "active", params: { humanWhatsapp: "123" } } }), null);
  assert.equal(humanWhatsappOf({ catalogClient: null, flow: null }), null);
  const p = systemPrompt(MENU, { catalogClient: "leveamesa", teamNote: null });
  assert.match(p, /botão para o WhatsApp da equipe/);
});

test("códigos da loja: o cliente pede por F77/f300/PC2 e o pedido sai com o código e o nome certos", async () => {
  const { menuCodes } = await import("../src/domain/wa-order");
  const menu: MenuItem[] = [
    { name: "Frango ao mel", price: 32, category: "frango", tags: [], code: "F77" },
    { name: "PF Natureba", price: 32, category: "frango", tags: [], code: "f300" },
    { name: "Pacote Leve Clássicos (10 pratos)", price: 291.6, category: "pacotes", tags: [], code: "PC2" },
    { name: "Sem código", price: 20, category: "cremes_sopas", tags: [] },
    { name: "Código repetido A", price: 20, category: "x", tags: [], code: "X1" },
    { name: "Código repetido B", price: 20, category: "x", tags: [], code: "x1" },
  ];
  const codes = menuCodes(menu);
  assert.deepEqual(codes.slice(0, 3), ["F77", "f300", "PC2"]);
  assert.match(codes[3], /^P\d+$/, "sem código da loja: código interno");
  assert.ok(/^P\d+$/.test(codes[4]) && /^P\d+$/.test(codes[5]) && codes[4] !== codes[5], "código repetido na loja não é usado");
  const p = priceOrder(menu, [{ id: "f77", qty: 2 }, { id: "F300", qty: 1 }, { id: "pc2", qty: 1 }, { id: "F99", qty: 1 }]);
  assert.deepEqual(p.lines.map((l) => [l.id, l.name, l.qty]), [["F77", "Frango ao mel", 2], ["f300", "PF Natureba", 1], ["PC2", "Pacote Leve Clássicos (10 pratos)", 1]]);
  assert.deepEqual(p.dropped, ["F99"]);
  assert.match(systemPrompt(menu, { catalogClient: "leveamesa", teamNote: null }), /^F77 \| Frango ao mel/m);
});

test("o de sempre: oferece repetir com botões e 'Sim, manda' fecha o pedido com os preços de hoje, sem IA", async () => {
  const menu: MenuItem[] = [{ name: "Pacote Leve Clássicos (10 pratos)", price: 291.6, category: "pacotes", tags: [], code: "PC2" }, { name: "Frango ao mel", price: 32, category: "frango", tags: [], code: "F77" }];
  const last: OrderData = { lines: [{ id: "P36", name: "Pacote Leve Clássicos (10 pratos)", qty: 1, unit: 280, total: 280 }], subtotal: 280, freeDelivery: true, name: "Adriano", address: "Rua Silva Castro, 40", payment: "cartao_entrega" };
  const { st, repo } = fakeRepo({}, { lastOrder: last });
  repo.menu = async () => menu;
  const buttons: { body: string; ids: string[] }[] = [];
  const ctas: string[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; },
    sendButtons: async (_to, body, b) => { buttons.push({ body, ids: b.map((x) => x.id) }); return { wamid: "b" }; },
    sendCta: async (_to, _b, _l, url) => { ctas.push(url); return { wamid: "c" }; },
  });
  const b = brainOf({ reply: "Oi, Adriano! Vai o de sempre, 1 Pacote Leve Clássicos, no mesmo endereço?", offer_repeat: true });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], repo, b.brain, NOW), ["replied"]);
  assert.match(b.calls[0].messages.at(-1)!.content, /último pedido deste cliente: PC2 x1 \(Pacote Leve Clássicos \(10 pratos\)\).*endereço: Rua Silva Castro, 40/);
  assert.deepEqual(buttons, [{ body: "Oi, Adriano! Vai o de sempre, 1 Pacote Leve Clássicos, no mesmo endereço?", ids: ["repeat:yes", "repeat:change"] }]);
  assert.equal(st.sent.length, 0);
  // toca em "Sim, manda": sem IA
  const none = brainOf();
  assert.deepEqual(await handleCustomerMessages([msg("Sim, manda", undefined, { kind: "interactive", payload: "repeat:yes" })], repo, none.brain, NOW), ["order"]);
  assert.equal(none.calls.length, 0, "não chama a IA");
  assert.match(st.sent[0], /Repeti seu último pedido/);
  assert.doesNotMatch(st.sent[0], /Resumo do pedido/, "sem repetir o pedido (ele vai na mensagem pronta)");
  assert.match(new URL(ctas[0]).searchParams.get("text")!, /1x Pacote Leve Clássicos \(10 pratos\) — R\$\s?291,60/, "preço de hoje");
  assert.match(new URL(ctas[0]).searchParams.get("text")!, /Endereço: Rua Silva Castro, 40/);
  assert.equal(st.conv.orderStatus, "handed_off");
  assert.ok(st.patches.some((p) => p.last_order?.subtotal === 291.6), "atualiza o último pedido");
});

test("o de sempre: prato que saiu do cardápio não repete sozinho (a IA conduz)", async () => {
  const { repeatOrder } = await import("../src/server/wa-agent");
  const last: OrderData = { lines: [{ id: "F1", name: "Prato que saiu", qty: 1, unit: 30, total: 30 }], subtotal: 30, freeDelivery: false, name: "Ana", address: "Rua A", payment: "pix" };
  assert.equal(repeatOrder(last, MENU, 150), null);
  assert.equal(repeatOrder({ ...last, lines: [{ id: "P2", name: "Carne com abobrinha", qty: 1, unit: 30, total: 30 }], address: undefined }, MENU, 150), null, "sem endereço não fecha sozinho");
  assert.equal(repeatOrder({ ...last, lines: [{ id: "P2", name: "Carne com abobrinha", qty: 1, unit: 30, total: 30 }] }, MENU, 150)?.subtotal, 32);
});

test("cardápio: com página de cardápio, o agente manda o botão Ver cardápio (não a lista); o pedido que volta da página vira carrinho", async () => {
  const { st, repo } = fakeRepo();
  const ctas: { body: string; label: string; url: string }[] = [];
  const lists: unknown[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; },
    sendCta: async (_to, body, label, url) => { ctas.push({ body, label, url }); return { wamid: "c" }; },
    sendList: async () => { lists.push(1); return { wamid: "l" }; },
  });
  const b = brainOf({ reply: "Claro! Toca no botão pra ver o cardápio com fotos, ou me manda aqui o código ou o nome dos pratos 😊", ask_category: true });
  assert.deepEqual(await handleCustomerMessages([msg("me manda o cardápio")], repo, b.brain, NOW), ["replied"]);
  assert.deepEqual(ctas.map((c) => [c.label, c.url]), [["Ver cardápio", "https://app.agentsbyforma.com/cardapio/leveamesa"]]);
  assert.equal(lists.length, 0, "sem lista de categorias");
  assert.equal(st.sent.length, 0);
  assert.match(b.calls[0].system, /botão "Ver cardápio"/);
  assert.match(b.calls[0].system, /Quero fazer este pedido pelo cardápio/);
});

test("velocidade: marca como lida e mostra digitando antes de chamar a IA; falha no digitando não atrapalha", async () => {
  const { st, repo } = fakeRepo();
  const order: string[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { order.push("send"); st.sent.push(body); return { wamid: "t" }; },
    markReadTyping: async (wamid) => { order.push(`typing:${wamid}`); },
  });
  const brain: Brain = async () => { order.push("ai"); return { data: turn({ reply: "Oi!" }), usage: { input: 1, output: 1 } }; };
  await handleCustomerMessages([msg("oi", "wamid.X")], repo, brain, NOW);
  assert.deepEqual(order, ["typing:wamid.X", "ai", "send"]);
  const broken = fakeRepo();
  broken.repo.sender = async () => ({ sendText: async (_to, body) => { broken.st.sent.push(body); return { wamid: "t" }; }, markReadTyping: async () => { throw new Error("meta"); } });
  assert.deepEqual(await handleCustomerMessages([msg("oi")], broken.repo, brainOf({ reply: "Oi!" }).brain, NOW), ["replied"]);
  assert.deepEqual(broken.st.sent, ["Oi!"]);
});

test("velocidade: o atendente usa o modelo rápido (configurável)", async () => {
  const { attendantModel } = await import("../src/server/wa-agent");
  const prev = process.env.WA_CLAUDE_MODEL;
  delete process.env.WA_CLAUDE_MODEL;
  assert.equal(attendantModel(), "claude-haiku-5-5");
  process.env.WA_CLAUDE_MODEL = "claude-sonnet-5-5";
  assert.equal(attendantModel(), "claude-sonnet-5-5");
  if (prev === undefined) delete process.env.WA_CLAUDE_MODEL; else process.env.WA_CLAUDE_MODEL = prev;
});

test("fechamento com botões: pagamento, mesmo endereço e confirmar (resumo só uma vez); toque em Confirmar fecha sem IA", async () => {
  const menu: MenuItem[] = [{ name: "Frango ao mel", price: 32, category: "frango", tags: [], code: "F77" }];
  const last: OrderData = { lines: [{ id: "F77", name: "Frango ao mel", qty: 1, unit: 32, total: 32 }], subtotal: 32, freeDelivery: false, name: "Adriano", address: "Rua Silva Castro, 40", payment: "pix" };
  const { st, repo } = fakeRepo({}, { lastOrder: last });
  repo.menu = async () => menu;
  const sentButtons: { body: string; ids: string[] }[] = [];
  const ctas: string[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; },
    sendButtons: async (_to, body, b) => { sentButtons.push({ body, ids: b.map((x) => x.id) }); return { wamid: "b" }; },
    sendCta: async (_to, _b, _l, url) => { ctas.push(url); return { wamid: "c" }; },
  });
  // 1) pedido da página → pergunta mesmo endereço
  const b = brainOf(
    { reply: "Anotei 5 Frango ao mel! Posso entregar no mesmo endereço?", cart: [{ id: "F77", qty: 5 }], name: "Adriano", stage: "montando", ask: "address_same" },
    { reply: "Como prefere pagar?", cart: [{ id: "F77", qty: 5 }], stage: "montando", ask: "payment" },
    { reply: "Tudo certo?", cart: [{ id: "F77", qty: 5 }], stage: "montando", ask: "confirm" },
  );
  await handleCustomerMessages([msg("Olá! Quero fazer este pedido pelo cardápio:\n5x F77 Frango ao mel")], repo, b.brain, NOW);
  assert.deepEqual(sentButtons[0].ids, ["addr:same", "addr:new"]);
  assert.doesNotMatch(sentButtons[0].body, /Resumo do pedido/);
  // Adriano 29/12: o cliente acabou de mandar o pedido; não repete o que anotou, só pergunta do endereço.
  assert.equal(sentButtons[0].body, "Posso entregar no mesmo endereço do último pedido?\n\n📍 Rua Silva Castro, 40");
  // 2) toca "Mesmo endereço": aplicado sem depender da IA
  await handleCustomerMessages([msg("Mesmo endereço", undefined, { kind: "interactive", payload: "addr:same" })], repo, b.brain, NOW);
  assert.equal(st.conv.orderData?.address, "Rua Silva Castro, 40");
  assert.deepEqual(sentButtons[1].ids, ["pay:pix", "pay:link", "pay:cartao_entrega"]);
  // 3) toca "Cartão na entrega" → confirmação com o resumo (única vez)
  await handleCustomerMessages([msg("Cartão na entrega", undefined, { kind: "interactive", payload: "pay:cartao_entrega" })], repo, b.brain, NOW);
  assert.equal(st.conv.orderData?.payment, "cartao_entrega");
  assert.deepEqual(sentButtons[2].ids, ["confirm:yes", "confirm:change"]);
  assert.match(sentButtons[2].body, /Resumo do pedido[\s\S]*5x Frango ao mel — R\$\s?160,00[\s\S]*Pagamento: Cartão na entrega/);
  // 4) toca "Confirmar pedido" → fecha sem IA
  const callsBefore = b.calls.length;
  assert.deepEqual(await handleCustomerMessages([msg("Confirmar pedido", undefined, { kind: "interactive", payload: "confirm:yes" })], repo, b.brain, NOW), ["order"]);
  assert.equal(b.calls.length, callsBefore, "não chama a IA");
  assert.doesNotMatch(st.sent.join("\n"), /Pedido confirmado/, "Adriano 29/12: nada de 'Pedido confirmado' antes do botão de enviar");
  assert.match(new URL(ctas[0]).searchParams.get("text")!, /5x Frango ao mel[\s\S]*Endereço: Rua Silva Castro, 40[\s\S]*Pagamento: Cartão na entrega/);
  assert.equal(st.sent.filter((t) => /Resumo do pedido/.test(t)).length, 0, "nenhum texto solto com o resumo");
});

test("fechamento com botões: pergunta que não cabe no estado vira texto normal", async () => {
  const { askButtons } = await import("../src/server/wa-agent");
  const empty: OrderData = { lines: [], subtotal: 0, freeDelivery: false };
  const some: OrderData = { lines: [{ id: "P1", name: "x", qty: 1, unit: 10, total: 10 }], subtotal: 10, freeDelivery: false };
  assert.equal(askButtons("payment", empty, null, {}), null);
  assert.equal(askButtons("address_same", some, null, {}), null, "sem endereço anterior");
  assert.equal(askButtons("confirm", some, null, {}), null, "incompleto não confirma");
  assert.deepEqual(askButtons("payment", some, null, { flow: { status: "active", params: { payments: ["pix"] } } })!.map((b) => b.id), ["pay:pix", "pay:outro"]);
});

test("Leve à Mesa: botão Link de pagamento grava a forma e a observação para a equipe", async () => {
  const { st, repo } = fakeRepo({}, { orderData: { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 7, unit: 32, total: 224 }], subtotal: 224, freeDelivery: true, name: "Ana", address: "Rua A, 10" } });
  const b = brainOf({ reply: "Perfeito!", cart: [{ id: "P2", qty: 7 }], ask: "confirm", stage: "montando" });
  await handleCustomerMessages([msg("Link de pagamento", undefined, { kind: "interactive", payload: "pay:link" })], repo, b.brain, NOW);
  assert.equal(st.conv.orderData!.payment, "outro");
  assert.match(st.conv.orderData!.notes ?? "", /link de pagamento \(crédito\/débito\)/);
});

test("prompt da Leve: boas-vindas calorosas, frete R$ 200, link de pagamento, cupons e nada de negar o que não sabe", () => {
  const p = systemPrompt([], { catalogClient: "leveamesa", teamNote: null, flow: null });
  assert.match(p, /Que bom ter você por aqui/);
  assert.match(p, /grátis a partir de R\$\s?200,00/);
  assert.match(p, /link de pagamento no crédito ou débito/);
  assert.match(p, /não diga que não existe cupom/);
  assert.match(p, /não diga que não existe nem que existe/);
  assert.match(p, /Nunca prometa mandar algo depois/);
  assert.doesNotMatch(p, /R\$ 150/);
  assert.match(p, /nunca \\?"bem-vindo/);
  assert.match(p, /você não passa chave nem código/);
  assert.match(p, /plano alimentar[\s\S]*até 24h/);
  assert.match(p, /não fazemos troca de ingredientes/);
  assert.match(p, /"Mudar algo"[^\n]*ask_category=true[^\n]*Não ofereça a equipe/);
  assert.match(p, /informe só os que estiverem no RECADO DA EQUIPE/);
  assert.match(photoRule([{ name: "X", price: 1, category: "carnes", tags: [], image: "https://a/b.jpg" } as unknown as MenuItem]), /escreva os mesmos pratos, um por linha/);
});

test("estado do pedido leva dia e hora de Brasília", () => {
  assert.match(nowSP(new Date("2026-12-16T19:20:00Z")), /quarta-feira.*16:20/);
});

test("Leve à Mesa: Confirmar pedido com Pix e entrega grátis envia a chave e o copia e cola antes do botão da equipe", async () => {
  const order = { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 7, unit: 32, total: 224 }], subtotal: 224, freeDelivery: true, name: "Ana", address: "Rua A, 10", payment: "pix" as const };
  const { st, repo } = fakeRepo({}, { orderData: order });
  const b = brainOf({ reply: "x", cart: [], stage: "conversa" });
  await handleCustomerMessages([msg("Confirmar pedido", undefined, { kind: "interactive", payload: "confirm:yes" })], repo, b.brain, NOW);
  const all = st.sent.join("\n---\n");
  assert.match(all, /Pagamento por Pix[\s\S]*Valor: \*R\$\s?224,00\*/);
  assert.match(all, /000201.*br\.gov\.bcb\.pix.*5406224\.00.*6304[0-9A-F]{4}/);
});

test("arquivo ou foto (ex.: plano alimentar): leva direto à equipe com botão, sem chamar a IA", async () => {
  const { st, repo } = fakeRepo();
  const ctas: { body: string; label: string; url: string }[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: `t${st.sent.length}` }; },
    sendCta: async (_to, body, label, url) => { ctas.push({ body, label, url }); return { wamid: "c" }; },
  });
  const b = brainOf({ reply: "x", cart: [], stage: "conversa" });
  assert.deepEqual(await handleCustomerMessages([msg("[document]", undefined, { kind: "document" })], repo, b.brain, NOW), ["handoff"]);
  assert.equal(st.sent.length, 0, "uma mensagem só: a do botão");
  assert.equal(ctas[0].body, FIXED.file);
  assert.equal(ctas[0].label, "Falar com a gente");
  assert.match(new URL(ctas[0].url).searchParams.get("text")!, /plano alimentar/);
  assert.equal(b.calls.length, 0);
});

test("cardápio filtrado: link abre na etiqueta ou categoria certa; valor desconhecido abre completo", () => {
  const page = "https://app.agentsbyforma.com/cardapio/leveamesa";
  assert.equal(menuLink(page, "low_carb"), `${page}?tag=low_carb`);
  assert.equal(menuLink(page, "Frango"), `${page}?cat=frango`);
  assert.equal(menuLink(page, "qualquer coisa"), page);
  assert.equal(menuLink(page, null), page);
});

test("sugestão com objetivo: botão Ver cardápio já filtrado e as fotos vão junto", async () => {
  const { st, repo } = fakeRepo();
  repo.menu = async () => [{ name: "Frango low carb", price: 32, category: "frango", tags: ["low_carb"], code: "F1", image: "https://cdn.awsli.com.br/a.jpg" } as MenuItem];
  const ctas: string[] = []; const photos: string[] = [];
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; },
    sendCta: async (_to, _b, _l, url) => { ctas.push(url); return { wamid: "c" }; },
    sendImage: async (_to, link) => { photos.push(link); return { wamid: "i" }; },
  });
  const b = brainOf({ reply: "Separei opções low carb 👇\nFrango low carb: R$ 32,00", cart: [], stage: "conversa", ask_category: true, menu_filter: "low_carb", photos: ["F1"] });
  await handleCustomerMessages([msg("quero perder gordura")], repo, b.brain, NOW);
  assert.match(ctas[0], /\/cardapio\/leveamesa\?tag=low_carb$/);
  assert.equal(photos.length, 1);
});

test("carrossel: sugestões vão numa mensagem só, com 'Quero este'; falha cai para texto e fotos; o toque vira pedido com o código", async () => {
  const { cardBody, carouselIntro, photoLink } = await import("../src/server/wa-agent");
  const menu: MenuItem[] = [
    { name: "Frango ao mel", price: 32, weight: "400g", category: "frango", tags: ["sem_gluten"], image: "https://cdn.awsli.com.br/300x300/a.jpg" },
    { name: "Frango acebolado", price: 32, category: "frango", tags: [], image: "https://cdn.awsli.com.br/300x300/b.jpg" },
    { name: "Sopa", price: 20, category: "cremes_sopas", tags: [] },
  ];
  assert.ok(cardBody({ ...menu[0], name: "x".repeat(300) }).length <= 160);
  assert.equal(cardBody(menu[0]).split("\n").length, 2);
  assert.match(photoLink(menu[0].image!), /^https:\/\/app\.agentsbyforma\.com\/api\/widget\/photo\?u=https%3A%2F%2Fcdn\.awsli\.com\.br/);
  assert.equal(carouselIntro("Separei opções de frango 👇\nFrango ao mel (R$ 32,00)\nQual deles?"), "Separei opções de frango 👇\nToque em *Quero este* ou me peça o cardápio completo.");
  assert.ok(carouselIntro("Adriano, que bom ter você por aqui! Já separei algumas opções de frango lá em cima 👇 Quer que eu monte?").length < 110);

  const ok = fakeRepo();
  const sentCards: { body: string; cards: { image: string; body: string; buttonId: string; buttonTitle: string }[] }[] = [];
  const ctas: string[] = []; const imgs: string[] = [];
  ok.repo.menu = async () => menu;
  ok.repo.sender = async () => ({
    sendText: async (_to, body) => { ok.st.sent.push(body); return { wamid: "t" }; },
    sendImage: async (_to, link) => { imgs.push(link); return { wamid: "i" }; },
    sendCarousel: async (_to, body, cards) => { sentCards.push({ body, cards }); return { wamid: "c" }; },
    sendCta: async (_to, body) => { ctas.push(body); return { wamid: "k" }; },
  });
  const b = brainOf({ reply: "Separei opções de frango 👇\nFrango ao mel (R$ 32,00)\nFrango acebolado (R$ 32,00)\nQual deles?", photos: ["P1", "P2"], ask_category: false });
  assert.deepEqual(await handleCustomerMessages([msg("me sugere frango")], ok.repo, b.brain, NOW), ["replied"]);
  assert.equal(sentCards.length, 1);
  assert.equal(sentCards[0].cards.length, 2);
  assert.ok(sentCards[0].cards.every((k) => k.buttonTitle === "Quero este" && /^add:[A-Z0-9]+$/.test(k.buttonId) && k.image.startsWith("https://app.agentsbyforma.com/api/widget/photo?u=")));
  assert.ok(!sentCards[0].body.includes("Frango acebolado"), "sem textão em cima do carrossel");
  assert.equal(ok.st.sent.length, 0); assert.equal(imgs.length, 0, "sem fotos soltas depois");
  assert.ok(ok.st.history.some((h) => h.author === "agent" && h.body.includes("[carrossel:") && h.body.includes("Frango acebolado")), "o histórico registra os pratos mostrados");

  // toque em "Quero este": a IA recebe o código do prato
  const b2 = brainOf({ reply: "Anotado!", photos: [] });
  await handleCustomerMessages([msg("Quero este", undefined, { kind: "interactive", payload: sentCards[0].cards[1].buttonId })], ok.repo, b2.brain, NOW);
  assert.ok(ok.st.history.some((h) => h.author === "customer" && /^Quero 1 do /.test(h.body)));

  // carrossel recusado pela Meta: texto completo + fotos, como antes
  const bad = fakeRepo(); const imgs2: string[] = [];
  bad.repo.menu = async () => menu;
  bad.repo.sender = async () => ({
    sendText: async (_to, body) => { bad.st.sent.push(body); return { wamid: "t" }; },
    sendImage: async (_to, link) => { imgs2.push(link); return { wamid: "i" }; },
    sendCarousel: async () => { throw new Error("unsupported"); },
  });
  const b3 = brainOf({ reply: "Separei opções 👇\nFrango ao mel (R$ 32,00)", photos: ["P1", "P2"] });
  assert.deepEqual(await handleCustomerMessages([msg("frango")], bad.repo, b3.brain, NOW), ["replied"]);
  assert.equal(bad.st.sent.length, 1); assert.equal(imgs2.length, 2);
});

test("desconto por quantidade da Leve: 10% de 10 a 14 pratos, 15% a partir de 15, pacote conta como 10 e entra pelo preço cheio", async () => {
  const { priceOrder, discountTier, orderSummary } = await import("../src/domain/wa-order");
  const { LEVE_DISCOUNT, stateLine, carouselIntro } = await import("../src/server/wa-agent");
  const menu: MenuItem[] = [
    { name: "Frango", price: 32, category: "frango", tags: [], code: "F1" },
    { name: "Carne", price: 34, category: "carnes", tags: [], code: "C1" },
    { name: "Pacote Clássicos (10 pratos)", price: 291.6, was: 324, category: "pacotes", tags: [], code: "PC2" },
    { name: "Pacote antigo", price: 280, category: "pacotes", tags: [], code: "PC9" },
  ];
  const R = LEVE_DISCOUNT;
  assert.equal(priceOrder(menu, [{ id: "F1", qty: 9 }], 200, R).discount, null, "9 pratos: sem desconto");
  const ten = priceOrder(menu, [{ id: "F1", qty: 5 }, { id: "C1", qty: 5 }], 200, R);
  assert.deepEqual([ten.discount?.pct, ten.discount?.full, ten.subtotal], [10, 330, 297]);
  assert.equal(priceOrder(menu, [{ id: "F1", qty: 15 }], 200, R).subtotal, 408, "15 pratos: 15%");
  // pacote sozinho: fica como está
  const pack = priceOrder(menu, [{ id: "PC2", qty: 1 }], 200, R);
  assert.deepEqual([pack.subtotal, pack.discount], [291.6, null]);
  // pacote + 5 avulsos = 15 pratos: preço cheio de tudo com 15%
  const mix = priceOrder(menu, [{ id: "PC2", qty: 1 }, { id: "F1", qty: 5 }], 200, R);
  assert.deepEqual([mix.discount?.dishes, mix.discount?.pct, mix.discount?.full, mix.subtotal], [15, 15, 484, 411.4]);
  // dois pacotes = 20 pratos: 15% sobre o preço cheio
  assert.equal(priceOrder(menu, [{ id: "PC2", qty: 2 }], 200, R).subtotal, 550.8);
  // pacote sem preço cheio conhecido nunca ganha desconto em dobro
  const old = priceOrder(menu, [{ id: "PC9", qty: 1 }, { id: "F1", qty: 5 }], 200, R);
  assert.equal(old.subtotal, 280 + 160 * 0.85);
  // sem regra (outras empresas): nada muda
  assert.equal(priceOrder(menu, [{ id: "F1", qty: 15 }], 200).subtotal, 480);
  assert.deepEqual(discountTier(R, 8), { pct: 0, next: { missing: 2, pct: 10 } });
  assert.deepEqual(discountTier(R, 15), { pct: 15, next: null });
  const o = { lines: mix.lines, subtotal: mix.subtotal, freeDelivery: true, discount: mix.discount };
  assert.match(orderSummary(o), /Desconto de 15% \(15 pratos\): −R\$\s?72,60\nSubtotal: \*R\$\s?411,40\*/);
  assert.match(stateLine({ lines: ten.lines, subtotal: ten.subtotal, freeDelivery: true, discount: ten.discount }, menu, null, R), /subtotal: R\$\s?297,00 \(já com 10% de desconto por quantidade, 10 pratos\); faltam 5 pratos para 15% de desconto/);
  assert.equal(carouselIntro("Separei opções low carb 👇", { layout: true, count: 5, packs: [{ meals: 10, each: 2, total: 297, pct: 10 }] }).replace(/\u00a0/g, " "),
    "Separei opções low carb.\n\nSão *5 pratos diferentes*:\n\n📦 *10 refeições — R$ 297,00*\n2 unidades de cada um dos 5 pratos sugeridos.\nR$ 29,70 por refeição · *10% OFF*\n\n👇 Confira os 5 pratos que selecionei para você!");
});

test("pacote montado: 5 sugestões com suggest_pack viram oferta de 2 de cada com o valor já com 10%", async () => {
  const menu: MenuItem[] = [1, 2, 3, 4, 5].map((i) => ({ name: `Prato ${i}`, price: 30, category: "frango", tags: ["low_carb"], code: `F${i}`, image: `https://cdn.awsli.com.br/300x300/${i}.jpg` }));
  const { st, repo } = fakeRepo({ catalogClient: "leveamesa" });
  const bodies: string[] = [];
  repo.menu = async () => menu;
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; },
    sendImage: async () => ({ wamid: "i" }),
    sendCarousel: async (_to, body) => { bodies.push(body); return { wamid: "c" }; },
  });
  const b = brainOf({ reply: "Separei opções low carb pra você 👇\nPrato 1 (R$ 30,00)", photos: ["F1", "F2", "F3", "F4", "F5"], suggest_pack: true });
  assert.deepEqual(await handleCustomerMessages([msg("quero perder gordura")], repo, b.brain, NOW), ["replied"]);
  assert.match(bodies[0], /📦 \*10 refeições — R\$\s?270,00\*\n2 unidades de cada um dos 5 pratos sugeridos\.\nR\$\s?27,00 por refeição · \*10% OFF\*/);
  assert.match(bodies[0], /📦 \*15 refeições — R\$\s?382,50\*\n3 unidades de cada um dos 5 pratos sugeridos\.\nR\$\s?25,50 por refeição · \*15% OFF\*/);
  assert.doesNotMatch(bodies[0], /\d de cada \(|Responda|Toque em|prato quente/, "sem expressões soltas nem instruções de uso");
  assert.ok(st.history.some((h) => h.body.includes("[pacotes oferecidos com esses 5 pratos: 10 refeições = 2 unidades de cada; 15 refeições = 3 unidades de cada]")));
  // sem botões neste remetente, a pergunta dos pacotes vai em texto
  assert.deepEqual(st.sent, ["Prefere o pacote de 10, de 15 ou quer montar o seu?"]);
});

// ───────────── taxa de entrega por distância (Leve à Mesa) ─────────────
const ORIGIN = { lat: -22.9130, lng: -43.2130 };
const at = (km: number) => ({ ok: true as const, point: { lat: ORIGIN.lat + km / 111.195, lng: ORIGIN.lng }, label: "" });
const withGeo = (repo: WaRepo, where: (address: string) => ReturnType<typeof at> | { ok: false; why: "not_found" | "unavailable" }) => {
  const asked: string[] = [];
  repo.locate = async (a) => { asked.push(a); return /Matoso/.test(a) ? { ok: true, point: ORIGIN, label: "saída" } : where(a); };
  return asked;
};
const small = { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 2, unit: 32, total: 64 }], subtotal: 64, freeDelivery: false, name: "Ana", address: "Rua Barão de Mesquita, 314, Tijuca", payment: "pix" as const };
const confirm = () => msg("Confirmar pedido", undefined, { kind: "interactive", payload: "confirm:yes" });

test("entrega a 3 km: taxa de R$ 6,90 no resumo e o Pix já sai com o total", async () => {
  const { st, repo } = fakeRepo({}, { orderData: small });
  withGeo(repo, () => at(3));
  await handleCustomerMessages([confirm()], repo, brainOf({ reply: "x" }).brain, NOW);
  const all = st.sent.join("\n---\n");
  assert.match(all, /Pagamento por Pix[\s\S]*Valor: \*R\$\s?70,90\* \(já com a entrega de R\$\s?6,90\)/);
  assert.match(st.notices.join("\n"), /entrega R\$\s?6,90 \(3,0 km\) · total R\$\s?70,90/);
  assert.deepEqual(st.conv.lastOrder?.delivery ?? st.conv.orderData?.delivery, { kind: "fee", fee: 6.9, km: 3, address: small.address, minOrder: 35 });
});
test("entrega a 8 km: R$ 9,90; a 12 km o pedido mínimo é R$ 300 e abaixo disso não fecha", async () => {
  const a = fakeRepo({}, { orderData: small }); withGeo(a.repo, () => at(8));
  await handleCustomerMessages([confirm()], a.repo, brainOf({ reply: "x" }).brain, NOW);
  assert.match(a.st.sent.join("\n"), /Valor: \*R\$\s?73,90\*/);
  const b = fakeRepo({}, { orderData: small }); withGeo(b.repo, () => at(12));
  await handleCustomerMessages([confirm()], b.repo, brainOf({ reply: "x" }).brain, NOW);
  assert.doesNotMatch(b.st.sent.join("\n"), /Pagamento por Pix|Pedido confirmado/);
  assert.match(b.st.sent.join("\n"), /para o seu endereço o pedido mínimo é de R\$\s?300,00\. Seu pedido está em R\$\s?64,00, faltam \*R\$\s?236,00\*/);
  assert.equal(b.st.notices.length, 0);
});
test("acima de 10 km: pedido de R$ 300 ou mais fecha sem taxa e o Pix sai com o total; endereço não localizado não vira chute", async () => {
  const big = { ...small, lines: [{ id: "P2", name: "Carne com abobrinha", qty: 7, unit: 32, total: 224 }], subtotal: 224, freeDelivery: true };
  const near = fakeRepo({}, { orderData: big }); withGeo(near.repo, () => at(9));
  await handleCustomerMessages([confirm()], near.repo, brainOf({ reply: "x" }).brain, NOW);
  assert.match(near.st.sent.join("\n"), /Valor: \*R\$\s?224,00\*/);
  const far = fakeRepo({}, { orderData: big }); withGeo(far.repo, () => at(14));
  await handleCustomerMessages([confirm()], far.repo, brainOf({ reply: "x" }).brain, NOW);
  assert.doesNotMatch(far.st.sent.join("\n"), /Pagamento por Pix/);
  assert.match(far.st.sent.join("\n"), /faltam \*R\$\s?76,00\*/);
  const huge = { ...small, lines: [{ id: "P2", name: "Carne com abobrinha", qty: 10, unit: 32, total: 320 }], subtotal: 320, freeDelivery: true };
  const farOk = fakeRepo({}, { orderData: huge }); withGeo(farOk.repo, () => at(14));
  assert.deepEqual(await handleCustomerMessages([confirm()], farOk.repo, brainOf({ reply: "x" }).brain, NOW), ["order"]);
  assert.match(farOk.st.sent.join("\n"), /Pagamento por Pix[\s\S]*Valor: \*R\$\s?320,00\*/);
  assert.match(farOk.st.notices.join("\n"), /entrega sem taxa \(14,0 km, pedido mínimo R\$\s?300,00\)/);
  const lost = fakeRepo({}, { orderData: small }); withGeo(lost.repo, () => ({ ok: false, why: "not_found" }));
  await handleCustomerMessages([confirm()], lost.repo, brainOf({ reply: "x" }).brain, NOW);
  assert.doesNotMatch(lost.st.sent.join("\n"), /Pagamento por Pix/);
  assert.match(lost.st.notices.join("\n"), /taxa de entrega a confirmar \(distância não calculada\)/);
});
test("o endereço é localizado uma vez; o resumo de confirmação mostra taxa e total; a IA recebe a taxa no estado", async () => {
  const { st, repo } = fakeRepo({});
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "o" }; }, sendButtons: async (_to, body) => { st.sent.push(body); return { wamid: "b" }; } });
  const asked = withGeo(repo, () => at(3));
  const b = brainOf({ reply: "Qual a forma de pagamento?", cart: [{ id: "P2", qty: 2 }], name: "Ana", address: "Rua Barão de Mesquita, 314, Tijuca", stage: "montando" },
    { reply: "Confere?", cart: [{ id: "P2", qty: 2 }], name: "Ana", address: "Rua Barão de Mesquita, 314, Tijuca", payment: "pix", stage: "montando", ask: "confirm" });
  await handleCustomerMessages([msg("2 carnes, Ana, Rua Barão de Mesquita 314 Tijuca")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("pix")], repo, b.brain, NOW);
  assert.equal(asked.filter((x) => /Mesquita/.test(x)).length, 1, "mesmo endereço não é localizado de novo");
  assert.match(st.sent[st.sent.length - 1], /Entrega: R\$\s?6,90\nTotal: \*R\$\s?70,90\*/);
  assert.match(JSON.stringify(b.calls[1].messages), /taxa de entrega: entrega R\$\s?6,90 \(3,0 km\); total com entrega: R\$\s?70,90/);
  assert.match(b.calls[0].system, /até 6 km R\$ 6,90; de 6 a 10 km R\$ 9,90/);
});
test("Niterói vai para a equipe sem localizar; serviço fora do ar é tentado de novo na mensagem seguinte", async () => {
  const n = fakeRepo({}, { orderData: { ...small, address: "Rua Gavião Peixoto, 30, Icaraí, Niterói" } });
  const asked = withGeo(n.repo, () => at(1));
  await handleCustomerMessages([confirm()], n.repo, brainOf({ reply: "x" }).brain, NOW);
  assert.ok(!asked.some((x) => /Icaraí/.test(x))); assert.match(n.st.notices.join("\n"), /região com regra própria/);
  let up = false;
  const r = fakeRepo({}, { orderData: { ...small, payment: undefined } }); withGeo(r.repo, () => (up ? at(2) : { ok: false, why: "unavailable" }));
  const pay = (p: string) => msg("x", undefined, { kind: "interactive", payload: p });
  await handleCustomerMessages([pay("pay:cartao_entrega")], r.repo, brainOf({ reply: "ok" }, { reply: "ok" }).brain, NOW);
  assert.equal(r.st.conv.orderData?.delivery?.kind, "team");
  up = true;
  await handleCustomerMessages([pay("pay:pix")], r.repo, brainOf({ reply: "ok" }, { reply: "ok" }).brain, NOW);
  assert.deepEqual(r.st.conv.orderData?.delivery, { kind: "fee", fee: 6.9, km: 2, address: small.address, minOrder: 35 });
});

test("'na Tijuca vocês entregam?': o sistema responde com distância e taxa, colado à frase do atendente", async () => {
  const { st, repo } = fakeRepo();
  repo.locate = async (a) => (/matoso/i.test(a) ? { ok: true, point: { lat: -22.913, lng: -43.213 }, label: "" } : { ok: false, why: "not_found" });
  repo.locateArea = async () => ({ ok: true, point: { lat: -22.913 + 3.2 / 111.195, lng: -43.213 }, label: "Tijuca", kind: "bairro" });
  const b = brainOf({ reply: "Obrigado pelo contato! Olha só 😊", check_place: "Tijuca" });
  assert.deepEqual(await handleCustomerMessages([msg("na tijuca vocês entregam?")], repo, b.brain, NOW), ["replied"]);
  assert.match(st.sent[0], /^Agradeço pelo contato!\n\nEntregamos sim em \*Tijuca\*! A taxa de entrega é de R\$\s?6,90/);
  assert.match(b.calls[0].messages.at(-1)!.content, /cupom PEDIDO1: pode ser usado/);
});

test("PEDIDO1 não vale para quem já pediu: o estado avisa e o cupom não entra nas observações", async () => {
  const last: OrderData = { lines: [{ id: "F77", name: MENU[0].name, qty: 1, unit: MENU[0].price, total: MENU[0].price }], subtotal: MENU[0].price, freeDelivery: false, name: "Ana", address: "Rua A, 1", payment: "pix" };
  const { st, repo } = fakeRepo({}, { lastOrder: last });
  const b = brainOf({ reply: "Anotei!", cart: [{ id: "P1", qty: 1 }], stage: "montando", notes: "cupom PEDIDO1 · troco para R$ 100" });
  assert.deepEqual(await handleCustomerMessages([msg("quero 1 F77 com o cupom PEDIDO1")], repo, b.brain, NOW), ["replied"]);
  assert.match(b.calls[0].messages.at(-1)!.content, /cupom PEDIDO1: indisponível, este número já fez pedido por aqui/);
  const saved = st.patches.map((p) => p.order_data).filter(Boolean).at(-1)!;
  assert.equal(saved.notes, "troco para R$ 100");
});

test("glúten ou lactose: o aviso de contaminação cruzada vai pelo sistema, mesmo quando a resposta vira cartões de pratos", async () => {
  const menu: MenuItem[] = [{ name: "Penne sem glúten", price: 32, category: "carnes", tags: ["sem_gluten"], image: "https://cdn.awsli.com.br/600x450/1/a.jpg" }, { name: "Frango ao mel", price: 32, category: "frango", tags: ["sem_gluten"], image: "https://cdn.awsli.com.br/600x450/1/b.jpg" }];
  const { st, repo } = fakeRepo();
  repo.menu = async () => menu;
  const cards: string[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendImage: async () => ({ wamid: "i" }), sendCarousel: async (_to, body) => { cards.push(body); return { wamid: "c" }; } });
  const codes = ["P1", "P2"];
  // O atendente até escreve o aviso, mas depois da primeira frase: com cartões essa parte não é enviada.
  const b = brainOf({ reply: "Temos sim!\n1. Penne\n2. Frango\nLembrando que pode haver contaminação cruzada na cozinha.", photos: codes }, { reply: "Temos sim, vários pratos sem lactose." }, { reply: "Oi! Como posso ajudar?" });
  await handleCustomerMessages([msg("tem prato sem glúten?")], repo, b.brain, NOW);
  assert.equal(cards.length, 1, "a resposta virou cartões de pratos");
  const withCards = cards[0];
  assert.match(withCards, /contaminação cruzada/);
  assert.match(withCards, /doença celíaca ou alergia/);
  await handleCustomerMessages([msg("e sem lactose?")], repo, b.brain, NOW);
  assert.match(st.sent.at(-1)!, /Temos sim, vários pratos sem lactose\.\n\nUm aviso importante: .*contaminação cruzada/s);
  await handleCustomerMessages([msg("oi")], repo, b.brain, NOW);
  assert.doesNotMatch(st.sent.at(-1)!, /contaminação cruzada/, "o aviso só entra quando o assunto é glúten ou lactose");
});

test("pedido confirmado aqui mas não enviado à equipe não é 'o de sempre': o atendente oferece finalizar", async () => {
  const last: OrderData = { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 2, unit: 32, total: 64 }], subtotal: 64, freeDelivery: false, name: "Vinicius", address: "Rua A, 1", payment: "pix" };
  const { st, repo } = fakeRepo({}, { lastOrder: last, orderSent: false });
  const buttons: string[][] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendButtons: async (_to, _body, b) => { buttons.push(b.map((x) => x.title)); return { wamid: "b" }; } });
  const b = brainOf({ reply: "Boa noite, Vinicius! Você montou um pedido com 2 Carnes com abobrinha e faltou enviar pra equipe. Quer finalizar?", offer_repeat: true });
  await handleCustomerMessages([msg("boa noite")], repo, b.brain, NOW);
  const state = b.calls[0].messages.at(-1)!.content;
  assert.match(state, /PEDIDO NÃO FINALIZADO \(o cliente montou e confirmou aqui, mas não tocou no botão que envia à equipe/);
  assert.doesNotMatch(state, /último pedido deste cliente/);
  assert.match(state, /cupom PEDIDO1: pode ser usado/, "pedido que não saiu não conta como primeira compra feita");
  assert.deepEqual(buttons, [["Finalizar pedido", "Começar outro"]]);
  assert.match(b.calls[0].system, /NÃO chame de "o de sempre"/);
});

test("o botão 'Enviar para a equipe' passa pelo nosso servidor: até o toque, o pedido fica como não enviado", async () => {
  const { st, repo } = fakeRepo();
  const ctas: string[] = []; const tracked: string[] = [];
  repo.trackOrderLink = async (id, url) => { tracked.push(url); return `https://app.agentsbyforma.com/api/whatsapp/go?c=${id}&s=abc`; };
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendCta: async (_to, body, _l, url) => { st.sent.push(body); ctas.push(url); return { wamid: "c" }; } });
  const b = brainOf({ reply: "Pedido anotado, Ana!", cart: [{ id: "P2", qty: 2 }], name: "Ana", address: "Rua A, 1", payment: "cartao_entrega", stage: "confirmado" });
  assert.deepEqual(await handleCustomerMessages([msg("confirmo")], repo, b.brain, NOW), ["order"]);
  assert.match(ctas[0], /^https:\/\/app\.agentsbyforma\.com\/api\/whatsapp\/go\?c=c1&s=abc$/);
  assert.match(tracked[0], /^https:\/\/wa\.me\/\d+\?text=/);
  assert.equal(st.patches.find((p) => p.last_order)?.order_sent_at, null, "confirmado aqui, ainda não enviado");
  assert.match(st.sent.join("\n"), /Falta só um passo para concluir o pedido: toque no botão abaixo e envie pra gente\./);
  assert.doesNotMatch(st.sent.join("\n"), /Pedido anotado/, "Adriano 29/12: a frase que dá o pedido como feito não vai antes do botão");
});

test("conselho de emagrecer ou perder barriga: o sistema lembra que não substitui nutricionista sempre que o objetivo aparece", async () => {
  const menu: MenuItem[] = [{ name: "Frango acebolado", price: 32, category: "frango", tags: ["low_carb"], image: "https://cdn.awsli.com.br/600x450/1/a.jpg" }, { name: "Filé de frango", price: 32, category: "frango", tags: ["low_carb"], image: "https://cdn.awsli.com.br/600x450/1/b.jpg" }];
  const { st, repo } = fakeRepo();
  repo.menu = async () => menu;
  const cards: string[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendImage: async () => ({ wamid: "i" }), sendCarousel: async (_to, body) => { cards.push(body); return { wamid: "c" }; } });
  const b = brainOf({ reply: "Adriano, para emagrecer com equilíbrio, separei opções low carb 👇", photos: ["P1", "P2"], suggest_pack: true }, { reply: "Para perder barriga, as opções low carb ajudam." }, { reply: "Temos sim!" }, { reply: "Anotado!" }, { reply: "Pra secar eu sugiro os pratos low carb. Quer que eu mostre as opções?" });
  await handleCustomerMessages([msg("quero emagrecer, o que você indica?")], repo, b.brain, NOW);
  assert.equal(cards.length, 1);
  assert.match(cards[0], /não substituem a orientação de nutricionista/);
  assert.match(cards[0], /^Para esse objetivo, sugiro estes pratos low carb\.\n/, "abertura do sistema: sugere, não orienta");
  assert.doesNotMatch(cards[0], /emagrecer com equilíbrio|o ideal/);
  await handleCustomerMessages([msg("e pra perder barriga?")], repo, b.brain, NOW);
  assert.match(st.sent.at(-1)!, /nutricionista/, "sem exceção: mesmo em respostas seguidas o lembrete acompanha (caso de 23/12, 17h43)");
  // a conversa segue com outros assuntos; quando o objetivo volta, o lembrete volta junto (caso de 20/12, 19h19)
  await handleCustomerMessages([msg("tem sopa?", "w3")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("mesmo endereço", "w4")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("Quero um combo pra secar", "w5")], repo, b.brain, NOW);
  assert.match(st.sent.at(-1)!, /Pra secar eu sugiro os pratos low carb[\s\S]*não substituem a orientação de nutricionista/);
  const other = fakeRepo();
  const b2 = brainOf({ reply: "Temos pratos veganos, sim!" }, { reply: "Para perder barriga, as opções low carb ajudam." });
  await handleCustomerMessages([msg("tem prato vegano?")], other.repo, b2.brain, NOW);
  assert.doesNotMatch(other.st.sent.at(-1)!, /nutricionista/, "pergunta comum não leva o lembrete");
  await handleCustomerMessages([msg("o que eu como pra perder barriga?")], other.repo, b2.brain, NOW);
  assert.match(other.st.sent.at(-1)!, /Para perder barriga, as opções low carb ajudam\.\n\nSó um lembrete: minhas sugestões .* não substituem a orientação de nutricionista\./s);
});

test("abertura neutra para objetivo: cita a marca comum dos pratos, ou nenhuma", async () => {
  const { goalLead } = await import("../src/server/wa-agent");
  assert.equal(goalLead([{ tags: ["low_carb", "sem_gluten"] }, { tags: ["low_carb"] }]), "Para esse objetivo, sugiro estes pratos low carb 👇");
  assert.equal(goalLead([{ tags: ["low_carb"] }, { tags: ["vegano"] }]), "Para esse objetivo, sugiro estes pratos 👇");
  assert.equal(goalLead([]), "Para esse objetivo, sugiro estes pratos 👇");
  assert.match(systemPrompt([], { catalogClient: "leveamesa", teamNote: null, flow: null }), /você sugere pratos, não orienta\. Não diga "o ideal é"/);
});

test("cartões da Leve à Mesa levam ao cardápio com o prato marcado; se a Meta recusar, volta o botão de resposta", async () => {
  const menu: MenuItem[] = [{ name: "Frango", price: 32, category: "frango", tags: [], code: "C7", image: "https://cdn.awsli.com.br/600x450/1/a.jpg" }, { name: "Peixe", price: 40, category: "carnes", tags: [], code: "C9", image: "https://cdn.awsli.com.br/600x450/1/b.jpg" }];
  const run = async (refuseLinks: boolean) => {
    const { st, repo } = fakeRepo();
    repo.menu = async () => menu;
    const calls: { body: string; cards: { url?: string; buttonId: string }[] }[] = [];
    repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendImage: async () => ({ wamid: "i" }),
      sendCarousel: async (_to, body, cards) => { calls.push({ body, cards }); if (refuseLinks && cards[0].url) throw new Error("(#131009) Parameter value is not valid"); return { wamid: "c" }; } });
    await handleCustomerMessages([msg("o que tem de bom?")], repo, brainOf({ reply: "Olha estas opções 👇", photos: ["C7", "C9"] }).brain, NOW);
    return calls;
  };
  const ok = await run(false);
  assert.equal(ok.length, 1);
  assert.deepEqual(ok[0].cards.map((k) => k.url), ["https://app.agentsbyforma.com/cardapio/leveamesa?add=C7", "https://app.agentsbyforma.com/cardapio/leveamesa?add=C9"]);
  assert.match(ok[0].body, /^Olha estas opções\.\n\n❄️ Pratos congelados · Entrega em até 2 dias úteis\.\n\n👇 Confira as opções abaixo!$/);
  const refused = await run(true);
  assert.equal(refused.length, 2, "tenta de novo no formato que já funcionava");
  assert.ok(refused[1].cards.every((k) => !k.url && /^add:C[79]$/.test(k.buttonId)));
});

test("sugestões da Leve à Mesa avisam, só na primeira recomendação, que os pratos são congelados", async () => {
  const menu: MenuItem[] = [{ name: "Frango", price: 32, category: "frango", tags: [], code: "C7", image: "https://cdn.awsli.com.br/600x450/1/a.jpg" }, { name: "Peixe", price: 40, category: "carnes", tags: [], code: "C9", image: "https://cdn.awsli.com.br/600x450/1/b.jpg" }];
  const { st, repo } = fakeRepo();
  repo.menu = async () => menu;
  const bodies: string[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendImage: async () => ({ wamid: "i" }), sendCarousel: async (_to, body) => { bodies.push(body); return { wamid: "c" }; } });
  const brain = brainOf({ reply: "Olha estas opções 👇", photos: ["C7", "C9"] }, { reply: "Tem estas também 👇", photos: ["C9", "C7"] }).brain;
  await handleCustomerMessages([msg("o que tem de bom?")], repo, brain, NOW);
  await handleCustomerMessages([msg("e mais alguma?", "w2")], repo, brain, NOW);
  assert.match(bodies[0], /\n\n❄️ Pratos congelados · Entrega em até 2 dias úteis\.\n\n/);
  assert.doesNotMatch(bodies[0], /prato quente/, "prato quente só entra quando o cliente pede");
  assert.equal(bodies.length, 2);
  assert.doesNotMatch(bodies[1], /congelad/, "não repete o aviso a cada leva de sugestões");
});

test("pacotes da Leve à Mesa: botões abaixo dos cartões; o toque leva a composição exata; 'Montar meu pedido' abre o cardápio", async () => {
  const menu: MenuItem[] = [1, 2, 3, 4, 5].map((i) => ({ name: `Prato ${i}`, price: 31, category: "frango", tags: ["low_carb"], code: `F${i}`, image: `https://cdn.awsli.com.br/300x300/${i}.jpg` }));
  const { st, repo } = fakeRepo({ catalogClient: "leveamesa" });
  repo.menu = async () => menu;
  const carousels: string[] = [];
  const buttons: { body: string; buttons: { id: string; title: string }[] }[] = [];
  const ctas: { body: string; label: string; url: string }[] = [];
  let failButtons = false;
  repo.sender = async () => ({
    sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendImage: async () => ({ wamid: "i" }),
    sendCarousel: async (_to, body) => { carousels.push(body); return { wamid: "c" }; },
    sendButtons: async (_to, body, bs) => { if (failButtons) throw new Error("(#131009)"); buttons.push({ body, buttons: bs }); return { wamid: "b" }; },
    sendCta: async (_to, body, label, url) => { ctas.push({ body, label, url }); return { wamid: "u" }; },
  });
  const b = brainOf({ reply: "Separei 5 pratos low carb pra você 😋", photos: ["F1", "F2", "F3", "F4", "F5"], suggest_pack: true }, { reply: "Fechado! Me diz seu nome e o endereço de entrega?", cart: [1, 2, 3, 4, 5].map((i) => ({ id: `F${i}`, qty: 3 })) },
    { reply: "Separei mais 5 😋", photos: ["F1", "F2", "F3", "F4", "F5"], suggest_pack: true });
  await handleCustomerMessages([msg("quero emagrecer")], repo, b.brain, NOW);
  // valores vêm da conta do pedido: 10 x 31 = 310 − 10% = 279; 15 x 31 = 465 − 15% = 395,25
  assert.match(carousels[0], /São \*5 pratos diferentes\*:\n\n📦 \*10 refeições — R\$\s?279,00\*\n2 unidades de cada um dos 5 pratos sugeridos\.\nR\$\s?27,90 por refeição · \*10% OFF\*\n\n📦 \*15 refeições — R\$\s?395,25\*\n3 unidades de cada um dos 5 pratos sugeridos\.\nR\$\s?26,35 por refeição · \*15% OFF\*\n\n❄️ Pratos congelados · Entrega em até 2 dias úteis\.\n\n👇 Confira os 5 pratos que selecionei para você!/);
  assert.match(carousels[0], /nutricionista/, "o lembrete de nutricionista continua");
  assert.deepEqual(buttons[0], { body: "Prefere o pacote de 10, de 15 ou quer montar o seu?", buttons: [{ id: "pack:2:F1,F2,F3,F4,F5", title: "Quero 10 refeições" }, { id: "pack:3:F1,F2,F3,F4,F5", title: "Quero 15 refeições" }, { id: "build", title: "Montar meu pedido" }] });
  assert.ok(buttons[0].buttons.every((x) => x.title.length <= 20 && x.id.length <= 256));
  // toque em "Quero 15 refeições": a IA recebe os pratos e as quantidades do pacote mostrado
  await handleCustomerMessages([msg("Quero 15 refeições", "w2", { kind: "interactive", payload: "pack:3:F1,F2,F3,F4,F5" })], repo, b.brain, NOW);
  assert.match(String(b.calls[1].messages.at(-1)?.content), /Quero o pacote de 15 refeições: 3 do F1, 3 do F2, 3 do F3, 3 do F4, 3 do F5/);
  assert.equal(st.conv.orderData?.subtotal, 395.25, "o carrinho bate com o pacote anunciado");
  // "Montar meu pedido": cardápio com o que já está no pedido, sem passar pela IA
  await handleCustomerMessages([msg("Montar meu pedido", "w3", { kind: "interactive", payload: "build" })], repo, b.brain, NOW);
  assert.equal(b.calls.length, 2);
  assert.deepEqual(ctas.at(-1), { body: "Perfeito! É só escolher seus pratos no cardápio 👇", label: "Ver cardápio", url: "https://app.agentsbyforma.com/cardapio/leveamesa?add=F1:3,F2:3,F3:3,F4:3,F5:3" });
  // botões recusados: a pergunta vai em texto
  failButtons = true;
  await handleCustomerMessages([msg("tem mais opções pra emagrecer?", "w4")], repo, b.brain, NOW);
  assert.equal(st.sent.at(-1), "Prefere o pacote de 10, de 15 ou quer montar o seu?");
  assert.doesNotMatch(carousels[1], /congelad/, "o aviso de congelados não se repete");
});

test("sugestão por gosto ou humor não vira conselho de saúde; os botões dos pacotes saem depois dos cartões", async () => {
  const menu: MenuItem[] = [1, 2, 3, 4, 5].map((i) => ({ name: `Prato ${i}`, price: 36.8, category: "frango", tags: ["sem_gluten"], code: `F${i}`, image: `https://cdn.awsli.com.br/300x300/${i}.jpg` }));
  const { repo } = fakeRepo({ catalogClient: "leveamesa" });
  repo.menu = async () => menu;
  const order: string[] = [];
  const stamps: number[] = [];
  let intro = "";
  repo.sender = async () => ({
    sendText: async () => ({ wamid: "t" }), sendImage: async () => ({ wamid: "i" }),
    sendCarousel: async (_to, body) => { order.push("cartões"); stamps.push(Date.now()); intro = body; return { wamid: "c" }; },
    sendButtons: async () => { order.push("botões"); stamps.push(Date.now()); return { wamid: "b" }; },
    afterCarouselMs: 60,
  });
  await handleCustomerMessages([msg("Me sugere uns pratos pra ser feliz")], repo, brainOf({ reply: "Separei 5 pratos bem gostosos pra você 😋", photos: ["F1", "F2", "F3", "F4", "F5"], suggest_pack: true, health_goal: false }).brain, NOW);
  assert.deepEqual(order, ["cartões", "botões"]);
  assert.ok(stamps[1] - stamps[0] >= 50, "há uma pausa antes dos botões, para eles não chegarem antes dos cartões");
  assert.match(intro, /^Separei 5 pratos bem gostosos pra você 😋\n\nSão \*5 pratos diferentes\*/);
  assert.doesNotMatch(intro, /esse objetivo|nutricionista|sem glúten/);
  assert.match(intro, /📦 \*10 refeições — R\$\s?331,20\*/);
  // objetivo de saúde marcado pela IA (sem palavra-chave na mensagem): abertura neutra, sem citar "sem glúten"
  let health = "";
  const again = fakeRepo({ catalogClient: "leveamesa" });
  again.repo.menu = async () => menu;
  again.repo.sender = async () => ({ sendText: async () => ({ wamid: "t" }), sendImage: async () => ({ wamid: "i" }), sendCarousel: async (_to, body) => { health = body; return { wamid: "c" }; } });
  await handleCustomerMessages([msg("quero ficar sarado")], again.repo, brainOf({ reply: "O ideal pra sarar é comer isto 👇", photos: ["F1", "F2", "F3", "F4", "F5"], suggest_pack: true, health_goal: true }).brain, NOW);
  assert.match(health, /^Para esse objetivo, sugiro estes pratos\.\n/);
  assert.match(health, /nutricionista/);
});

test("mensagens em sequência recebem uma resposta só, que lê a conversa inteira (Vinicius, 21/12)", async () => {
  const { st, repo } = fakeRepo();
  const order = ["w1", "w2", "w3"];
  (repo as { settleMs?: number }).settleMs = 15;
  repo.laterInbound = async (_c, wamid) => order.indexOf(wamid) < order.length - 1;
  const b = brainOf({ reply: "Boa noite! Tudo bem por aqui. O que você procura hoje?" });
  const out = await handleCustomerMessages([msg("Boa noite", "w1"), msg("Tudo bom?", "w2"), msg("Queria fazer um pedido", "w3")], repo, b.brain, NOW);
  assert.deepEqual(out, ["merged", "merged", "replied"]);
  assert.equal(b.calls.length, 1, "a IA responde uma vez");
  assert.equal(st.sent.length, 1);
  const seen = JSON.stringify(b.calls[0].messages);
  for (const t of ["Boa noite", "Tudo bom?", "Queria fazer um pedido"]) assert.ok(seen.includes(t), `a resposta leva em conta "${t}"`);
  // toque em botão não espera nem é juntado
  let asked = 0;
  repo.laterInbound = async () => { asked++; return true; };
  const b2 = brainOf({ reply: "Claro!" });
  assert.deepEqual(await handleCustomerMessages([msg("Quero variar", "w4", { kind: "interactive", payload: "repeat:change" })], repo, b2.brain, NOW), ["replied"]);
  assert.equal(asked, 0);
});

test("'Começar outro' fica registrado: o atendente não volta a perguntar pelo pedido que não foi enviado (Vinicius, 21/12)", async () => {
  const last: OrderData = { lines: [{ id: "P2", name: "Carne com abobrinha", qty: 2, unit: 32, total: 64 }], subtotal: 64, freeDelivery: false, name: "Vinicius", address: "Rua A, 1", payment: "pix" };
  const { st, repo } = fakeRepo({}, { lastOrder: last, orderSent: false });
  const b = brainOf({ reply: "Você montou um pedido que não foi enviado. Quer finalizar ou começar outro?", offer_repeat: true }, { reply: "Tudo bem! Vamos começar outro. O que você procura?" }, { reply: "Claro, pode perguntar!" }, { reply: "Obrigado pelo CEP!" });
  const stateOf = (i: number) => String(b.calls[i].messages.at(-1)?.content);
  await handleCustomerMessages([msg("Boa noite", "a1")], repo, b.brain, NOW);
  assert.match(stateOf(0), /PEDIDO NÃO FINALIZADO/);
  await handleCustomerMessages([msg("Começar outro", "a2", { kind: "interactive", payload: "repeat:change" })], repo, b.brain, NOW);
  assert.ok(st.patches.some((p) => typeof p.order_dropped_at === "string"), "a escolha fica gravada na conversa");
  assert.doesNotMatch(stateOf(1), /PEDIDO NÃO FINALIZADO|Carne com abobrinha/);
  await handleCustomerMessages([msg("Queria tirar uma dúvida", "a3")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("22245-110", "a4")], repo, b.brain, NOW);
  for (const i of [2, 3]) assert.doesNotMatch(stateOf(i), /PEDIDO NÃO FINALIZADO|último pedido|Carne com abobrinha/, "as mensagens seguintes não trazem mais o pedido antigo");
  // escrito, sem botão, também vale
  const typed = fakeRepo({}, { lastOrder: last, orderSent: false });
  const b3 = brainOf({ reply: "Vamos lá!" });
  await handleCustomerMessages([msg("prefiro começar outro", "t1")], typed.repo, b3.brain, NOW);
  assert.ok(typed.st.patches.some((p) => typeof p.order_dropped_at === "string"));
  assert.doesNotMatch(String(b3.calls[0].messages.at(-1)?.content), /PEDIDO NÃO FINALIZADO/);
  // quem só cumprimenta não perde o pedido pendente
  const keep = fakeRepo({}, { lastOrder: last, orderSent: false });
  const b4 = brainOf({ reply: "Oi!" });
  await handleCustomerMessages([msg("oi, tudo bem?", "k1")], keep.repo, b4.brain, NOW);
  assert.ok(!keep.st.patches.some((p) => "order_dropped_at" in p));
});

test("horário de entrega: janelas numa lista para tocar; a escolha chega clara à IA; reação não recebe resposta (Vinicius, 21/12)", async () => {
  const { st, repo } = fakeRepo();
  const lists: { body: string; button: string; rows: { id: string; title: string; description?: string }[] }[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendList: async (_to, body, button, rows) => { lists.push({ body, button, rows }); return { wamid: "l" }; } });
  const b = brainOf({ reply: "Vou verificar essa possibilidade para você! Nossas entregas são por janela, e às 10h seria na primeira. Essa faixa atende ou você tem alguma restrição?", ask: "window" }, { reply: "Perfeito, deixei a preferência pela janela das 9h às 12h.", notes: "janela de entrega: 9h às 12h" });
  await handleCustomerMessages([msg("Podemos marcar a entrega para terça às 10h?", "j1")], repo, b.brain, NOW);
  assert.equal(lists.length, 1);
  assert.equal(lists[0].button, "Escolher horário");
  assert.deepEqual(lists[0].rows, [{ id: "win:9-12", title: "9h às 12h" }, { id: "win:12-16", title: "12h às 16h" }, { id: "win:16-18", title: "16h às 18h" }, { id: "win:18-22", title: "18h às 22h", description: "Depende da localização: confirmo pelo WhatsApp principal" }]);
  assert.ok(lists[0].rows.every((r) => r.title.length <= 24) && lists[0].button.length <= 20);
  await handleCustomerMessages([msg("9h às 12h", "j2", { kind: "interactive", payload: "win:9-12" })], repo, b.brain, NOW);
  assert.match(JSON.stringify(b.calls[1].messages), /Prefiro a entrega na janela das 9h às 12h/);
  // reação: nada de "só consigo ler mensagens de texto"
  const sentBefore = st.sent.length;
  assert.deepEqual(await handleCustomerMessages([msg("[reaction]", "j3", { kind: "reaction" })], repo, b.brain, NOW), ["stored"]);
  assert.equal(st.sent.length, sentBefore);
  assert.equal(b.calls.length, 2);
  // a regra do Vinicius está no que o atendente sabe
  const p = systemPrompt(MENU, st.settings);
  for (const re of [/NÃO diga que está marcado, anotado ou confirmado/, /vai verificar essa possibilidade/, /ask=\\?"window\\?"/, /não puxe pedido antigo/]) assert.match(p, re);
});

test("cupom só quando o cliente pergunta; 'qual o valor?' recebe a conta discriminada (Vinicius, 21/12)", async () => {
  const { withoutCouponPitch } = await import("../src/server/wa-agent");
  assert.equal(withoutCouponPitch("Tem sim! Seu pedido já ganhou 15% de desconto por quantidade. Esse desconto é automático, não precisa de código. Se for sua primeira compra, também dá para usar o cupom PEDIDO1 (15%). Quer usar o cupom?"),
    "Tem sim! Seu pedido já ganhou 15% de desconto por quantidade. Esse desconto é automático, não precisa de código.");
  const cart = [{ id: "P1", qty: 15 }];
  const { st, repo } = fakeRepo();
  const b = brainOf(
    { reply: "Anotei 15 unidades!", cart },
    { reply: "Tem sim, Ana! Seu pedido já ganhou 15% de desconto por quantidade, porque são 15 pratos. Esse desconto é automático, não precisa de código. Se for sua primeira compra, também dá para usar o cupom PEDIDO1 (15%), que não soma com o desconto por quantidade. Quer usar o cupom?", cart },
    { reply: "Ana, o subtotal do seu pedido é R$ 1,00. Quer usar o cupom PEDIDO1?", cart },
    { reply: "O cupom PEDIDO1 dá 15% na primeira compra e não soma com o desconto por quantidade.", cart },
  );
  await handleCustomerMessages([msg("quero 15 do P1", "v1")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("tem desconto?", "v2")], repo, b.brain, NOW);
  assert.equal(st.sent.at(-1), "Tem sim, Ana! Seu pedido já ganhou 15% de desconto por quantidade, porque são 15 pratos. Esse desconto é automático, não precisa de código.");
  await handleCustomerMessages([msg("Qual o valor?", "v3")], repo, b.brain, NOW);
  const bill = st.sent.at(-1)!.replace(/\u00a0/g, " ");
  const sub = st.conv.orderData!.subtotal, disc = st.conv.orderData!.discount!;
  assert.match(bill, /^Ana, segue a conta do seu pedido:\n\n\*Conta do pedido\*\n15x /);
  assert.ok(bill.includes(`Desconto de 15% (15 pratos): −R$ ${disc.amount.toFixed(2).replace(".", ",")}`));
  assert.ok(bill.includes(`Subtotal: R$ ${sub.toFixed(2).replace(".", ",")}`));
  assert.match(bill, /\nEntrega: .+\nTotal: \*R\$ /);
  assert.doesNotMatch(bill, /cupom|PEDIDO1|R\$ 1,00/, "os números são os do pedido, e nada de cupom");
  // quando o cliente pergunta do cupom, a resposta sobre ele continua
  await handleCustomerMessages([msg("posso usar cupom de primeira compra?", "v4")], repo, b.brain, NOW);
  assert.match(st.sent.at(-1)!, /cupom PEDIDO1 dá 15% na primeira compra/);
  // preço de um prato não vira conta do pedido
  const other = fakeRepo();
  const b2 = brainOf({ reply: "Anotei!", cart }, { reply: "A sopa sai por R$ 20,00." , cart });
  await handleCustomerMessages([msg("quero 15 do P1", "o1")], other.repo, b2.brain, NOW);
  await handleCustomerMessages([msg("quanto custa a sopa?", "o2")], other.repo, b2.brain, NOW);
  assert.equal(other.st.sent.at(-1), "A sopa sai por R$ 20,00.");
});

test("horário pedido fora do horário do dia; janelas do dia; conta com a soma antes do desconto; 'nossa equipe' (Vinicius, 21/12)", async () => {
  const { scheduleNote, dayIn, hourIn, windowsForDay, LEVE_WINDOWS, LEVE_HOURS, ourTeam } = await import("../src/server/wa-agent");
  const { orderSummary, orderBill } = await import("../src/domain/wa-order");
  assert.equal(scheduleNote(6, 18, LEVE_HOURS), "Aos sábados as entregas vão das 11h às 17h, então às 18h não conseguimos entregar. Posso ver um horário dentro dessa faixa ou outro dia: o que fica melhor para você?");
  assert.equal(scheduleNote(6, 16, LEVE_HOURS), null);
  assert.ok(scheduleNote(0, 10, LEVE_HOURS)?.startsWith("Aos domingos as entregas vão das 11h às 17h, então às 10h"));
  assert.ok(scheduleNote(5, 18, LEVE_HOURS)?.startsWith("Às sextas as entregas vão das 9h às 17h, então às 18h"));
  assert.equal(scheduleNote(2, 18, LEVE_HOURS), null, "terça às 18h existe");
  assert.equal(dayIn("Sabado 18h"), 6); assert.equal(hourIn("Sabado 18h"), 18); assert.equal(hourIn("Preciso que seja 18h"), 18); assert.equal(hourIn("às 18"), 18); assert.equal(hourIn("quero 18 pratos"), null);
  assert.equal(dayIn("amanhã 10h", new Date("2026-12-22T01:00:00Z")), 2, "segunda à noite em Brasília: amanhã é terça");
  assert.deepEqual(windowsForDay(LEVE_WINDOWS, LEVE_HOURS[6]).map((w) => w.title), ["11h às 12h", "12h às 16h", "16h às 17h"]);
  assert.deepEqual(windowsForDay(LEVE_WINDOWS, LEVE_HOURS[5]).map((w) => w.title), ["9h às 12h", "12h às 16h", "16h às 17h"]);
  assert.equal(windowsForDay(LEVE_WINDOWS, LEVE_HOURS[2]).length, 4);
  assert.equal(ourTeam("A equipe confirma. Vou enviar o pedido à equipe, com o contato da equipe. A nossa equipe já sabe."), "A nossa equipe confirma. Vou enviar o pedido à nossa equipe, com o contato da nossa equipe. A nossa equipe já sabe.");
  // a conversa da Monique: "Sabado 18h" e depois "Preciso que seja 18h"
  const { st, repo } = fakeRepo();
  const lists: { body: string; rows: { id: string; title: string }[] }[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendList: async (_to, body, _b, rows) => { lists.push({ body, rows }); return { wamid: "l" }; } });
  const b = brainOf({ reply: "Anotei sábado, 18h. Vou verificar com a equipe: a janela das 16h às 18h cai nesse horário.", ask: "window" }, { reply: "Vou anotar que você precisa de 18h, sábado, e a equipe verifica.", notes: "entrega sábado 18h" }, { reply: "Claro! Vou verificar essa possibilidade. Qual faixa prefere?", ask: "window" });
  await handleCustomerMessages([msg("Sabado 18h", "s1")], repo, b.brain, NOW);
  assert.match(lists[0].body, /^Aos sábados as entregas vão das 11h às 17h, então às 18h não conseguimos entregar\./);
  assert.deepEqual(lists[0].rows.map((r) => r.title), ["11h às 12h", "12h às 16h", "16h às 17h"]);
  await handleCustomerMessages([msg("Preciso que seja 18h", "s2")], repo, b.brain, NOW);
  assert.match(lists[1].body, /^Aos sábados as entregas vão das 11h às 17h/, "o dia vem da mensagem anterior");
  assert.doesNotMatch(lists[1].body, /anotar que você precisa de 18h/);
  await handleCustomerMessages([msg("e na terça de manhã?", "s3")], repo, b.brain, NOW);
  assert.equal(lists[2].rows.length, 4, "terça tem as quatro janelas");
  await handleCustomerMessages([msg("12h às 16h", "s4", { kind: "interactive", payload: "win:12-16" })], repo, brainOf({ reply: "Combinado." }).brain, NOW);
  // resumo e conta: soma dos itens, desconto e resultado
  const o: OrderData = { lines: [{ id: "PC2", name: "Pacote Leve Clássicos (10 pratos)", qty: 1, unit: 324, total: 324 }, { id: "PC4", name: "Pacote Leve Fit (10 pratos)", qty: 1, unit: 342, total: 342 }], subtotal: 566.1, freeDelivery: true, discount: { pct: 15, dishes: 20, amount: 99.9, full: 666 } };
  for (const t of [orderSummary(o), orderBill(o)]) assert.match(t.replace(/\u00a0/g, " "), /Soma dos itens: R\$ 666,00\nDesconto de 15% \(20 pratos\): −R\$ 99,90\nSubtotal: \*?R\$ 566,10/);
  // troca de prato em pacote: anota e a nossa equipe confirma
  const p = systemPrompt(MENU, st.settings);
  for (const re of [/Troca de prato em pacote/, /Não diga que não consegue nem mande o cliente procurar a equipe/, /sábado e domingo, das 11h às 17h \(não há entrega antes das 11h nem depois das 17h\)/, /Não cite "a equipe" nem "nossa equipe" para o cliente/]) assert.match(p, re);
});

test("revisão 22/12: remetente real do WhatsApp passa pelo ajuste de texto sem perder nenhum envio", async () => {
  const { WhatsAppCloudClient } = await import("../src/server/whatsapp/client");
  const menu: MenuItem[] = [1, 2, 3, 4, 5].map((i) => ({ name: `Prato ${i}`, price: 31, category: "frango", tags: ["low_carb"], code: `F${i}`, image: `https://cdn.awsli.com.br/300x300/${i}.jpg` }));
  const { repo } = fakeRepo({ catalogClient: "leveamesa" });
  repo.menu = async () => menu;
  const posted: { type: string; interactive?: { type: string; body?: { text: string } }; text?: { body: string } }[] = [];
  const f = (async (_u: string, i?: RequestInit) => { if (i?.body) posted.push(JSON.parse(String(i.body))); return new Response(JSON.stringify({ messages: [{ id: `w${posted.length}` }] }), { status: 200 }); }) as unknown as typeof fetch;
  const client = new WhatsAppCloudClient({ phoneNumberId: "1", wabaId: "2", accessToken: "t" }, f as never);
  (client as unknown as { afterCarouselMs: number }).afterCarouselMs = 5;
  repo.sender = async () => client;
  const b = brainOf(
    { reply: "A equipe confirma o dia da entrega com você.", },
    { reply: "Separei 5 pratos 😋", photos: ["F1", "F2", "F3", "F4", "F5"], suggest_pack: true },
    { reply: "Vou verificar essa possibilidade com a equipe. Qual faixa prefere?", ask: "window" },
    { reply: "Abra o cardápio no botão.", ask_category: true },
  );
  assert.deepEqual(await handleCustomerMessages([msg("quem confirma o dia?", "r1")], repo, b.brain, NOW), ["replied"]);
  assert.equal(posted.find((p) => p.type === "text")?.text?.body, "Eu confirmo pelo nosso WhatsApp principal o dia da entrega com você.");
  assert.deepEqual(await handleCustomerMessages([msg("quero emagrecer", "r2")], repo, b.brain, NOW), ["replied"]);
  const kinds = () => posted.filter((p) => p.type === "interactive").map((p) => p.interactive!.type);
  assert.ok(kinds().includes("carousel"), "cartões enviados pela classe real");
  assert.ok(kinds().includes("button"), "botões dos pacotes enviados pela classe real");
  assert.deepEqual(await handleCustomerMessages([msg("pode ser na terça às 10h?", "r3")], repo, b.brain, NOW), ["replied"]);
  const list = posted.filter((p) => p.interactive?.type === "list").at(-1);
  assert.match(list!.interactive!.body!.text, /com a gente/); assert.doesNotMatch(list!.interactive!.body!.text, /equipe/); // sem citar a equipe desde 28/12 (Vinicius)
  assert.deepEqual(await handleCustomerMessages([msg("quero ver o cardápio", "r4")], repo, b.brain, NOW), ["replied"]);
  assert.ok(kinds().includes("cta_url"), "botão do cardápio enviado pela classe real");
});

test("revisão 22/12: avisos valem para a sequência toda; horário sem entrega não é confirmado nem anotado", async () => {
  // "sou celíaca" e, em seguida, "o que você indica?": só a última chega à IA, mas o aviso de contaminação cruzada sai
  const a = fakeRepo();
  (a.repo as { settleMs?: number }).settleMs = 5;
  a.repo.laterInbound = async (_c, wamid) => wamid === "c1";
  const b = brainOf({ reply: "Indico os pratos com a etiqueta sem glúten." });
  assert.deepEqual(await handleCustomerMessages([msg("sou celíaca", "c1"), msg("o que você indica?", "c2")], a.repo, b.brain, NOW), ["merged", "replied"]);
  assert.match(a.st.sent.at(-1)!, /contaminação cruzada/);
  // cliente fecha o pedido pedindo "sábado às 18h": o pedido não vai para a equipe com um horário que não existe
  const cart = [{ id: "P1", qty: 10 }];
  const z = fakeRepo();
  const lists: string[] = [];
  z.repo.sender = async () => ({ sendText: async (_to, body) => { z.st.sent.push(body); return { wamid: "t" }; }, sendList: async (_to, body) => { lists.push(body); return { wamid: "l" }; } });
  const bz = brainOf({ reply: "Anotei!", cart, name: "Ana", address: "Rua A, 1, Tijuca", payment: "pix" }, { reply: "Pedido confirmado para sábado às 18h!", cart, name: "Ana", address: "Rua A, 1, Tijuca", payment: "pix", stage: "confirmado", notes: "entrega sábado 18h" });
  await handleCustomerMessages([msg("10 do P1, Ana, Rua A 1 Tijuca, pix", "z1")], z.repo, bz.brain, NOW);
  assert.deepEqual(await handleCustomerMessages([msg("confirma, entrega sábado às 18h", "z2")], z.repo, bz.brain, NOW), ["replied"]);
  assert.match(lists.at(-1)!, /^Aos sábados as entregas vão das 11h às 17h, então às 18h não conseguimos entregar/);
  assert.ok(!/18h/.test(z.st.conv.orderData?.notes ?? ""), "o horário impossível não fica nas observações");
  assert.ok(!z.st.patches.some((p) => p.last_order), "o pedido não foi encaminhado");
});

test("revisão 22/12: pedido já fechado e sem mudança não repete o Pix nem o botão de enviar; pedido que mudou vai atualizado", async () => {
  const cart = [{ id: "P1", qty: 10 }];
  const base = { cart, name: "Ana", address: "Rua A, 1, Tijuca", payment: "pix" as const };
  const { st, repo } = fakeRepo();
  const ctas: string[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendCta: async (_to, body, label) => { ctas.push(`${label}: ${body.slice(0, 30)}`); return { wamid: "u" }; } });
  const b = brainOf({ reply: "Anotei!", ...base }, { reply: "Pedido confirmado!", ...base, stage: "confirmado" }, { reply: "Imagina, Ana! Qualquer coisa é só chamar.", ...base, stage: "confirmado" }, { reply: "De nada!", ...base, stage: "confirmado" },
    { reply: "Atualizei: sem cebola nas observações.", ...base, stage: "confirmado", notes: "sem cebola" });
  await handleCustomerMessages([msg("10 do P1, Ana, Rua A 1 Tijuca, pix", "h1")], repo, b.brain, NOW);
  assert.deepEqual(await handleCustomerMessages([msg("pode confirmar", "h2")], repo, b.brain, NOW), ["order"]);
  const sends = ctas.filter((x) => x.startsWith("Enviar pedido")).length;
  assert.equal(sends, 1);
  assert.deepEqual(await handleCustomerMessages([msg("obrigada!", "h3")], repo, b.brain, NOW), ["replied"]);
  assert.deepEqual(await handleCustomerMessages([msg("valeu", "h4")], repo, b.brain, NOW), ["replied"], "nem na segunda vez seguida");
  assert.equal(ctas.filter((x) => x.startsWith("Enviar pedido")).length, sends, "sem botão repetido");
  assert.equal(st.sent.at(-1), "De nada!");
  assert.deepEqual(await handleCustomerMessages([msg("anota aí: sem cebola", "h5")], repo, b.brain, NOW), ["order"], "mudou: o pedido atualizado é reenviado");
  assert.equal(ctas.filter((x) => x.startsWith("Enviar pedido")).length, sends + 1);
});

test("revisão 22/12 (4ª): mensagens entregues juntas, 'pare' seguido de outra mensagem, pergunta de preço de prato, palavra 'definir'", async () => {
  // 1) o WhatsApp entrega três mensagens na mesma chamada: só a última responde, sem depender da consulta ao banco
  const a = fakeRepo();
  (a.repo as { settleMs?: number }).settleMs = 5;
  let asked = 0;
  a.repo.laterInbound = async () => { asked++; return false; };
  const b = brainOf({ reply: "Boa noite! O que você procura hoje?" });
  assert.deepEqual(await handleCustomerMessages([msg("Boa noite", "g1"), msg("Tudo bom?", "g2"), msg("Queria fazer um pedido", "g3")], a.repo, b.brain, NOW), ["merged", "merged", "replied"]);
  assert.equal(b.calls.length, 1);
  assert.equal(asked, 2, "só a última consulta se chegou algo depois: antes e depois de a IA pensar");
  for (const t of ["Boa noite", "Tudo bom?", "Queria fazer um pedido"]) assert.ok(JSON.stringify(b.calls[0].messages).includes(t));
  // mensagens de clientes diferentes na mesma entrega não se juntam
  const two = fakeRepo();
  (two.repo as { settleMs?: number }).settleMs = 5;
  two.repo.laterInbound = async () => false;
  const other = { ...msg("oi", "x2"), from: "5521900000002" };
  const mixed = await handleCustomerMessages([msg("oi", "x1"), other], two.repo, brainOf({ reply: "Oi!" }, { reply: "Oi!" }).brain, NOW);
  assert.equal(mixed[0], "replied", "a mensagem de um cliente não é engolida pela de outro");
  assert.notEqual(mixed[1], "merged");
  // 2) "PARAR" e logo outra mensagem: o pedido de parar vale, não é engolido pela junção
  const o = fakeRepo();
  (o.repo as { settleMs?: number }).settleMs = 5;
  o.repo.laterInbound = async () => true;
  const bo = brainOf({ reply: "não deveria responder" });
  const out = await handleCustomerMessages([msg("PARAR", "p1"), msg("obrigado", "p2")], o.repo, bo.brain, NOW);
  assert.equal(out[0], "replied");
  assert.ok(o.st.patches.some((p) => p.status === "optout"), "ficou registrado que o cliente pediu para parar");
  assert.equal(o.st.sent[0], FIXED.optout);
  // 3) preço de um pacote não vira a conta do pedido; valor do pedido vira
  const cart = [{ id: "P1", qty: 2 }];
  const v = fakeRepo();
  const bv = brainOf({ reply: "Anotei!", cart }, { reply: "Esse pacote sai por R$ 291,60.", cart }, { reply: "O preço é R$ 32,00.", cart }, { reply: "x", cart }, { reply: "y", cart });
  await handleCustomerMessages([msg("2 do P1", "q1")], v.repo, bv.brain, NOW);
  await handleCustomerMessages([msg("quanto custa esse de 10 pratos?", "q2")], v.repo, bv.brain, NOW);
  assert.equal(v.st.sent.at(-1), "Esse pacote sai por R$ 291,60.");
  await handleCustomerMessages([msg("qual o preço do frango?", "q3")], v.repo, bv.brain, NOW);
  assert.equal(v.st.sent.at(-1), "O preço é R$ 32,00.");
  await handleCustomerMessages([msg("quanto ficou?", "q4")], v.repo, bv.brain, NOW);
  assert.match(v.st.sent.at(-1)!, /\*Conta do pedido\*/);
  await handleCustomerMessages([msg("qual o valor total?", "q5")], v.repo, bv.brain, NOW);
  assert.match(v.st.sent.at(-1)!, /\*Conta do pedido\*/);
  // 4) "definir" no sentido comum não puxa lembrete de nutricionista; no sentido de corpo, puxa
  const d = fakeRepo();
  const bd = brainOf({ reply: "Claro, pode definir depois." }, { reply: "Sugiro estes pratos." });
  await handleCustomerMessages([msg("preciso definir o endereço depois", "d1")], d.repo, bd.brain, NOW);
  assert.doesNotMatch(d.st.sent.at(-1)!, /nutricionista/);
  await handleCustomerMessages([msg("quero definir o corpo", "d2")], d.repo, bd.brain, NOW);
  assert.match(d.st.sent.at(-1)!, /nutricionista/);
});

test("revisão 22/12 (4ª): hora com minutos, fim do horário e mais de um dia na frase", async () => {
  const { scheduleNote, dayIn, hourIn, LEVE_HOURS } = await import("../src/server/wa-agent");
  assert.equal(hourIn("sábado 18h30"), 18.5); assert.equal(hourIn("às 17:30"), 17.5); assert.equal(hourIn("18 horas"), 18); assert.equal(hourIn("10hs"), 10);
  assert.equal(hourIn("quero 18 pratos"), null); assert.equal(hourIn("Rua A, 18"), null); assert.equal(hourIn("R$ 18,00"), null); assert.equal(hourIn("2x F77 e 1 PC2"), null); assert.equal(hourIn("meu cep é 22245-110"), null);
  assert.equal(scheduleNote(6, 17, LEVE_HOURS), null, "sábado às 17h ainda é dentro do horário");
  assert.match(scheduleNote(6, 17.5, LEVE_HOURS)!, /então às 17h30 não conseguimos entregar/);
  assert.match(scheduleNote(0, 10.5, LEVE_HOURS)!, /^Aos domingos as entregas vão das 11h às 17h, então às 10h30/);
  assert.equal(scheduleNote(4, 22, LEVE_HOURS), null, "quinta às 22h é o fim do horário");
  assert.equal(dayIn("segunda não posso, pode ser sábado"), 6, "vale o último dia citado");
  assert.equal(dayIn("sábado não, segunda"), 1);
  assert.equal(dayIn("quero 2 sopas"), null);
});

test("revisão 22/12 (4ª): observação com horário em que não há entrega não entra no pedido, mesmo vinda da IA", async () => {
  const cart = [{ id: "P1", qty: 3 }];
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Anotei!", cart, notes: "sem cebola" }, { reply: "Combinado, deixei anotado.", cart, notes: "janela de entrega: sábado, 18h (cliente tem restrição; equipe verifica)" }, { reply: "Anotado.", cart, notes: "sem cebola · janela de entrega: 12h às 16h, sábado" });
  await handleCustomerMessages([msg("3 do P1 sem cebola", "n1")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("combinado então", "n2")], repo, b.brain, NOW);
  assert.equal(st.conv.orderData?.notes, "sem cebola", "o horário impossível não substitui as observações");
  await handleCustomerMessages([msg("pode ser de 12h às 16h no sábado", "n3")], repo, b.brain, NOW);
  assert.equal(st.conv.orderData?.notes, "sem cebola · janela de entrega: 12h às 16h, sábado", "horário que existe é anotado normalmente");
});

test("contagem do cardápio é do sistema e não mistura pacote com prato; código real que começa com P é respeitado (Vinicius, 22/12)", async () => {
  const { menuCounts } = await import("../src/server/wa-agent");
  const menu: MenuItem[] = [
    { name: "Filé de peixe", price: 42, category: "carnes", tags: ["low_carb", "sem_gluten"], code: "p1" },
    { name: "Frango acebolado", price: 32, category: "frango", tags: ["sem_gluten", "sem_lactose"], code: "F66" },
    { name: "Sopa Detox", price: 20, category: "cremes_sopas", tags: ["low_carb", "vegano"], code: "S4" },
    { name: "Pacote Leve Emagrecimento | Low Carb (10 pratos)", price: 309.6, was: 344, category: "pacotes", tags: [], code: "PC1" },
  ];
  assert.equal(menuCounts(menu), "- Pratos avulsos: 3 (vegano: 1; vegetariano: 0; sem glúten: 2; sem lactose: 1; low carb: 2).\n- Pacotes prontos: 1.");
  const p = systemPrompt(menu, { catalogClient: "leveamesa", teamNote: null } as never);
  assert.match(p, /CONTAGEM DO CARDÁPIO[\s\S]*low carb: 2[\s\S]*Pacote não é prato/);
  assert.doesNotMatch(p, /Códigos que começam com P seguido de número são internos/, "o cardápio tem o código p1 de verdade");
  assert.match(p, /Use sempre o código exatamente como está na primeira coluna do cardápio/);
});

test("pedido montado de outra conversa: o sistema pergunta com botões; 'começar outro' esvazia o carrinho; resposta velha é descartada (Vinicius, 22/12)", async () => {
  const { cartPhrase } = await import("../src/server/wa-agent");
  assert.equal(cartPhrase([{ name: "Pacote Leve Clássicos (10 pratos)", qty: 1 }, { name: "Frango acebolado, arroz de brócolis e purê de abóbora", qty: 2 }, { name: "Sopa", qty: 1 }, { name: "Tilápia", qty: 1 }]), "1 Pacote Leve Clássicos, 2 Frango acebolado e mais 2 itens");
  assert.equal(cartPhrase([{ name: "Sopa Detox de legumes", qty: 5 }]), "5 Sopa Detox de legumes");
  const cart: OrderData = { lines: [{ id: "P1", name: "Frango com legumes", qty: 2, unit: 32, total: 64 }, { id: "P2", name: "Carne com abobrinha", qty: 1, unit: 32, total: 32 }], subtotal: 96, freeDelivery: false };
  const { st, repo } = fakeRepo({}, { orderData: cart, orderStatus: "building", contactName: "Vinicius" });
  const buttons: { body: string; titles: string[] }[] = [];
  repo.sender = async () => ({ sendText: async (_to, body) => { st.sent.push(body); return { wamid: "t" }; }, sendButtons: async (_to, body, bs) => { buttons.push({ body, titles: bs.map((x) => x.title) }); return { wamid: "b" }; } });
  // a última mensagem do atendente foi há 3 horas
  const old = new Date(NOW.getTime() - 3 * 3600_000).toISOString();
  const base = repo.history.bind(repo);
  st.history.push({ author: "agent", body: "Anotei seus pratos." });
  repo.history = async (id, n) => (await base(id, n)).map((m) => (m.author === "customer" && /^(oi|começar outro|quero frango)$/.test(m.body) ? { ...m, at: NOW.toISOString() } : { ...m, at: old }));
  const b = brainOf({ reply: "Vamos começar um pedido novo! O que você procura?" }, { reply: "Claro!" });
  assert.deepEqual(await handleCustomerMessages([msg("oi", "sc1")], repo, b.brain, NOW), ["replied"]);
  assert.equal(b.calls.length, 0, "quem pergunta é o sistema, sem passar pela IA");
  assert.deepEqual(buttons[0], { body: "Oi, Vinicius! Você deixou um pedido montado por aqui: 2 Frango com legumes e 1 Carne com abobrinha. Quer continuar esse pedido ou começar outro?", titles: ["Continuar pedido", "Começar outro"] });
  // "começar outro" escrito (sem tocar no botão): o carrinho é esvaziado na hora
  await handleCustomerMessages([msg("começar outro", "sc2")], repo, b.brain, NOW);
  assert.equal(st.conv.orderData, null);
  assert.match(String(b.calls[0].messages.at(-1)?.content), /carrinho: vazio/);
  // "não vou fazer pedido agora" também esvazia
  const n = fakeRepo({}, { orderData: cart, orderStatus: "building" });
  await handleCustomerMessages([msg("Não vou fazer pedido agora", "nn1")], n.repo, brainOf({ reply: "Tudo bem! Fico à disposição." }).brain, NOW);
  assert.equal(n.st.conv.orderData, null);
  // quem continua no mesmo embalo (sem pausa longa) não recebe a pergunta
  const k = fakeRepo({}, { orderData: cart, orderStatus: "building" });
  const bk = brainOf({ reply: "Anotei!", cart: [{ id: "P1", qty: 3 }] });
  await handleCustomerMessages([msg("mais um do P1", "kk1")], k.repo, bk.brain, NOW);
  assert.equal(bk.calls.length, 1);
  // resposta que ficou velha enquanto a IA pensava: não é enviada
  const late = fakeRepo();
  (late.repo as { settleMs?: number }).settleMs = 5;
  let checks = 0;
  late.repo.laterInbound = async () => ++checks >= 2; // nada novo antes da IA; chegou mensagem durante
  assert.deepEqual(await handleCustomerMessages([msg("queria pedir pratos low carb", "lt1")], late.repo, brainOf({ reply: "resposta velha" }).brain, NOW), ["merged"]);
  assert.equal(late.st.sent.length, 0);
});

test("carrinho esvaziado não leva a observação do pedido antigo para o próximo (Vinicius, 22/12)", async () => {
  const { st, repo } = fakeRepo();
  const b = brainOf({ reply: "Anotei!", cart: [{ id: "P1", qty: 2 }], notes: "janela de entrega: 9h às 12h" }, { reply: "Vamos começar de novo.", cart: [] }, { reply: "Anotei!", cart: [{ id: "P2", qty: 1 }] });
  await handleCustomerMessages([msg("2 do P1 de manhã", "e1")], repo, b.brain, NOW);
  assert.equal(st.conv.orderData?.notes, "janela de entrega: 9h às 12h");
  await handleCustomerMessages([msg("tira tudo", "e2")], repo, b.brain, NOW);
  await handleCustomerMessages([msg("quero 1 do P2", "e3")], repo, b.brain, NOW);
  assert.equal(st.conv.orderData?.notes, undefined);
});

test("Adriano 29/12: pedido da página do cardápio só troca o texto quando o carrinho ficou igual à lista enviada", () => {
  const page = "Olá! Quero fazer este pedido pelo cardápio (pratos congelados):\n1x PC2 Pacote Leve Clássicos (10 pratos)";
  assert.equal(menuOrderMatches(page, [{ qty: 1 }]), true);
  assert.equal(menuOrderMatches(`${page}\n2x C7 Quibe de forno`, [{ qty: 1 }]), false, "faltou um prato: vale o que a IA escreveu, que é onde ela avisa");
  assert.equal(menuOrderMatches(page, [{ qty: 2 }]), false);
  assert.equal(menuOrderMatches("quero 1 do PC2", [{ qty: 1 }]), false, "pedido digitado na conversa segue como antes");
});
