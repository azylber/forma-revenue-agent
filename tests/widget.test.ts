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
  assert.match(answer("quais os pacotes?").text, /10%/);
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
