import assert from "node:assert/strict";
import { test } from "node:test";
import { answer } from "../src/widget/engine";

test("widget: delivery, fee, payment, storage and reheating come from the published FAQ", () => {
  assert.match(answer("Vocês entregam em Niterói?").text, /Niterói/);
  assert.match(answer("qual o valor do frete?").text, /R\$ 150/);
  assert.match(answer("aceita vale refeição?").text, /Alelo/);
  assert.match(answer("quanto tempo dura no freezer?").text, /60 dias/);
  assert.match(answer("posso esquentar no microondas?").text, /6 minutos/);
});

test("widget: menu filters by tag, category and price", () => {
  const v = answer("tem opções veganas?");
  assert.equal(v.kind, "products");
  assert.ok(v.products!.length > 0 && v.products!.every((p) => p.tags.includes("vegano")));
  const s = answer("quais sopas sem glúten vocês têm?");
  assert.ok(s.products!.every((p) => p.category === "cremes_sopas" && p.tags.includes("sem_gluten")));
  const c = answer("pratos até R$ 30");
  assert.ok(c.products!.every((p) => p.price <= 30));
  const pk = answer("quais os pacotes?");
  assert.ok(pk.products!.length > 0 && pk.products!.every((p) => p.category === "pacotes"), "packages come with “+ Adicionar”");
  assert.match(pk.text, /Adicionar/);
  assert.ok(answer("Pacotes com desconto").products!.every((p) => p.category === "pacotes"));
});

test("widget: a named dish returns its price", () => {
  const a = answer("quanto custa o strogonoff de cogumelos?");
  assert.equal(a.kind, "product");
  assert.match(a.text, /R\$\s?36,00/);
});

test("widget: no health or diet advice; allergies always go to label + team", () => {
  const h = answer("qual prato é melhor pra emagrecer?");
  assert.equal(h.kind, "health");
  assert.ok(h.handoff);
  assert.doesNotMatch(h.text, /emagrece|perder peso com/i);
  const a = answer("sou celíaco, posso comer os pratos sem glúten?");
  assert.equal(a.kind, "allergy");
  assert.ok(a.handoff);
  assert.match(a.text, /embalagem/);
  assert.equal(answer("tem amendoim no nhoque?").kind, "allergy");
});

test("widget: unknown questions admit it and hand off to WhatsApp", () => {
  const u = answer("vocês fazem festa de aniversário?");
  assert.equal(u.kind, "unknown");
  assert.ok(u.handoff);
});

import { addItem, hints, orderMessage, parseOrder, setQty, subtotal } from "../src/widget/cart";
import { PRODUCTS } from "../src/widget/kb-leveamesa";

test("cart: parses natural orders with quantities", () => {
  const lines = parseOrder("quero 2 strogonoff de cogumelos e 3 sopas detox");
  assert.deepEqual(lines.map((l) => [l.product.name, l.qty]), [["Strogonoff de cogumelos Paris com quinoa e cenoura", 2], ["Sopa Detox de legumes", 3]]);
  assert.deepEqual(parseOrder("quero dois caldo verde").map((l) => l.qty), [2]);
  assert.deepEqual(parseOrder("vocês entregam em Niterói?"), []);
});

test("cart: totals, free-shipping and package hints, WhatsApp message", () => {
  const sopa = PRODUCTS.find((p) => p.name.startsWith("Sopa Detox"))!;
  let c = addItem([], sopa, 3);
  assert.equal(subtotal(c), 60);
  assert.match(hints(c)[0], /Faltam R\$\s?90,00/);
  c = setQty(c, sopa, 8);
  assert.match(hints(c).join(" "), /frete grátis|10%/);
  c = setQty(c, sopa, 0);
  assert.equal(c.length, 0);
  const msg = orderMessage(addItem([], sopa, 2), "22261160");
  assert.match(msg, /2x Sopa Detox de legumes/);
  assert.match(msg, /CEP: 22261-160/);
  assert.match(msg, /Subtotal: R\$\s?40,00/);
});

import { buildPlan, planCount, PLAN_DISCLAIMER } from "../src/widget/planner";

test("planner: uses only real menu items, respects restrictions and meal count", () => {
  for (const goal of ["leve", "proteina", "variedade"] as const)
    for (const meals of [5, 10, 14]) {
      const plan = buildPlan(goal, meals, []);
      assert.equal(planCount(plan), meals);
      assert.ok(plan.every((l) => PRODUCTS.includes(l.product) && l.product.category !== "pacotes" && l.qty <= 3));
    }
  const vg = buildPlan("proteina", 10, ["vegano", "sem_gluten"]);
  assert.ok(vg.length > 0 && vg.every((l) => l.product.tags.includes("vegano") && l.product.tags.includes("sem_gluten")));
  assert.ok(buildPlan("proteina", 10, []).every((l) => /carne|frango|quibe/i.test(l.product.name)));
  assert.equal(JSON.stringify(buildPlan("leve", 10, [])), JSON.stringify(buildPlan("leve", 10, [])));
});

test("planner: no calorie or diet claims", () => {
  const text = buildPlan("leve", 10, []).map((l) => l.why).join(" ") + PLAN_DISCLAIMER;
  assert.doesNotMatch(text, /kcal|calori|emagrec|perder peso|queima/i);
  assert.match(PLAN_DISCLAIMER, /Não é orientação nutricional/);
});
