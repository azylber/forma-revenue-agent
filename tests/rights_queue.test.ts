import { test } from "node:test";
import assert from "node:assert/strict";
import { byRank, groupKey, groupRows, pageKey, recommend, sameSite, tabOf, TAB_STATUSES } from "../src/agents/rights-queue";

const f = (id: string, over: Partial<{ url: string | null; image_url: string | null; domain: string | null }> = {}) =>
  ({ id, url: null, image_url: null, storage_path: null, domain: null, ...over });

test("the same image file on several pages is one group, in the place of its first row", () => {
  const rows = [f("a", { image_url: "https://cdn.x/1.jpg", domain: "loja.test" }), f("b", { image_url: "https://cdn.x/2.jpg" }), f("c", { image_url: "https://cdn.x/1.jpg", domain: "outra.test" })];
  const g = groupRows(rows, (r) => r);
  assert.deepEqual(g.map((x) => x.items.map((i) => i.id)), [["a", "c"], ["b"]]);
  assert.equal(groupRows(rows, (r) => r, false).length, 3, "grouping can be turned off");
});

test("without an image, the same page is one group; tracking parameters do not make a new page", () => {
  assert.equal(pageKey("https://www.loja.test/p/1/?utm_source=x&fbclid=abc#topo"), pageKey("http://loja.test/p/1"));
  assert.notEqual(pageKey("https://loja.test/p/1?cor=azul"), pageKey("https://loja.test/p/1?cor=preto"));
  assert.equal(groupKey(f("a", { url: "https://loja.test/p/1?utm_medium=x" })), groupKey(f("b", { url: "https://www.loja.test/p/1/" })));
});

test("findings with nothing in common are never grouped", () => {
  assert.notEqual(groupKey(f("a")), groupKey(f("b")));
  assert.notEqual(groupKey(f("a", { image_url: "https://cdn.x/1.jpg" })), groupKey(f("b", { image_url: "https://cdn.x/1.jpg?v=2" })));
});

test("a decision covers the whole group by default only on a single site", () => {
  assert.equal(sameSite(["loja.test", "www.loja.test"]), true);
  assert.equal(sameSite(["loja.test", "outra.test"]), false);
  assert.equal(sameSite([null, null]), false);
});

const rec = (over: Partial<Parameters<typeof recommend>[0]>) => recommend({ cls: "exact", complete: true, missing: [], reasons: [], score: 50, ...over });
test("recommendation follows the signals, first rule that applies", () => {
  assert.equal(rec({ reasons: ["official_domain"] }).action, "authorized");
  assert.deepEqual(rec({ complete: false, missing: ["original"] }), { action: "check", why: ["missing_original"] });
  assert.equal(rec({}).action, "confirm");
  assert.equal(rec({ reasons: ["same_image", "repeat_offender"] }).action, "investigate");
  assert.equal(rec({ score: 65 }).action, "investigate");
  assert.equal(rec({ cls: "partial" }).action, "check");
  assert.equal(rec({ cls: "brand" }).action, "check");
  assert.equal(rec({ cls: "similar" }).action, "dismiss");
  assert.equal(rec({ cls: "similar", reasons: ["brand_in_domain"] }).action, "check");
  assert.equal(rec({ cls: "insufficient" }).action, "dismiss");
});

test("an exact match is never recommended for confirmation without both images", () => {
  assert.equal(rec({ cls: "exact", complete: false, missing: ["found"], reasons: ["same_image", "repeat_offender"], score: 90 }).action, "check");
});

test("queue order: level, then signal strength, then repetitions, then newest", () => {
  const rows = [
    { id: "low", level: "low" as const, score: 90, size: 9, created: "2026-03-01" },
    { id: "high-weak", level: "high" as const, score: 40, size: 1, created: "2026-03-01" },
    { id: "high-strong", level: "high" as const, score: 70, size: 1, created: "2026-01-01" },
    { id: "high-weak-many", level: "high" as const, score: 40, size: 4, created: "2026-01-01" },
  ];
  assert.deepEqual([...rows].sort(byRank).map((r) => r.id), ["high-strong", "high-weak-many", "high-weak", "low"]);
});

test("every status belongs to exactly one tab", () => {
  for (const s of ["new", "later", "confirmed", "investigating", "authorized", "dismissed"]) assert.equal(Object.values(TAB_STATUSES).filter((l) => l?.includes(s)).length, 1, s);
  assert.equal(tabOf("investigating"), "confirmed"); assert.equal(tabOf("authorized"), "closed"); assert.equal(tabOf("estranho"), "all");
});

test("semelhança em %: bits iguais da impressão digital; o corte esconde só o que tem medida abaixo dele", async () => {
  const { passesCut, simBand, similarityPct } = await import("../src/agents/rights-queue");
  assert.equal(similarityPct(0), 100); assert.equal(similarityPct(31), 88); assert.equal(similarityPct(63), 75); assert.equal(similarityPct(128), 50); assert.equal(similarityPct(null), null);
  assert.deepEqual([98, 80, 65].map(simBand), ["same", "edited", "alike"]);
  assert.equal(passesCut({ sim: 70, match_type: "similar" }, 80), false);
  assert.equal(passesCut({ sim: 80, match_type: "similar" }, 80), true);
  assert.equal(passesCut({ sim: null, match_type: "page" }, 100), true, "achado que não é de imagem: sempre aparece");
  assert.equal(passesCut({ sim: null, match_type: null }, 100), true);
  assert.equal(passesCut({ sim: null, match_type: "similar" }, 60), true, "só parecida e sem medida: aparece no nível mínimo");
  assert.equal(passesCut({ sim: null, match_type: "similar" }, 61), false, "só parecida e sem medida: some assim que o corte sobe");
  assert.equal(passesCut({ sim: null, match_type: "full" }, 100), true);
  assert.equal(passesCut({ sim: 62, match_type: "partial" }, 98), false, "parcial do buscador segue a medida");
  assert.equal(passesCut({ sim: null, match_type: "partial" }, 95), false, "parcial sem medida some quando o corte sobe");
  assert.equal(passesCut({ sim: null, match_type: "partial" }, 60), true);
  assert.equal(passesCut({ sim: 62, match_type: "full" }, 98), true);
});

test("site sem produtos legíveis: o motivo vem do que o leitor observou", async () => {
  const { emptyReason } = await import("../src/agents/rights-queue");
  assert.equal(emptyReason(["home_status:403", "sitemap_not_found"]), "blocked");
  assert.equal(emptyReason(["home_unreachable"]), "unreachable");
  assert.equal(emptyReason(["robots_blocked:12"]), "robots");
  assert.equal(emptyReason(["sitemap_not_found"]), "no_sitemap");
  assert.equal(emptyReason([]), "unknown");
});
