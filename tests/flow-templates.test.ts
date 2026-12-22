import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMenu, TEMPLATES, templateById, validateParams } from "../src/domain/flow-templates";
import { flowPrompt, freeFromOf, handleCustomerMessages, systemPrompt, type Brain, type WaRepo } from "../src/server/wa-agent";
import { orderSummary, priceOrder } from "../src/domain/wa-order";

const T = templateById("atendente-whatsapp")!;

test("catálogo: ids únicos, modelos prontos têm passos e dados; em construção não pedem dados", () => {
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, TEMPLATES.length);
  for (const t of TEMPLATES) {
    assert.match(t.id, /^[a-z0-9-]{1,60}$/);
    assert.ok(t.steps.length >= 3);
    if (t.availability === "live") assert.ok(t.params.length > 0); else assert.equal(t.params.length, 0);
  }
});

test("validação: obrigatórios, limites, chaves desconhecidas descartadas, cardápio conferido", () => {
  const bad = validateParams(T, { businessName: "", about: "x", payments: [], delivery: "y", menu: "Sopa | abc" });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.businessName && bad.errors.payments && bad.errors.menu);
  const good = validateParams(T, { businessName: " Padaria ", about: "Pães.", payments: ["pix", "hack"], delivery: "Bairro.", freeDeliveryFrom: "120,5", menu: "Pão | 18,00 | Vegano\nBolo | 1.234,50", faqs: [{ q: "Tem café?", a: "Sim." }, { q: "", a: "x" }], intruso: "x" });
  assert.equal(good.ok, true);
  assert.equal(good.clean.businessName, "Padaria");
  assert.deepEqual(good.clean.payments, ["pix"]);
  assert.equal(good.clean.freeDeliveryFrom, 120.5);
  assert.equal((good.clean.faqs as unknown[]).length, 1);
  assert.equal("intruso" in good.clean, false);
  assert.deepEqual(parseMenu("Pão | 18,00 | Vegano\nBolo | 1.234,50").items.map((i) => [i.name, i.price, i.tags]), [["Pão", 18, ["vegano"]], ["Bolo", 1234.5, []]]);
});

test("instruções do modelo usam só os dados desta empresa", () => {
  const p = validateParams(T, { businessName: "Padaria Sol", about: "Pães artesanais.", payments: ["pix", "link"], delivery: "Só no Centro.", freeDeliveryFrom: 100, menu: "Pão | 18,00", faqs: [{ q: "Abre domingo?", a: "Não." }], teamNote: "Sem entrega no feriado." }).clean;
  const menu = parseMenu(p.menu as string).items;
  const s = flowPrompt(menu, p, "Recado do painel");
  assert.match(s, /atendente virtual de Padaria Sol/);
  assert.match(s, /Só no Centro/);
  assert.match(s, /Abre domingo\?/);
  assert.match(s, /Link de pagamento/);
  assert.match(s, /grátis a partir de R\$ 100,00/);
  assert.match(s, /Sem entrega no feriado\.\nRecado do painel/);
  assert.match(s, /P1 \| Pão \| R\$\s?18,00/);
  assert.doesNotMatch(s, /Leve à Mesa|Niterói|leveamesa/i, "nada de outra empresa");
  assert.equal(systemPrompt(menu, { catalogClient: "leveamesa", teamNote: null, flow: { status: "active", params: p } }), flowPrompt(menu, p, null), "com modelo, o modelo manda (mesmo com catálogo de outra origem)");
});

test("entrega grátis segue o modelo; sem regra, a equipe confirma", () => {
  assert.equal(freeFromOf({ flow: null }), 200, "sem modelo: regra atual da Leve à Mesa");
  assert.equal(freeFromOf({ flow: { status: "active", params: { freeDeliveryFrom: 80 } } }), 80);
  assert.equal(freeFromOf({ flow: { status: "active", params: {} } }), null);
  const menu = [{ name: "Pão", price: 50, category: "", tags: [] }];
  const none = priceOrder(menu, [{ id: "P1", qty: 4 }], null);
  assert.equal(none.freeDelivery, false);
  assert.match(orderSummary({ ...none, freeFrom: null }), /Entrega: a nossa equipe confirma a taxa/);
  const eighty = priceOrder(menu, [{ id: "P1", qty: 2 }], 80);
  assert.equal(eighty.freeDelivery, true);
  assert.match(orderSummary({ ...eighty, freeFrom: 80 }), /grátis \(pedido a partir de R\$\s?80,00\)/);
});

test("modelo pausado ou removido: o atendente não responde nessa empresa", async () => {
  for (const status of ["paused", "archived"] as const) {
    let called = false;
    const repo = {
      workspaceForPhoneNumber: async () => "ws", copilotOwnerPhone: async () => null,
      settings: async () => ({ workspaceId: "ws", mode: "live", testNumbers: [], catalogClient: null, teamNote: null, flow: { status, params: {} } }),
    } as unknown as WaRepo;
    const brain: Brain = async () => { called = true; throw new Error("não deveria chamar"); };
    const out = await handleCustomerMessages([{ type: "message", phoneNumberId: "PN", from: "5521999990000", wamid: "w", at: new Date().toISOString(), text: "oi", kind: "text" }], repo, brain);
    assert.deepEqual(out, ["ignored"]);
    assert.equal(called, false);
  }
});
