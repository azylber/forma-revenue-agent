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
