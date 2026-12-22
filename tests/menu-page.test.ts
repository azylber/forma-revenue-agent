import assert from "node:assert/strict";
import { test } from "node:test";
import { buildOrderText, freeDeliveryLeft, matches, menuGroups, type PageProduct } from "../src/menu-page/logic";

const P = (o: Partial<PageProduct>): PageProduct => ({ key: "k", name: "Prato", price: 30, category: "frango", tags: [], ...o });

test("página de cardápio: filtros por categoria, preferências e busca por nome ou código", () => {
  const a = P({ name: "Frango ao mel e mostarda", code: "F77", tags: ["sem_gluten"] });
  const b = P({ name: "Strogonoff de cogumelos", category: "vegetarianos", tags: ["vegano", "vegetariano"], code: "V24" });
  const f = (o: Partial<{ cat: string; tags: Set<string>; q: string }>) => ({ cat: "todos", tags: new Set<string>(), q: "", ...o });
  assert.ok(matches(a, f({})) && matches(b, f({})));
  assert.ok(!matches(a, f({ cat: "vegetarianos" })));
  assert.ok(matches(b, f({ tags: new Set(["vegano"]) })) && !matches(a, f({ tags: new Set(["vegano"]) })));
  assert.ok(matches(a, f({ q: "mostárda" })), "sem acento");
  assert.ok(matches(a, f({ q: "f77" })) && !matches(a, f({ q: "F7" })), "código exato");
});

test("página de cardápio: mensagem do pedido com código e nome, sem preços; entrega grátis", () => {
  const text = buildOrderText([{ p: P({ name: "Frango ao mel", code: "F77" }), qty: 2 }, { p: P({ name: "Sopa sem código" }), qty: 1 }]);
  assert.equal(text, "Olá! Quero fazer este pedido pelo cardápio (pratos congelados):\n2x F77 Frango ao mel\n1x Sopa sem código");
  assert.doesNotMatch(text, /R\$/);
  assert.equal(freeDeliveryLeft(96, 150), 54);
  assert.equal(freeDeliveryLeft(160, 150), 0);
  assert.deepEqual(menuGroups([P({ category: "pacotes" }), P({ category: "frango" }), P({ category: "novo" })], ["frango", "pacotes"]).map(([c]) => c), ["frango", "pacotes", "novo"]);
});

test("menu page: initial filter from the link only accepts values that exist", async () => {
  const { initialFilter } = await import("../src/menu-page/logic");
  assert.deepEqual(initialFilter("?tag=low_carb", ["frango"], ["low_carb"]), { tag: "low_carb" });
  assert.deepEqual(initialFilter("?cat=frango&tag=x", ["frango"], ["low_carb"]), { cat: "frango" });
  assert.deepEqual(initialFilter("", ["frango"], []), {});
});

import { priceOrder as priceForPage, menuCodes as codesForPage } from "../src/domain/wa-order";
import { LEVE_DISCOUNT as PAGE_RULE } from "../src/domain/leveamesa";
import { LEVE_DISCOUNT as AGENT_RULE, discountOf } from "../src/server/wa-agent";

test("revisão 22/12: a página de cardápio e o atendente usam a mesma regra de desconto e chegam ao mesmo total", () => {
  assert.equal(PAGE_RULE, AGENT_RULE, "é o mesmo objeto, não uma cópia");
  assert.equal(discountOf({ catalogClient: "leveamesa", flow: null } as never), PAGE_RULE);
  const menu = [{ name: "Sopa Detox de legumes", price: 20, category: "cremes_sopas", tags: [], code: "S4" }, { name: "Pacote Leve Clássicos (10 pratos)", price: 291.6, was: 324, category: "pacotes", tags: [], code: "PC2" }, { name: "Pacote Leve Fit (10 pratos)", price: 307.8, was: 342, category: "pacotes", tags: [], code: "PC4" }];
  const codes = codesForPage(menu);
  const total = (pick: [string, number][]) => priceForPage(menu, pick.map(([id, qty]) => ({ id: codes[menu.findIndex((m) => m.code === id)], qty })), 200, PAGE_RULE);
  assert.equal(total([["S4", 10]]).subtotal, 180); assert.equal(total([["S4", 10]]).freeDelivery, false, "10 sopas: R$ 200 − 10% não chega à entrega grátis");
  assert.equal(total([["PC2", 1], ["PC4", 1]]).subtotal, 566.1, "o pedido da Monique");
  assert.equal(total([["PC2", 1], ["S4", 5]]).subtotal, 360.4);
  assert.equal(total([["PC2", 1]]).subtotal, 291.6);
});
