// Tabela de estados do atendente: cada estado em que uma conversa pode estar x cada tipo de mensagem do cliente x
// "voltou logo" ou "voltou horas depois". A IA aqui é a de pior caso (não marca nenhum campo, mantém o carrinho que
// recebeu): o que este teste afirma é o que o SISTEMA garante sozinho, sem depender de o modelo acertar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { handleCustomerMessages, withoutConfirmedClaim, FIXED, type Brain, type Conversation, type ConvPatch, type HistoryMsg, type WaRepo, type WaSettings } from "../src/server/wa-agent";
import type { MenuItem, OrderData } from "../src/domain/wa-order";
import type { WebhookEvent } from "../src/server/whatsapp/webhook";

const NOW = new Date("2026-12-22T16:00:00Z"); // terça, 13h em Brasília: dentro do horário
const MENU: MenuItem[] = [{ name: "Sopa Detox de legumes", price: 32, category: "cremes_sopas", tags: [], code: "S4" }, { name: "Carne com abobrinha", price: 32, category: "carnes", tags: [], code: "C77" }];
const line = (id: string, name: string, qty: number) => ({ id, name, qty, unit: 32, total: 32 * qty });
const CART: OrderData = { lines: [line("S4", MENU[0].name, 2)], subtotal: 64, freeDelivery: false, name: "Ana", address: "Rua A, 1, Tijuca", payment: "pix" };
const LAST: OrderData = { lines: [line("C77", MENU[1].name, 3)], subtotal: 96, freeDelivery: false, name: "Ana", address: "Rua A, 1, Tijuca", payment: "pix" };

type State = "sem pedido" | "carrinho em montagem" | "confirmado e não enviado" | "enviado" | "deixado de lado" | "acabou de fechar" | "carrinho + não enviado" | "carrinho + enviado";
const STATES: Record<State, Partial<Conversation>> = {
  "sem pedido": {},
  "carrinho em montagem": { orderData: CART, orderStatus: "building" },
  "confirmado e não enviado": { lastOrder: LAST, orderSent: false },
  "enviado": { lastOrder: LAST, orderSent: true },
  "deixado de lado": { lastOrder: LAST, orderSent: false, orderDropped: true },
  "acabou de fechar": { orderData: LAST, orderStatus: "handed_off", lastOrder: LAST, orderSent: false, handoffAt: NOW.toISOString() },
  "carrinho + não enviado": { orderData: CART, orderStatus: "building", lastOrder: LAST, orderSent: false },
  "carrinho + enviado": { orderData: CART, orderStatus: "building", lastOrder: LAST, orderSent: true },
};
type Ev = "oi" | "pergunta" | "novo item" | "começar outro" | "finalizar" | "pedido do cardápio" | "não agora";
const EVENTS: Record<Ev, string> = { "oi": "oi", "pergunta": "tem prato vegano?", "novo item": "quero 1 do C77", "começar outro": "começar outro", "finalizar": "pode finalizar",
  "pedido do cardápio": "Olá! Quero fazer este pedido pelo cardápio (pratos congelados):\n1x C77 Carne com abobrinha", "não agora": "não vou fazer pedido agora" };

/** Só para os testes da ficha de voz: ficha ligada, resposta da IA e instruções que ela recebeu. */
const voiceTest: { card: unknown; reply: string; system: string; emptyCart?: boolean } = { card: null, reply: "RESPOSTA DA IA", system: "" };
async function run(state: State, ev: Ev, idle: "logo" | "horas depois", tap?: { payload: string; title: string } | null, say?: string) {
  let conv = { id: "c1", workspaceId: "ws", waId: "5521999990000", contactName: "Ana", status: "bot", orderData: null, orderStatus: null, handoffAt: null, ...STATES[state] } as Conversation;
  const old = new Date(NOW.getTime() - (idle === "logo" ? 5 * 60_000 : 3 * 3600_000)).toISOString();
  const history: HistoryMsg[] = [{ author: "customer", body: "mensagem antiga", at: old }, { author: "agent", body: "resposta antiga", at: old },
    ...(state === "acabou de fechar" ? [{ author: "system" as const, body: "Falta só um passo…\n[botão: Enviar para a equipe → WhatsApp principal]", at: old }] : [])];
  const buttons: { body: string; titles: string[] }[] = [], ctas: string[] = [], texts: string[] = [], patches: ConvPatch[] = []; const ctaBodies: string[] = [];
  const repo = {
    workspaceForPhoneNumber: async () => "ws",
    settings: async () => ({ workspaceId: "ws", mode: "live", testNumbers: [], catalogClient: "leveamesa", teamNote: null, teamPhone: "5521968757990", voice: voiceTest.card } as unknown as WaSettings),
    copilotOwnerPhone: async () => null, conversation: async () => conv,
    logInbound: async (_c: Conversation, _w: string, body: string) => { history.push({ author: "customer", body, at: NOW.toISOString() }); return true; },
    history: async () => history.slice(-20),
    logOutbound: async (_c: Conversation, author: HistoryMsg["author"], body: string) => { history.push({ author, body, at: NOW.toISOString() }); },
    update: async (_id: string, p: ConvPatch) => { patches.push(p); conv = { ...conv, ...("order_data" in p ? { orderData: p.order_data ?? null } : {}), ...("order_status" in p ? { orderStatus: p.order_status ?? null } : {}), ...("order_dropped_at" in p ? { orderDropped: !!p.order_dropped_at } : {}), ...(p.last_order ? { lastOrder: p.last_order } : {}), ...("order_sent_at" in p && p.last_order ? { orderSent: !!p.order_sent_at } : {}) }; },
    menu: async () => MENU,
    locate: async () => ({ ok: true as const, point: { lat: -22.913, lng: -43.213 }, label: "cozinha" }),
    locateArea: async () => ({ ok: true as const, point: { lat: -22.913 + 3 / 111.195, lng: -43.213 }, label: "Rua General Cristóvão Barcelos, Laranjeiras, Rio de Janeiro", kind: "cep" as const }),
    sender: async () => ({ sendText: async (_t: string, b: string) => { texts.push(b); return { wamid: "t" }; }, sendButtons: async (_t: string, b: string, bs: { title: string }[]) => { buttons.push({ body: b, titles: bs.map((x) => x.title) }); return { wamid: "b" }; },
      sendCta: async (_t: string, b: string, label: string) => { ctas.push(label); ctaBodies.push(b); return { wamid: "u" }; } }),
    budgetOk: async () => true, recordUsage: async () => undefined, notifyTeam: async () => undefined,
  } as unknown as WaRepo;
  let seen = "";
  const brain = (async (req: { system?: string; messages: { content: unknown }[] }) => {
    seen = String(req.messages.at(-1)?.content); voiceTest.system = String(req.system ?? "");
    const cur = /carrinho: ([^;]*);/.exec(seen)?.[1] ?? "vazio";
    const kept = cur === "vazio" ? [] : [...cur.matchAll(/(\w+) x(\d+)/g)].map((m) => ({ id: m[1], qty: Number(m[2]) }));
    const cart = ev === "pedido do cardápio" ? [{ id: "C77", qty: 1 }] : [...kept, ...(ev === "novo item" ? [{ id: "C77", qty: 1 }] : [])];
    return { data: { reply: voiceTest.reply, cart: voiceTest.emptyCart ? [] : cart, stage: "montando", handoff: false, photos: [], health_goal: true }, usage: { input: 1, output: 1 } };
  }) as unknown as Brain;
  const e: WebhookEvent = { type: "message", phoneNumberId: "PN1", from: "5521999990000", wamid: "m1", at: NOW.toISOString(), text: tap ? tap.title : say ?? EVENTS[ev], kind: tap ? "button" : "text", contactName: "Ana", ...(tap ? { payload: tap.payload } : {}) };
  const [outcome] = await handleCustomerMessages([e], repo, brain, NOW);
  return { outcome, seen, buttons, ctas, ctaBodies, texts, cart: conv.orderData?.lines?.map((l) => `${l.id}x${l.qty}`).join(",") || "vazio", dropped: !!conv.orderDropped, patches, ai: !!seen };
}

const ALL_STATES = Object.keys(STATES) as State[], ALL_EVENTS = Object.keys(EVENTS) as Ev[];

test("estados: toda combinação responde ao cliente (nenhuma fica muda ou dá erro)", async () => {
  for (const s of ALL_STATES) for (const idle of ["logo", "horas depois"] as const) for (const ev of ALL_EVENTS) {
    const r = await run(s, ev, idle);
    assert.ok(r.outcome === "replied" || r.outcome === "order", `${s} / ${idle} / ${ev}: ${r.outcome}`);
    assert.ok(r.texts.length + r.buttons.length + r.ctas.length > 0, `${s} / ${idle} / ${ev}: nada foi enviado`);
    // a IA marca "objetivo de saúde" em tudo (pior caso) e não sugere prato: o lembrete de nutricionista não sai
    assert.ok(![...r.texts, ...r.buttons.map((b) => b.body)].some((t) => /nutricionista/i.test(t)), `${s} / ${idle} / ${ev}: lembrete de nutricionista sem sugestão`);
  }
});

test("estados: 'começar outro' e 'não vou fazer pedido agora' sempre deixam o carrinho vazio e o pedido pendente de lado", async () => {
  for (const s of ALL_STATES) for (const idle of ["logo", "horas depois"] as const) for (const ev of ["começar outro", "não agora"] as const) {
    const r = await run(s, ev, idle);
    assert.equal(r.cart, "vazio", `${s} / ${idle} / ${ev}`);
    assert.match(r.seen, /carrinho: vazio/, `${s} / ${idle} / ${ev}: a IA não recebe o carrinho antigo`);
    assert.doesNotMatch(r.seen, /PEDIDO NÃO FINALIZADO/, `${s} / ${idle} / ${ev}: a IA não recebe o pedido pendente`);
    if (STATES[s].orderSent === false) assert.ok(r.dropped, `${s} / ${idle} / ${ev}: o pedido não enviado fica marcado como deixado de lado`);
  }
});

test("estados: quem volta horas depois só cumprimentando, com carrinho montado, recebe a pergunta do sistema com botões", async () => {
  for (const s of ["carrinho em montagem", "carrinho + não enviado", "carrinho + enviado"] as const) {
    const r = await run(s, "oi", "horas depois");
    assert.equal(r.ai, false, s);
    assert.deepEqual(r.buttons[0]?.titles, ["Continuar pedido", "Começar outro"], s);
    assert.match(r.buttons[0].body, /^Oi, Ana! Você deixou um pedido montado por aqui: 2 Sopa Detox de legumes\. Quer continuar esse pedido ou começar outro\?$/);
    assert.equal(r.cart, "S4x2", "o carrinho fica como estava até o cliente decidir");
    const soon = await run(s, "oi", "logo");
    assert.equal(soon.ai, true, `${s} / logo`);
    assert.equal(soon.buttons.length, 0);
  }
});

test("estados: quem volta horas depois só cumprimentando, com pedido confirmado e não enviado, é lembrado pelo sistema", async () => {
  const r = await run("confirmado e não enviado", "oi", "horas depois");
  assert.equal(r.ai, false);
  assert.deepEqual(r.buttons[0]?.titles, ["Finalizar pedido", "Começar outro"]);
  assert.equal(r.buttons[0].body, "Oi, Ana! Seu pedido de 3 Carne com abobrinha ficou pronto por aqui, mas ainda não foi enviado. Quer finalizar esse pedido ou começar outro?");
  for (const s of ["enviado", "deixado de lado", "sem pedido"] as const) for (const ev of ["oi", "pergunta"] as const) {
    const q = await run(s, ev, "horas depois");
    assert.equal(q.buttons.length, 0, `${s} / ${ev}`);
    assert.doesNotMatch(q.seen, /PEDIDO NÃO FINALIZADO/, `${s} / ${ev}`);
  }
});

// O caso do Adriano em 23/12, 16h59: "Quero dois do c7" foi respondido com a pergunta sobre o pedido antigo.
test("estados: quem chega pedindo um prato ou perguntando algo nunca recebe a pergunta do pedido antigo na frente", async () => {
  for (const s of ALL_STATES) for (const idle of ["logo", "horas depois"] as const) for (const ev of ["pergunta", "novo item"] as const) {
    const r = await run(s, ev, idle);
    assert.equal(r.ai, true, `${s} / ${idle} / ${ev}: o pedido do cliente chega à IA`);
    assert.ok(!r.buttons.some((b) => /ficou pronto por aqui|deixou um pedido montado/.test(b.body)), `${s} / ${idle} / ${ev}`);
    if (ev === "novo item") assert.match(r.cart, /C77x/, `${s} / ${idle}: o prato pedido entra no carrinho`);
  }
  // com pedido antigo não enviado, a IA nem recebe a informação do pedido antigo: não tem como repetir a pergunta
  for (const idle of ["logo", "horas depois"] as const) for (const ev of ["pergunta", "novo item"] as const) {
    const u = await run("confirmado e não enviado", ev, idle);
    assert.doesNotMatch(u.seen, /PEDIDO NÃO FINALIZADO|Carne com abobrinha x3|C77 x3/, `${idle} / ${ev}`);
    assert.match(u.seen, /atenda o que ele pediu AGORA/, `${idle} / ${ev}`);
  }
  // pedido novo com um antigo não enviado: o antigo fica de lado e não é mais cobrado
  const r = await run("confirmado e não enviado", "novo item", "horas depois");
  assert.equal(r.cart, "C77x1");
  assert.ok(r.dropped);
  const { JUST_HELLO } = await import("../src/server/wa-agent");
  for (const t of ["oi", "Olá!!", "boa tarde, tudo bem?", "Oi 😊", "opa", "voltei"]) assert.ok(JUST_HELLO(t), t);
  for (const t of ["Quero dois do c7", "oi, tem prato vegano?", "oi quero 2 do F9", "qual o valor?", "entregam na Barra", "cardápio"]) assert.ok(!JUST_HELLO(t), t);
});

test("estados: 'pode finalizar' escrito fecha o pedido pendente; logo depois de fechar, a IA não cobra o envio de novo", async () => {
  for (const idle of ["logo", "horas depois"] as const) {
    const r = await run("confirmado e não enviado", "finalizar", idle);
    assert.equal(r.outcome, "order", idle);
    assert.ok(r.ctas.includes("Enviar pedido"), `${idle}: o botão de enviar vai de novo`);
    assert.equal(r.ai, false);
  }
  // sem pedido pendente, "pode finalizar" é conversa normal
  assert.equal((await run("sem pedido", "finalizar", "logo")).outcome, "replied");
  assert.equal((await run("enviado", "finalizar", "logo")).ctas.length, 0, "pedido já enviado não é reenviado por engano");
  // acabou de receber o botão de enviar e diz "oi" ou pergunta algo: a IA é avisada para não insistir
  for (const ev of ["oi", "pergunta"] as const) {
    const r = await run("acabou de fechar", ev, "logo");
    assert.match(r.seen, /PEDIDO CONFIRMADO HÁ POUCO, AGUARDANDO ENVIO/, ev);
    assert.doesNotMatch(r.seen, /PEDIDO NÃO FINALIZADO/, ev);
    assert.equal(r.buttons.length, 0, ev);
  }
});

test("estados: pedido vindo do cardápio substitui o carrinho em qualquer estado, sem pergunta no meio", async () => {
  for (const s of ALL_STATES) for (const idle of ["logo", "horas depois"] as const) {
    const r = await run(s, "pedido do cardápio", idle);
    assert.equal(r.ai, true, `${s} / ${idle}`);
    assert.equal(r.cart, "C77x1", `${s} / ${idle}`);
  }
});

test("estados: os botões acompanham a pergunta mesmo quando a IA esquece de marcar o campo", async () => {
  const mk = (conv: Partial<Conversation>, reply: string) => {
    let c = { id: "c1", workspaceId: "ws", waId: "5521999990000", contactName: "Ana", status: "bot", orderData: null, orderStatus: null, handoffAt: null, ...conv } as Conversation;
    const buttons: string[][] = [];
    const repo = { workspaceForPhoneNumber: async () => "ws", settings: async () => ({ workspaceId: "ws", mode: "live", testNumbers: [], catalogClient: "leveamesa", teamNote: null } as unknown as WaSettings), copilotOwnerPhone: async () => null, conversation: async () => c,
      logInbound: async () => true, history: async () => [], logOutbound: async () => undefined, update: async (_i: string, p: ConvPatch) => { c = { ...c, ...("order_data" in p ? { orderData: p.order_data ?? null } : {}) }; }, menu: async () => MENU,
      sender: async () => ({ sendText: async () => ({ wamid: "t" }), sendButtons: async (_t: string, _b: string, bs: { title: string }[]) => { buttons.push(bs.map((x) => x.title)); return { wamid: "b" }; } }), budgetOk: async () => true, recordUsage: async () => undefined, notifyTeam: async () => undefined } as unknown as WaRepo;
    const brain = (async (req: { messages: { content: unknown }[] }) => { const cur = /carrinho: ([^;]*);/.exec(String(req.messages.at(-1)?.content))?.[1] ?? "vazio"; return { data: { reply, cart: cur === "vazio" ? [] : [...cur.matchAll(/(\w+) x(\d+)/g)].map((m) => ({ id: m[1], qty: Number(m[2]) })), stage: "conversa", handoff: false, photos: [] }, usage: { input: 1, output: 1 } }; }) as unknown as Brain;
    return { repo, brain, buttons };
  };
  const e: WebhookEvent = { type: "message", phoneNumberId: "PN1", from: "5521999990000", wamid: "m1", at: NOW.toISOString(), text: "oi", kind: "text", contactName: "Ana" };
  // a mensagem do Vinicius de 22/12, 13h15: pergunta escrita pela IA, sem o campo dos botões
  const a = mk({ orderData: CART, orderStatus: "building" }, "Oi, Ana! Vi que seu pedido ficou montado com a Sopa Detox. Quer finalizar esse pedido ou começar outro?");
  await handleCustomerMessages([e], a.repo, a.brain, NOW);
  assert.deepEqual(a.buttons, [["Continuar pedido", "Começar outro"]]);
  const b = mk({ lastOrder: LAST, orderSent: true }, "Oi, Ana! Vai o de sempre, 3 Carne com abobrinha, no mesmo endereço?");
  await handleCustomerMessages([e], b.repo, b.brain, NOW);
  assert.deepEqual(b.buttons, [["O de sempre", "Quero variar"]]);
  const c = mk({ lastOrder: LAST, orderSent: false }, "Oi, Ana! Você montou um pedido que não foi enviado. Quer finalizar esse pedido ou começar outro?");
  await handleCustomerMessages([e], c.repo, c.brain, NOW);
  assert.deepEqual(c.buttons, [["Finalizar pedido", "Começar outro"]]);
});

test("estados: 'não quero finalizar' e perguntas sobre finalizar não reenviam o pedido", async () => {
  const { FINISH_TYPED } = await import("../src/server/wa-agent");
  for (const t of ["pode finalizar", "Finalizar", "sim, pode fechar", "quero finalizar o pedido", "finaliza aí", "pode enviar o pedido"]) assert.ok(FINISH_TYPED(t), t);
  for (const t of ["não quero finalizar esse pedido", "como faço pra finalizar o pedido?", "vou desistir de fechar o pedido", "quero cancelar, não enviar o pedido", "oi", "quero fechar a conta do mês"]) assert.ok(!FINISH_TYPED(t), t);
});

// O caso do Adriano em 23/12, 17h14: tocou em "Mudar algo" e recebeu só "mudar o pedido ou começar nova escolha?",
// com o lembrete de nutricionista no fim.
test("estados: 'Mudar algo' pergunta o que mudar (pratos, endereço ou pagamento), inclusive logo depois de confirmar", async () => {
  const change = { payload: "confirm:change", title: "Mudar algo" };
  for (const s of ["carrinho em montagem", "acabou de fechar"] as const) {
    const r = await run(s, "oi", "logo", change);
    assert.equal(r.ai, false, s);
    assert.equal(r.buttons[0]?.body, "Sem problema! O que você quer mudar?", s);
    assert.deepEqual(r.buttons[0]?.titles, ["Pratos", "Endereço", "Forma de pagamento"], s);
    assert.equal(r.cart, s === "acabou de fechar" ? "C77x3" : "S4x2", `${s}: o pedido continua como estava`);
    assert.ok(![...r.texts, ...r.buttons.map((b) => b.body)].some((t) => /nutricionista/i.test(t)), s);
  }
  const pay = await run("carrinho em montagem", "oi", "logo", { payload: "change:payment", title: "Forma de pagamento" });
  assert.equal(pay.ai, false);
  assert.equal(pay.buttons[0]?.body, "Como você prefere pagar?");
  assert.deepEqual(pay.buttons[0]?.titles, ["Pix", "Link de pagamento", "Na entrega"]);
  const addr = await run("carrinho em montagem", "oi", "logo", { payload: "change:address", title: "Endereço" });
  assert.equal(addr.ai, false);
  assert.match(addr.texts[0], /^Qual é o endereço de entrega\?/);
  assert.equal(addr.cart, "S4x2");
  const items = await run("carrinho em montagem", "oi", "logo", { payload: "change:items", title: "Pratos" });
  assert.ok(items.ctas.includes("Ver cardápio") || /Quero mudar os pratos do pedido/.test(items.seen), "abre o cardápio com os pratos marcados, ou a IA recebe o pedido claro");
  assert.equal(items.cart, "S4x2");
});

// O caso do Adriano em 23/12, 17h25: "Adriano, anotei 2 do C7 de novo", sem dizer que prato é o C7.
test("pedido por código: a resposta sempre traz o nome do prato", async () => {
  const { nameDishes } = await import("../src/server/wa-agent");
  const quibe = { id: "C7", name: "Quibe de forno com cream cheese, quinoa e mix de legumes", qty: 2 };
  assert.equal(nameDishes("Adriano, anotei 2 do C7 de novo. Quer que eu use o mesmo endereço?", [quibe]),
    "Adriano, anotei 2 do Quibe de forno com cream cheese, quinoa e mix de legumes (C7) de novo. Quer que eu use o mesmo endereço?");
  assert.equal(nameDishes("Anotado! Quer o mesmo endereço?", [quibe]), "Anotado! Quer o mesmo endereço?\n\nNo pedido: 2x Quibe de forno com cream cheese, quinoa e mix de legumes (C7).");
  const ok = "Anotado! 2 Quibe de forno com cream cheese, quinoa e mix de legumes (C7).";
  assert.equal(nameDishes(ok, [quibe]), ok, "quando o nome já está, nada muda");
  assert.equal(nameDishes("Anotei o c7 e o S5.", [quibe, { id: "S5", name: "Sopa Detox de legumes", qty: 1 }]), "Anotei o Quibe de forno com cream cheese, quinoa e mix de legumes (C7) e o Sopa Detox de legumes (S5).");
  assert.equal(nameDishes("Tudo certo.", []), "Tudo certo.");
  // na conversa inteira: a IA responde sem nome e o cliente recebe o nome
  const r = await run("sem pedido", "novo item", "logo");
  assert.match([...r.texts, ...r.buttons.map((b) => b.body)].join("\n"), /Carne com abobrinha \(C77\)/);
});

test("fechamento por botões: depois de um toque em pagamento ou endereço, o próximo passo é do sistema", async () => {
  const pix = await run("carrinho em montagem", "oi", "logo", { payload: "pay:pix", title: "Pix" });
  assert.equal(pix.ai, false, "com tudo preenchido, o resumo sai sem passar pela IA");
  assert.match(pix.buttons[0]?.body ?? "", /^Tudo certo! Confira o pedido antes de confirmar:\n\n\*?Resumo do pedido/);
  assert.match(pix.buttons[0].body, /2x Sopa Detox de legumes/);
  assert.deepEqual(pix.buttons[0].titles, ["Confirmar pedido", "Mudar algo"]);
  const other = await run("carrinho em montagem", "oi", "logo", { payload: "addr:new", title: "Outro endereço" });
  assert.equal(other.ai, false);
  assert.match(other.texts[0], /^Qual é o endereço de entrega\?/);
  const same = await run("carrinho + enviado", "oi", "logo", { payload: "addr:same", title: "Mesmo endereço" });
  assert.equal(same.ai, false);
  assert.deepEqual(same.buttons[0]?.titles, ["Confirmar pedido", "Mudar algo"]);
});

// O caso do Adriano em 23/12, 17h35: "Falar com humano" gerou duas mensagens quase iguais.
test("falar com a equipe: uma mensagem só, a do botão", async () => {
  const { beyondAnnouncement, nameDishes } = await import("../src/server/wa-agent");
  assert.equal(beyondAnnouncement("Adriano, vou passar o contato da nossa equipe para você. Logo abaixo vai aparecer um botão para o WhatsApp da nossa equipe, com o resumo da conversa."), "");
  assert.equal(beyondAnnouncement("Claro! Vou te passar para a equipe."), "");
  assert.equal(beyondAnnouncement("Em Nova Iguaçu a entrega é caso a caso: quem confirma é a nossa equipe. Vou passar o contato."), "Em Nova Iguaçu a entrega é caso a caso: quem confirma é a nossa equipe.");
  // prato que já está no pedido e é citado só pelo código também sai com o nome
  const quibe = { id: "C7", name: "Quibe de forno com cream cheese, quinoa e mix de legumes", qty: 2 };
  assert.equal(nameDishes("Posso seguir com o seu pedido de 2 do C7. Como prefere?", [], [quibe]), "Posso seguir com o seu pedido de 2 do Quibe de forno com cream cheese, quinoa e mix de legumes (C7). Como prefere?");
  assert.equal(nameDishes("Como prefere pagar?", [], [quibe]), "Como prefere pagar?", "prato que não mudou e não foi citado não é repetido");
});

// Retorno do Vinicius em 23/12/2026, 20h06 a 20h20 (conversa de teste dele com o atendente).
test("jeito de falar do Vinicius (23/12): trocas fixas no texto e resposta de entrega sem a distância", async () => {
  const { leveWording, carouselIntro } = await import("../src/server/wa-agent");
  assert.equal(leveWording("Tem sim, Vinicius! O desconto por quantidade é automático, sem código: de 10 a 14 pratos você ganha 10%, e de 15 pratos ou mais, 15%. Quer montar o seu pedido agora? Me manda os códigos ou nomes dos pratos que quer."),
    "Tem sim, Vinicius! O desconto por quantidade é automático (não precisa digitar nenhum cupom): de 10 a 14 pratos você ganha 10%, e de 15 pratos ou mais, 15%. Quer montar o seu pedido agora? É só me passar os códigos ou nomes dos pratos que você deseja.");
  assert.equal(leveWording("Entregamos sim, Vinicius! Para confirmar se o seu endereço entra na área, me manda o CEP com o endereço completo, por favor 😊"),
    "Entregamos sim, Vinicius! Para confirmar se o seu endereço está na nossa área de atendimento, me manda o CEP com o endereço completo, por favor 😊");
  assert.equal(leveWording("Agradeço pelo CEP, Vinicius!"), "Agradeço pelo retorno, Vinicius!");
  assert.equal(leveWording("Quer me mandar o código ou o nome dos pratos que você quer?"), "Quer me mandar o código ou o nome dos pratos que você deseja?");
  assert.equal(leveWording("Pedido sem código do prato não entra."), "Pedido sem código do prato não entra.", "só troca quando fala do desconto");
  const plain = "Seu pedido ficou em R$ 64,00. Quer fechar?";
  assert.equal(leveWording(plain), plain, "texto sem essas expressões não muda");
  // sugestão com pacotes: sem a frase "Você pode escolher individualmente…"
  const intro = carouselIntro("Para esse objetivo, sugiro estes pratos low carb.", { layout: "blocks", count: 5, packs: [{ each: 2, meals: 10, total: 270, perMeal: 27, pct: 10 }, { each: 3, meals: 15, total: 382.5, perMeal: 25.5, pct: 15 }], frozen: true } as never);
  assert.match(intro, /São \*5 pratos diferentes\*:\n\n📦 \*10 refeições/);
  assert.doesNotMatch(intro, /escolher individualmente/);
});

// Bateria de 24/12/2026, 18h51 (65 de 71): as seis respostas erradas, cada uma com o caso exato.
test("bateria de 24/12: desconto não perde os 10% e 15%; sábado, janelas e prato personalizado são ditos pelo sistema", async () => {
  const { withoutCouponPitch, dayHoursNote, windowsNote, LEVE_HOURS, LEVE_WINDOWS } = await import("../src/server/wa-agent");
  // "se eu pedir 15 pratos tenho desconto?": a frase com os percentuais era cortada por conter a palavra "cupom"
  const d = "Sim! O desconto por quantidade é automático (não precisa digitar nenhum cupom): de 10 a 14 pratos o desconto é de 10%, e de 15 pratos ou mais, 15%. Um pacote pronto conta como 10 pratos.";
  assert.equal(withoutCouponPitch(d), d);
  assert.equal(withoutCouponPitch("Tem desconto automático, sem precisar de cupom: 10% e 15%."), "Tem desconto automático, sem precisar de cupom: 10% e 15%.");
  assert.equal(withoutCouponPitch("Anotado! Na primeira compra você pode usar o cupom PEDIDO1. Quer fechar?"), "Anotado! Quer fechar?", "oferta de cupom sem o cliente pedir continua saindo");
  // "vocês entregam no sábado?"
  assert.equal(dayHoursNote("vocês entregam no sábado?", "Pode me contar um pouco mais?", LEVE_HOURS), "Aos sábados as entregas vão das 11h às 17h, com área de entrega reduzida.");
  assert.equal(dayHoursNote("entregam no fim de semana?", "", LEVE_HOURS), "Aos sábados e domingos as entregas vão das 11h às 17h, com área de entrega reduzida.");
  assert.equal(dayHoursNote("qual o horário de entrega na sexta?", "", LEVE_HOURS), "Às sextas as entregas vão das 9h às 17h.");
  assert.equal(dayHoursNote("vocês entregam no sábado?", "Aos sábados entregamos das 11h às 17h, com área reduzida.", LEVE_HOURS), null, "se a resposta já traz o horário, nada é repetido");
  assert.equal(dayHoursNote("quero 2 do C7 pra sábado às 15h", "", LEVE_HOURS), null, "com hora pedida, quem responde é a regra do horário");
  assert.equal(dayHoursNote("tem prato vegano?", "", LEVE_HOURS), null);
  // "quais são os horários que posso escolher pra receber?"
  const w = windowsNote("quais são os horários que posso escolher pra receber?", "As entregas são de segunda a quinta, das 9h às 22h.", LEVE_WINDOWS);
  assert.equal(w, "De segunda a quinta você escolhe entre estas janelas: 9h às 12h, 12h às 16h, 16h às 18h ou 18h às 22h (depende da localização: confirmo pelo WhatsApp principal). Sexta, sábado e domingo as janelas ficam dentro do horário de entrega do dia.");
  assert.equal(windowsNote("qual o horário de vocês?", "", LEVE_WINDOWS), null);
  assert.equal(windowsNote("quais as janelas de entrega?", "9h às 12h, 12h às 16h…", LEVE_WINDOWS), null);
  // na conversa: a IA responde qualquer coisa (e marca objetivo de saúde em tudo) e o sistema completa
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body)].join("\n");
  assert.match(all(await run("sem pedido", "oi", "logo", null, "vocês entregam no sábado?")), /Aos sábados as entregas vão das 11h às 17h, com área de entrega reduzida\./);
  assert.match(all(await run("sem pedido", "oi", "logo", null, "quais são os horários que posso escolher pra receber?")), /12h às 16h, 16h às 18h ou 18h às 22h/);
  const plan = all(await run("sem pedido", "oi", "logo", null, "vocês fazem marmita personalizada seguindo a dieta da minha nutri?"));
  assert.match(plan, /é só enviar o seu plano alimentar para a gente, que retorna em até 24h/);
  assert.doesNotMatch(plan, /nutricionista/, "pedido de prato personalizado não é sugestão: sem o lembrete");
});

test("bateria de 24/12: 'Itaipava' é a cidade, não a Rua Itaipava do Rio", async () => {
  const { geocodeArea } = await import("../src/server/geocode");
  const calls: string[] = [];
  const f = (async (u: URL | string) => {
    const url = new URL(String(u)); calls.push(url.searchParams.get("q") ?? "");
    const bounded = url.searchParams.get("bounded") === "1";
    const hits = bounded
      ? [{ lat: "-22.9655", lon: "-43.2225", name: "Rua Itaipava", display_name: "Rua Itaipava, Jardim Botânico, Rio de Janeiro", type: "residential", address: { city: "Rio de Janeiro" } }]
      : [{ lat: "-22.3861", lon: "-43.1322", name: "Itaipava", display_name: "Itaipava, Petrópolis, Rio de Janeiro", addresstype: "village", address: { city: "Petrópolis" } }];
    return { ok: true, status: 200, json: async () => hits } as unknown as Response;
  }) as unknown as typeof fetch;
  const r = await geocodeArea("Itaipava", f, {});
  assert.ok(r.ok && r.outside === true, JSON.stringify(r));
  assert.ok(r.ok && /Petrópolis/.test(r.label));
  // quem escreve a rua continua achando a rua
  const street = await geocodeArea("Rua Itaipava", f, {});
  assert.ok(street.ok && !street.outside && /Rua Itaipava/.test(street.label), JSON.stringify(street));
});

// Primeira bateria automática, 24/12/2026, 21h34 (66 de 71).
test("bateria automática de 24/12: pacotes com preço, horário exato vai para a equipe, plano alimentar não é cortado, plural não repete o prato", async () => {
  const { packsNote, beyondAnnouncement, nameDishes } = await import("../src/server/wa-agent");
  const menu = [...MENU, { name: "Pacote Leve Clássicos (10 pratos)", price: 291.6, category: "pacotes", tags: [], code: "PC2" }, { name: "Pacote Leve Cremes e Sopas (10 pratos)", price: 180, category: "pacotes", tags: [], code: "PC5" }] as MenuItem[];
  assert.match(packsNote("vocês têm pacote fechado?", "Temos sim! São 6 pacotes prontos de 10 pratos, com 10% de desconto.", menu)!, /^Pacotes prontos de 10 pratos, já com 10% de desconto: Leve Clássicos R\$\s?291,60; Leve Cremes e Sopas R\$\s?180,00\.$/);
  assert.equal(packsNote("vocês têm pacote fechado?", "Temos: Leve Clássicos por R$ 291,60.", menu), null, "se a resposta já traz preço, nada é repetido");
  assert.equal(packsNote("quero o pacote vegetariano", "Anotado!", menu), null, "quem já está escolhendo não recebe a lista de novo");
  assert.equal(packsNote("tem prato vegano?", "Tem sim.", menu), null);
  // a frase do plano alimentar cita o botão e mesmo assim fica
  assert.equal(beyondAnnouncement("Fazemos pratos personalizados, sim! Envie o plano alimentar da sua nutri pelo botão que vai aparecer logo abaixo. Nossa equipe retorna por lá em até 24h."),
    "Fazemos pratos personalizados, sim! Envie o plano alimentar da sua nutri pelo botão que vai aparecer logo abaixo. Nossa equipe retorna por lá em até 24h.");
  // "Anotei 12 Sopas Detox de legumes": o prato já foi citado, no plural
  const sopa = { id: "S5", name: "Sopa Detox de legumes", qty: 12 };
  assert.equal(nameDishes("Anotei 12 Sopas Detox de legumes. Qual o seu nome?", [sopa]), "Anotei 12 Sopas Detox de legumes. Qual o seu nome?");
  // horário exato: o sistema diz que vê com a equipe
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body)].join("\n");
  assert.match(all(await run("sem pedido", "oi", "logo", null, "preciso que chegue exatamente às 14h30, dá?")), /eu vejo a melhor maneira de atender e te respondo pelo nosso WhatsApp principal/); // sem citar a equipe desde 28/12 (Vinicius)
  assert.doesNotMatch(all(await run("sem pedido", "oi", "logo", null, "pode ser às 14h30?")), /melhor maneira de atender/);
});

// Bateria automática de 24/12, 21h43 (69 de 71): a IA respondeu "posso ajudar com mais alguma coisa?" a um CEP.
test("mensagem que é só um CEP: o sistema confere a entrega mesmo que a IA não peça", async () => {
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body)].join("\n");
  for (const cep of ["22245110", "22245-110", "meu cep é 22245-110"]) {
    const out = all(await run("sem pedido", "oi", "logo", null, cep));
    assert.match(out, /Entregamos sim em \*22245-?110 \(Rua General Cristóvão Barcelos, Laranjeiras, Rio de Janeiro\)\*! A taxa de entrega é de R\$\s?6,90/, cep);
  }
  assert.doesNotMatch(all(await run("sem pedido", "oi", "logo", null, "tem prato vegano?")), /Entregamos sim em/);
});

// Bateria automática de 24/12, 21h52 (69 de 71): troco sem sugerir Pix; "ou É só me passar" no meio da frase.
test("troco: o sistema sugere o troco por Pix; a troca de frase no meio da sentença entra em minúscula", async () => {
  const { leveWording } = await import("../src/server/wa-agent");
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body)].join("\n");
  assert.match(all(await run("sem pedido", "oi", "logo", null, "vou pagar em dinheiro, vocês levam troco pra 100?")), /Se preferir, o troco pode ser por Pix, que é mais prático\./);
  assert.equal(leveWording("Abra o cardápio no botão, ou me manda os códigos ou nomes dos pratos que você quer."), "Abra o cardápio no botão, ou é só me passar os códigos ou nomes dos pratos que você deseja.");
  assert.equal(leveWording("Quer montar o pedido? Me manda os códigos ou nomes dos pratos que quer."), "Quer montar o pedido? É só me passar os códigos ou nomes dos pratos que você deseja.");
});

test("Vinicius 28/12: saudação fixa com o botão do cardápio para quem só cumprimenta, sem depender da IA", async () => {
  const { leveGreeting } = await import("../src/server/wa-agent");
  const TEXT = "Que bom ter você por aqui 😊\nVocê gostaria de fazer seu pedido? É só clicar no botão abaixo para ver o nosso cardápio ou, se preferir, me envie os nomes ou códigos dos pratos que eu tiro o seu pedido agora mesmo!";
  assert.equal(leveGreeting("bom dia", "vinicius", new Date("2026-12-28T15:16:00Z")), `Bom dia, Vinicius! ${TEXT}`);
  assert.equal(leveGreeting("oi", "Ana", new Date("2026-12-28T15:16:00Z")), `Boa tarde, Ana! ${TEXT}`, "12h16 em Brasília");
  assert.equal(leveGreeting("olá", "", new Date("2026-12-28T12:00:00Z")), `Bom dia! ${TEXT}`, "9h em Brasília, sem nome");
  assert.equal(leveGreeting("oi", "🙂🙂", new Date("2026-12-28T23:30:00Z")), `Boa noite! ${TEXT}`, "nome que não é nome fica de fora");
  // quem chega só cumprimentando, sem pedido montado nem pedido anterior: o sistema responde, com o botão
  const r = await run("sem pedido", "oi", "horas depois");
  assert.equal(r.ai, false, "a saudação não passa pela IA");
  assert.deepEqual(r.ctas, ["Ver cardápio"]);
  assert.match(r.ctaBodies[0], /^(Bom dia|Boa tarde|Boa noite), Ana! Que bom ter você por aqui 😊\nVocê gostaria de fazer seu pedido\? É só clicar no botão abaixo para ver o nosso cardápio ou, se preferir, me envie os nomes ou códigos dos pratos que eu tiro o seu pedido agora mesmo!$/);
  assert.equal(r.texts.length, 0); assert.equal(r.buttons.length, 0);
  assert.match((await run("sem pedido", "oi", "horas depois", null, "boa noite")).ctaBodies[0], /^Boa noite, Ana!/);
  // no meio de uma conversa em andamento, "oi" segue com a IA; quem já chega pedindo não recebe a saudação
  assert.equal((await run("sem pedido", "oi", "logo")).ai, true);
  const asks = await run("sem pedido", "oi", "horas depois", null, "oi, quero dois do C7");
  assert.equal(asks.ai, true); assert.ok(!asks.ctaBodies.some((b) => /Você gostaria de fazer seu pedido/.test(b)));
});

test("Vinicius 28/12: vale do iFood, Swile e Caju são aceitos; a negativa da IA sai e o sistema responde", async () => {
  const { VOUCHER_ASK, VOUCHER_NOTE, withoutVoucherDenial } = await import("../src/server/wa-agent");
  for (const t of ["aceita o vale refeição do ifood?", "posso pagar com swile?", "vcs aceitam caju?", "passa cartão flash?", "aceita VR?", "pagamento com ticket alimentação"]) assert.equal(VOUCHER_ASK(t), true, t);
  for (const t of ["vocês estão no ifood?", "tem suco de caju?", "quero o prato flash", "oi"]) assert.equal(VOUCHER_ASK(t), false, t);
  assert.equal(withoutVoucherDenial("Não temos essa opção, Vinicius. Aceitamos Pix, link de pagamento ou pagamento na entrega. Qual você prefere?"), "Aceitamos Pix, link de pagamento ou pagamento na entrega. Qual você prefere?");
  assert.equal(withoutVoucherDenial("Oi! Infelizmente não aceitamos o vale do iFood. Aceitamos Pix."), "Oi! Aceitamos Pix.");
  // o caso exato de 28/12, com a pior resposta da IA
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  const out = all(await run("sem pedido", "oi", "logo", null, "aceita o vale refeição do ifood?"));
  assert.ok(out.includes(VOUCHER_NOTE), out);
  assert.match(VOUCHER_NOTE, /Aceitamos sim!.*qualquer bandeira.*iFood Benefícios, Swile, Caju e Flash.*na entrega, na maquininha/);
});

test("Vinicius 28/12: entrega para hoje sem citar a equipe ('eu verifico a possibilidade')", async () => {
  const { leveWording, ourTeam } = await import("../src/server/wa-agent");
  const said = "Entregamos sim, Vinicius! Para ver se o seu endereço está na nossa área de atendimento para hoje, me manda o CEP com o endereço completo, por favor 😊 Assim que você mandar, eu verifico com a equipe a possibilidade de entregar ainda hoje.";
  assert.equal(leveWording(ourTeam(said)), "Entregamos sim, Vinicius! Para ver se o seu endereço está na nossa área de atendimento para hoje, me manda o CEP com o endereço completo, por favor 😊 Assim que você mandar, eu verifico a possibilidade de entregar ainda hoje.");
  assert.equal(leveWording("Vejo com a nossa equipe se dá para entregar hoje."), "Vejo se dá para entregar hoje.");
  // frases em que a equipe faz algo (confirma, envia o link) continuam como combinado (T1)
  // "acho que dá pra tirar de tudo": toda frase em que o atendente diz que vai conferir sai sem a equipe
  assert.equal(leveWording("Como você precisa de um horário mais exato que a janela, eu vejo com a nossa equipe a melhor maneira de atender."), "Como você precisa de um horário mais exato que a janela, eu vejo a melhor maneira de atender.");
  assert.equal(leveWording(ourTeam("Ótimo, Vinicius! Agora me manda o endereço completo com rua, número, complemento e bairro, por favor 😊 Assim eu verifico com a equipe a possibilidade de entregar ainda hoje.")), "Ótimo, Vinicius! Agora me manda o endereço completo com rua, número, complemento e bairro, por favor 😊 Assim eu verifico a possibilidade de entregar ainda hoje.");
  assert.equal(leveWording("Quem confirma o dia da entrega é a nossa equipe."), "Quem confirma o dia da entrega é a nossa equipe.");
});

test("Vinicius 28/12: com o CEP já informado, o atendente pede só número e complemento", async () => {
  const { afterCep, CEP } = await import("../src/server/wa-agent");
  assert.equal(afterCep("Ótimo, Vinicius! Agora me manda o endereço completo com rua, número, complemento e bairro, por favor 😊"), "Ótimo, Vinicius! Agora me manda o número e o complemento, por favor 😊");
  assert.equal(afterCep("Me envie o seu endereço completo (rua, número, complemento e bairro)."), "Me envie o número e o complemento.");
  assert.equal(afterCep("Qual a rua, número, complemento e bairro?"), "Qual o número e o complemento?");
  assert.ok(CEP.test("meu cep é 22245-070") && CEP.test("22245070") && !CEP.test("pedido 123456789") && !CEP.test("21 99999-0000"));
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  // o caso exato de 28/12: o cliente manda o CEP e a IA, na pior resposta, pede rua e bairro de novo
  const worst = "RESPOSTA: me manda o endereço completo com rua, número, complemento e bairro";
  assert.equal(afterCep(worst), "RESPOSTA: me manda o número e o complemento");
  const out = all(await run("sem pedido", "oi", "logo", null, "22245-070"));
  assert.doesNotMatch(out, /rua, n[uú]mero, complemento e bairro|endere[cç]o completo/);
});

test("28/12: CEP no meio da mensagem — o sistema diz a rua e o bairro que achou, e o atendente pede só número e complemento", async () => {
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  const out = all(await run("sem pedido", "oi", "logo", null, "queria saber se vocês conseguem entregar ainda hoje, meu cep é 22245-070 e eu quero dois pratos de frango para o almoço"));
  assert.match(out, /Pelo CEP, o endereço é \*Rua General Cristóvão Barcelos, Laranjeiras, Rio de Janeiro\*\. Se não for esse, é só me avisar\./);
  assert.doesNotMatch(out, /rua, n[uú]mero, complemento e bairro|endere[cç]o completo/);
  // mensagem que é só o CEP: a resposta do sistema sobre a entrega já traz a rua; a frase não é repetida
  const only = all(await run("sem pedido", "oi", "logo", null, "22245-070"));
  assert.match(only, /Entregamos sim em \*22245-070 \(Rua General Cristóvão Barcelos, Laranjeiras, Rio de Janeiro\)\*/);
  assert.doesNotMatch(only, /Pelo CEP, o endereço é/);
});

test("Vinicius 28/12: 'nossa equipe' sai de tudo o que o atendente diz; o que a equipe faria vira primeira pessoa", async () => {
  const { noTeam, ourTeam, FIXED } = await import("../src/server/wa-agent");
  const say = (t: string) => noTeam(ourTeam(t));
  assert.equal(say("Quem confirma o dia da entrega é a nossa equipe."), "Eu confirmo pelo nosso WhatsApp principal o dia da entrega.");
  assert.equal(say("A equipe entra em contato para confirmar o dia."), "Eu entro em contato pelo nosso WhatsApp principal para confirmar o dia.");
  assert.equal(say("Aceitamos Pix ou link de pagamento no crédito ou débito (a nossa equipe envia o link)."), "Aceitamos Pix ou link de pagamento no crédito ou débito (eu envio o link pelo nosso WhatsApp principal).");
  assert.equal(say("Em *Caxias* a entrega é caso a caso: quem confirma se dá para entregar é a nossa equipe. Quer que eu te passe o contato da nossa equipe?"), "Em *Caxias* a entrega é caso a caso: eu confirmo pelo nosso WhatsApp principal se dá para entregar. Quer que eu te passe o nosso contato?");
  assert.equal(say("O Pix deste pedido quem envia é a nossa equipe, depois de conferir o cupom."), "O Pix deste pedido eu envio pelo nosso WhatsApp principal, depois de conferir o cupom.");
  assert.equal(say("Claro, vou te passar o contato da equipe 😊"), "Claro, vou te passar o nosso contato 😊");
  assert.equal(say("Eu verifico com a equipe a possibilidade de entregar ainda hoje."), "Eu verifico a possibilidade de entregar ainda hoje e te respondo pelo nosso WhatsApp principal.");
  assert.equal(say("Pode falar com a nossa equipe pelo botão."), "Pode falar com a gente pelo botão.");
  // nenhum texto fixo do sistema cita a equipe
  for (const t of Object.values(FIXED as Record<string, string>)) assert.doesNotMatch(say(t), /equipe/i, t);
  assert.equal(FIXED.fallback, "Vou conferir isso e já te respondo por aqui, só um instante. 🙏");
  // conversa inteira, com a pior resposta da IA
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  for (const ask of ["vocês entregam em Duque de Caxias?", "preciso que chegue exatamente às 14h30, dá?", "22245-070", "sigo um plano alimentar da minha nutri, fazem pratos personalizados?"]) assert.doesNotMatch(all(await run("sem pedido", "oi", "logo", null, ask)), /equipe/i, ask);
});

test("bateria de 28/12 (71 de 74): prato pronto dentro do horário leva o contato pelo sistema; fim de semana diz 'área reduzida'", async () => {
  const { HOT_ASK } = await import("../src/server/wa-agent");
  for (const t of ["quero um almoço quentinho pra agora, vocês têm prato pronto?", "tem prato quente?", "quero almoçar agora", "dá pra pedir para agora?"]) assert.ok(HOT_ASK.test(t), t);
  for (const t of ["quero dois do C7", "agora quero pagar", "vocês entregam no sábado?"]) assert.ok(!HOT_ASK.test(t), t);
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  // a IA do teste nunca passa o contato: quem garante é o sistema (NOW do teste é dentro do horário)
  const hot = await run("sem pedido", "oi", "logo", null, "quero um almoço quentinho pra agora, vocês têm prato pronto?");
  assert.equal(hot.outcome, "handoff"); assert.match(all(hot), /pelo nosso WhatsApp principal/); assert.doesNotMatch(all(hot), /equipe/i);
  // a frase inteira é do sistema: a resposta da IA ("RESPOSTA DA IA", no teste) não vai para o cliente
  // Adriano 29/12: "consumo imediato", uma mensagem curta só, e o botão não diz "Falar com a gente"
  assert.equal(all(hot), "Por aqui são só os pratos congelados. Para pratos de consumo imediato, o atendimento é pelo nosso WhatsApp principal: é só tocar no botão abaixo. 👇");
  assert.deepEqual(hot.ctas, ["WhatsApp principal"]); assert.equal(hot.texts.length, 0, "uma mensagem só, a do botão");
  assert.doesNotMatch(all(hot), /prato pronto|falar com a gente|resumo da conversa/i);
  const typo = await run("sem pedido", "oi", "logo", null, "Mas e se eu quiser enconmendar um prato pra comer agora?");
  assert.equal(typo.outcome, "handoff"); assert.deepEqual(typo.ctas, ["WhatsApp principal"]);
  assert.match(all(await run("sem pedido", "oi", "logo", null, "vocês entregam no sábado?")), /área de entrega (é )?reduzida/);
});

test("28/12: botões da Leve à Mesa sem citar a equipe ('Enviar pedido', 'Falar com a gente'); pedido enviado com o rótulo antigo continua reconhecido", async () => {
  const person = await run("sem pedido", "oi", "logo", null, "quero um almoço quentinho pra agora, vocês têm prato pronto?");
  // desde 29/12 o prato de consumo imediato tem botão próprio (Adriano: "ele já está falando com a gente")
  assert.deepEqual(person.ctas, ["WhatsApp principal"]);
  const human = await run("sem pedido", "oi", "logo", null, "quero falar com um atendente");
  if (human.ctas.length) assert.deepEqual(human.ctas, ["Falar com a gente"]);
  // "acabou de fechar" tem no histórico o botão com o rótulo antigo: o sistema ainda entende que o envio acabou de sair
  const closed = await run("acabou de fechar", "oi", "logo", null, "obrigado!");
  assert.ok(!closed.ctas.includes("Enviar pedido") && !closed.ctas.includes("Enviar para a equipe"), "não repete o botão de enviar");
});

test("ficha de voz: desligada, nada muda; ligada, entra nas instruções, orienta o tom e ajusta só o texto da IA", async () => {
  const { LEO_CARD } = await import("../src/domain/voice");
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  const robotic = "Boa tarde! Que bom ter você por aqui 😊 Fico feliz em ajudar! Excelente escolha! Me diz os pratos que você quer!";
  try {
    voiceTest.reply = robotic;
    // desligada: o texto da IA sai como sempre saiu, e as instruções não falam de voz
    const off = await run("carrinho em montagem", "oi", "logo", null, "quero mais um");
    assert.ok(all(off).includes("Fico feliz em ajudar"), all(off)); assert.doesNotMatch(voiceTest.system, /COMO VOCÊ FALA/); assert.doesNotMatch(off.seen, /tom desta resposta/);
    // ligada
    voiceTest.card = LEO_CARD;
    const on = await run("carrinho em montagem", "oi", "logo", null, "achei meio caro");
    assert.match(voiceTest.system, /COMO VOCÊ FALA \(voz\)\. As regras e os textos combinados acima valem sempre/);
    assert.ok(voiceTest.system.indexOf("COMO VOCÊ FALA") > voiceTest.system.length * 0.7, "a voz vem depois das regras");
    assert.match(on.seen, /\[tom desta resposta: O cliente achou caro/);
    const out = all(on);
    assert.doesNotMatch(out, /Fico feliz em ajudar|Excelente escolha|Que bom ter você|Boa tarde/); assert.ok(out.includes("Me diz os pratos que você quer"), out);
    // o que é do sistema e foi combinado com o Vinicius continua igual com a voz ligada
    voiceTest.reply = "RESPOSTA DA IA";
    const greet = await run("sem pedido", "oi", "horas depois");
    assert.match(greet.ctaBodies[0], /Que bom ter você por aqui 😊\nVocê gostaria de fazer seu pedido\?/);
    const goal = all(await run("sem pedido", "oi", "logo", null, "quero ficar fortinho, o que você indica?"));
    assert.match(goal, /nutricionista/);
    const voucher = all(await run("sem pedido", "oi", "logo", null, "aceita o vale refeição do ifood?"));
    assert.match(voucher, /Aceitamos sim! Vale-refeição e vale-alimentação de qualquer bandeira/);
  } finally { voiceTest.card = null; voiceTest.reply = "RESPOSTA DA IA"; }
});

test("comparação de voz de 28/12: 'tira um' diminui 1 e não esvazia o carrinho; quem chega perguntando não recebe o roteiro de boas-vindas", async () => {
  const { withoutInvite } = await import("../src/server/wa-agent");
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  // carrinho em montagem tem S4 x2; a IA do teste devolve o que recebeu, então simulamos a pior resposta: carrinho vazio
  try {
    voiceTest.reply = "Pronto, tirei. Seu carrinho ficou sem pratos por enquanto.";
    voiceTest.emptyCart = true;
    const r = await run("carrinho em montagem", "oi", "logo", null, "na verdade tira um");
    assert.equal(r.cart, "S4x1", "ficou 1, não zero");
    assert.match(all(r), /Pronto, tirei um\. Ficou 1x .+ \(S4\)\./); assert.doesNotMatch(all(r), /sem pratos/);
    // pedir para tirar o prato inteiro continua tirando
    const whole = await run("carrinho em montagem", "oi", "logo", null, "tira o prato todo");
    assert.equal(whole.cart, "vazio");
  } finally { voiceTest.reply = "RESPOSTA DA IA"; voiceTest.emptyCart = false; }
  const scripted = "Oi! Que bom ter você por aqui 😊 Você gostaria de fazer seu pedido? É só clicar no botão abaixo para ver o nosso cardápio ou, se preferir, me envie os nomes ou códigos dos pratos que eu tiro o seu pedido agora mesmo!\n\nEntregamos sim na Barra.";
  assert.equal(withoutInvite(scripted), "Oi! Que bom ter você por aqui 😊\n\nEntregamos sim na Barra.", "fica no máximo uma frase curta de boas-vindas");
  // "quero fazer um pedido": o convite de abrir o cardápio é a resposta; só a pergunta repetida sai (comparação de 28/12)
  assert.equal(withoutInvite("Que bom ter você por aqui 😊 Você gostaria de fazer seu pedido? É só clicar no botão abaixo para ver o nosso cardápio ou, se preferir, me envie os nomes ou códigos dos pratos que eu tiro o seu pedido agora mesmo!"), "Que bom ter você por aqui 😊 É só clicar no botão abaixo para ver o nosso cardápio ou, se preferir, me envie os nomes ou códigos dos pratos que eu tiro o seu pedido agora mesmo!");
  assert.equal(withoutInvite("😊\n\nEntregamos sim em *Barra da Tijuca*!"), "Entregamos sim em *Barra da Tijuca*!", "emoji solto no começo sai");
  assert.equal(withoutInvite("Entregamos sim! Me passa seu CEP."), "Entregamos sim! Me passa seu CEP.");
  try {
    voiceTest.reply = scripted;
    const q = all(await run("sem pedido", "oi", "logo", null, "oi vcs entregam na barra?"));
    assert.doesNotMatch(q, /Você gostaria de fazer seu pedido/); assert.match(q, /Entregamos sim/);
  } finally { voiceTest.reply = "RESPOSTA DA IA"; }
  // quem só cumprimenta continua recebendo a saudação inteira do Vinicius
  assert.match((await run("sem pedido", "oi", "horas depois")).ctaBodies[0], /Você gostaria de fazer seu pedido\?/);
});

test("conversas reais de 28/12: nome da rua não vira nome do cliente, um agradecimento só e saudação uma vez por conversa", async () => {
  const { nameFromAddress, withoutWrongName } = await import("../src/server/wa-agent");
  const { dedupeThanks, stripRepeatGreeting } = await import("../src/domain/voice");
  // "Lucio costa 5750, 902, Barra da tijuca" é a Avenida Lúcio Costa
  assert.equal(nameFromAddress("Lucio", "Lucio costa 5750, 902, Barra da tijuca"), true);
  assert.equal(nameFromAddress("Lucio Costa", "Lucio costa 5750, 902, Barra da tijuca"), true);
  assert.equal(nameFromAddress("Visconde", "Rua visconde de santa isabel nº 69 apt. 305 - Grajaú"), true);
  // nome dito à parte do endereço, ou apresentado como nome, vale
  assert.equal(nameFromAddress("Ricardo", "Ricardo. Rua visconde de santa isabel nº 69 apt. 305 - Grajaú"), false);
  assert.equal(nameFromAddress("Bernardo Martins", "Bernardo Martins"), false);
  assert.equal(nameFromAddress("Lucio", "meu nome é Lucio, moro na Lucio costa 5750"), false);
  assert.equal(nameFromAddress(null, "Lucio costa 5750"), false);
  assert.equal(withoutWrongName("Agradeço pelo endereço, Lucio! Qual é o seu nome completo, por favor?", [null, "Bê"]), "Agradeço pelo endereço! Qual é o seu nome completo, por favor?");
  assert.equal(withoutWrongName("Agradeço, Bernardo! Como prefere pagar?", ["Bernardo Martins", null]), "Agradeço, Bernardo! Como prefere pagar?");
  assert.equal(withoutWrongName("Boa tarde, Ricardo! Anotei.", [null, "ricardo silva"]), "Boa tarde, Ricardo! Anotei.");
  assert.equal(dedupeThanks("Agradeço pelo endereço! Agradeço por me passar tudo certinho. Qual é o seu nome completo, por favor?"), "Agradeço pelo endereço! Qual é o seu nome completo, por favor?");
  assert.equal(dedupeThanks("Obrigado!"), "Obrigado!");
  assert.equal(stripRepeatGreeting("Boa tarde! Que bom ter você por aqui 😊 Anotei o seu pedido: 1 Filé de frango."), "Anotei o seu pedido: 1 Filé de frango.");
  assert.equal(stripRepeatGreeting("Agradeço, Bernardo! Que bom ter você por aqui. Agora me diga, por favor, como prefere pagar."), "Agradeço, Bernardo! Agora me diga, por favor, como prefere pagar.");
  assert.equal(stripRepeatGreeting("Oi!"), "Oi!", "nunca esvazia");
  // conversa inteira, com as respostas exatas que a IA deu
  const all = (r: Awaited<ReturnType<typeof run>>) => [...r.texts, ...r.buttons.map((b) => b.body), ...r.ctaBodies].join("\n");
  try {
    voiceTest.reply = "Agradeço pelo endereço, Lucio! Agradeço por me passar tudo certinho. Qual é o seu nome completo, por favor?";
    const a = all(await run("carrinho em montagem", "oi", "logo", null, "Lucio costa 5750, 902, Barra da tijuca"));
    assert.ok(a.includes("Agradeço pelo endereço! Qual é o seu nome completo, por favor?"), a); assert.doesNotMatch(a, /Lucio[!,]/);
    voiceTest.reply = "Boa tarde! Que bom ter você por aqui 😊 Anotei o seu pedido. Pode me passar seu nome e o endereço de entrega, por favor?";
    const b = all(await run("carrinho em montagem", "oi", "logo", null, "quero mais um"));
    assert.doesNotMatch(b, /Que bom ter você por aqui|Boa tarde/); assert.match(b, /Anotei o seu pedido/);
    // depois de horas sem conversa, cumprimentar de novo é normal
    const later = all(await run("carrinho em montagem", "oi", "horas depois", null, "quero mais um"));
    assert.match(later, /Boa tarde/);
  } finally { voiceTest.reply = "RESPOSTA DA IA"; }
});

test("bateria de 28/12, caso 'objetivo': frase que anuncia pratos nunca fica sem os pratos", async () => {
  const { PROMISES_DISHES, dishesFor } = await import("../src/server/wa-agent");
  for (const t of ["Para emagrecer, sugiro estes pratos low carb, bem leves e saborosos:", "Te mostro umas opções aqui embaixo.", "Confira as opções abaixo!"]) assert.ok(PROMISES_DISHES.test(t), t);
  for (const t of ["Anotei 2 do C7.", "Entregamos sim! Me passa seu CEP.", "Qual prato você quer?"]) assert.ok(!PROMISES_DISHES.test(t), t);
  const menu = [
    { name: "Pacote Leve Clássicos", price: 300, tags: [], image: "https://x/p.jpg" }, { name: "Frango com legumes", price: 34, tags: ["low_carb"], image: "https://x/1.jpg" },
    { name: "Lasanha", price: 38, tags: ["vegetariano"], image: "https://x/2.jpg" }, { name: "Peixe grelhado", price: 40, tags: ["low_carb"] },
  ] as never;
  const low = dishesFor("quero emagrecer, o que você me indica?", menu);
  assert.equal(low.length, 2, "só os low carb, sem pacote");
  assert.equal(dishesFor("tem vegetariano?", menu).length, 1);
  assert.equal(dishesFor("me mostra umas opções", menu).length, 3, "sem marcação: pratos avulsos, com foto primeiro");
});

test("Adriano 29/12: ao confirmar, não sai 'Pedido confirmado' antes do botão; vai a mensagem do botão pedindo para enviar", async () => {
  const r = await run("carrinho em montagem", "oi", "logo", { payload: "confirm:yes", title: "Confirmar pedido" });
  assert.equal(r.outcome, "order");
  assert.doesNotMatch(r.texts.join("\n"), /pedido confirmado/i, "nenhuma mensagem dá o pedido como confirmado");
  assert.equal(r.ctas.at(-1), "Enviar pedido");
  assert.match(r.ctaBodies.at(-1)!, /^Falta só um passo para concluir o pedido: toque no botão abaixo e envie pra gente\./);
  assert.match(r.ctaBodies.at(-1)!, /confirma o dia da entrega com você/, "continua dizendo que o dia é confirmado depois");
  assert.doesNotMatch(r.ctaBodies.at(-1)!, /equipe/i, "sem citar a equipe (Vinicius, 28/12)");
  // O que a IA escrever dando o pedido como fechado sai; o resto da resposta fica.
  assert.equal(withoutConfirmedClaim("Pedido confirmado! 😊"), "");
  assert.equal(withoutConfirmedClaim("Pedido confirmado, Ana! 😊 A entrega é em até 2 dias úteis."), "A entrega é em até 2 dias úteis.");
  assert.equal(withoutConfirmedClaim("Fechou! Seu pedido está anotado.\n\nSábado as entregas vão das 11h às 17h."), "Sábado as entregas vão das 11h às 17h.");
  assert.equal(withoutConfirmedClaim("Anotei 2x Quibe de forno (C7)."), "Anotei 2x Quibe de forno (C7).");
  assert.match(FIXED.orderLink, /^Falta só um passo: toque no botão abaixo/, "o texto dos outros clientes não muda");
});
