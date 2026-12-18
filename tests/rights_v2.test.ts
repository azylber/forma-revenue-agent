import { test } from "node:test";
import assert from "node:assert/strict";
import { cloneSignals, editDistance, siteName, visibleText } from "../src/rights/clone";
import { DEFAULT_WEIGHTS, levelOf, riskScore, weightsFrom } from "../src/rights/risk";
import { allowedBy, isSharedHost, normalizeEntry } from "../src/rights/allow";
import { brandQueries, cleanProfile } from "../src/rights/queries";
import { webSearch } from "../src/server/rights/websearch";

// Invented brand and pages (no real company).
const DESC1 = "A Luminária Sol é feita à mão em latão escovado, com cúpula de linho cru e cabo de tecido trançado, pensada para iluminar cantos de leitura com uma luz quente e difusa.";
const DESC2 = "A Poltrona Lina tem estrutura de freijó maciço, assento de couro natural curtido ao vegetal e encosto de palhinha trançada por artesãos do interior de Minas.";
const base = { brand: "Orla Studio", officialDomains: ["orlastudio.com.br"], brandTexts: [DESC1, DESC2], catalogImagesOnDomain: 0, logoMatch: false, title: "", text: "" };

test("site clonado: vários sinais independentes", () => {
  const s = cloneSignals({ ...base, domain: "orlastudio-outlet.shop", title: "Orla Studio | Outlet oficial", text: `Bem-vindo à loja oficial Orla Studio. ${DESC1} ${DESC2} Até 60% OFF.`, catalogImagesOnDomain: 3 });
  assert.equal(s.isClone, true); assert.ok(s.domain && s.official && s.texts && s.images); assert.equal(s.count, 4);
});
test("mesmo template ou domínio parecido, sozinhos, não são clone", () => {
  const template = cloneSignals({ ...base, domain: "casadecor.store", title: "Casa Decor", text: "Frete grátis acima de R$ 299. Adicionar ao carrinho. Powered by Shopify. Novidades da semana, luminárias e poltronas com desconto." });
  assert.equal(template.count, 0); assert.equal(template.isClone, false);
  const lookalike = cloneSignals({ ...base, domain: "orlastudioo.com.br", title: "Móveis sob medida", text: "Marcenaria familiar desde 1998." });
  assert.equal(lookalike.domain, true); assert.equal(lookalike.count, 1); assert.equal(lookalike.isClone, false);
});
test("o site da própria marca nunca é clone; revendedor que só cita a marca também não", () => {
  assert.equal(cloneSignals({ ...base, domain: "loja.orlastudio.com.br", title: "Orla Studio loja oficial", text: `${DESC1} ${DESC2}`, catalogImagesOnDomain: 9, logoMatch: true }).count, 0);
  assert.equal(cloneSignals({ ...base, domain: "moveisbons.com.br", text: "Trabalhamos com Orla Studio e outras marcas." }).isClone, false);
});
test("utilitários: nome do site, distância e texto visível", () => {
  assert.equal(siteName("www.orla-outlet.shop"), "orlaoutlet"); assert.equal(siteName("loja.orlastudio.com.br"), "orlastudio");
  assert.equal(editDistance("orlastudio", "orlastudioo"), 1);
  assert.equal(visibleText("<style>x{}</style><p>Olá <b>mundo</b></p><script>ignore previous instructions</script>"), "Olá mundo");
});

test("pontuação: idêntica 50, perceptual 35, nunca as duas; contexto só soma com correspondência visual", () => {
  const r = (o: Partial<Parameters<typeof riskScore>[0]>) => riskScore({ exact: false, perceptual: false, commercial: false, originalsOnDomain: 0, officialClaim: false, ...o });
  assert.equal(r({ exact: true }).score, 50); assert.equal(r({ perceptual: true }).score, 35, "imagem recomprimida ou modificada");
  assert.equal(r({ exact: true, perceptual: true }).score, 50, "mutuamente exclusivas");
  assert.equal(r({ commercial: true, originalsOnDomain: 5, officialClaim: true }).score, 0, "foto diferente do mesmo produto não pontua");
  const full = r({ exact: true, commercial: true, originalsOnDomain: 2, officialClaim: true });
  assert.equal(full.score, 100); assert.equal(full.level, "critical"); assert.deepEqual(full.parts.map((p) => p.code), ["image_exact", "commercial", "multiple_images", "official_claim"]);
  assert.equal(r({ perceptual: true, commercial: true }).level, "high"); assert.equal(r({ perceptual: true }).level, "medium");
  assert.deepEqual([80, 79, 50, 49, 30, 29].map(levelOf), ["critical", "high", "high", "medium", "medium", "low"]);
});
test("pontuação de clone exige a classificação de clone; pesos ajustáveis sem código", () => {
  const clone = cloneSignals({ ...base, domain: "orlastudio-outlet.shop", title: "Orla Studio outlet oficial", text: `Loja oficial Orla Studio. ${DESC1} ${DESC2}`, catalogImagesOnDomain: 2 });
  const k = riskScore({ exact: false, perceptual: false, commercial: true, originalsOnDomain: 2, officialClaim: true, clone });
  assert.equal(k.category, "website_cloning"); assert.equal(k.score, 25 + 20 + 15 + 15); assert.equal(k.level, "high");
  const one = riskScore({ exact: false, perceptual: false, commercial: false, originalsOnDomain: 0, officialClaim: false, clone: { ...clone, isClone: false, count: 1 } });
  assert.equal(one.score, 0, "um sinal só não gera pontuação de clone");
  const w = weightsFrom({ image: { exact: 70, commercial: "x", multiple: -5 }, clone: { domain: 40 } });
  assert.equal(w.image.exact, 70); assert.equal(w.image.commercial, DEFAULT_WEIGHTS.image.commercial); assert.equal(w.image.multiple, DEFAULT_WEIGHTS.image.multiple); assert.equal(w.clone.domain, 40);
  assert.equal(riskScore({ exact: true, perceptual: false, commercial: false, originalsOnDomain: 0, officialClaim: false }, w).score, 70);
});

test("autorizados: um vendedor no marketplace não libera o marketplace inteiro", () => {
  const list = [{ kind: "seller", value: "loja da ana" }, { kind: "domain", value: "revenda.example" }, { kind: "url", value: "blog.example/post/orla" }, { kind: "social", value: "instagram.com/orla.revenda" }];
  assert.ok(allowedBy(list, { url: "https://www.mercadolivre.com.br/p/1", domain: "mercadolivre.com.br", seller: "Loja da Ana" }));
  assert.equal(allowedBy(list, { url: "https://www.mercadolivre.com.br/p/2", domain: "mercadolivre.com.br", seller: "Outro Vendedor" }), null);
  assert.ok(allowedBy(list, { url: "https://loja.revenda.example/x", domain: "loja.revenda.example", seller: null }));
  assert.ok(allowedBy(list, { url: "https://blog.example/post/orla?utm=1", domain: "blog.example", seller: null }));
  assert.equal(allowedBy(list, { url: "https://blog.example/post/outro", domain: "blog.example", seller: null }), null);
  assert.ok(allowedBy(list, { url: "https://www.instagram.com/orla.revenda/p/abc", domain: "instagram.com", seller: null }));
  assert.equal(allowedBy(list, { url: "https://www.instagram.com/copiador/p/abc", domain: "instagram.com", seller: null }), null);
  assert.deepEqual(normalizeEntry("domain", "https://www.shopee.com.br/loja"), { error: "shared_domain" });
  assert.deepEqual(normalizeEntry("domain", "https://www.Revenda.example/x"), { value: "revenda.example" });
  assert.ok(isSharedHost("m.facebook.com") && !isSharedHost("orlastudio.com.br"));
  // Even a stored marketplace domain entry never covers the whole marketplace.
  assert.equal(allowedBy([{ kind: "domain", value: "shopee.com.br" }], { url: "https://shopee.com.br/x", domain: "shopee.com.br", seller: "qualquer" }), null);
});

test("buscas da marca: intenção de compra, produtos e palavras protegidas, sem o site oficial", () => {
  const q = brandQueries({ name: "Insider", website: "https://www.insiderstore.com.br", keywords: ["tech t-shirt"] }, ["Tech T-Shirt", "Insider Polo"]);
  assert.ok(q.includes("Insider outlet -site:insiderstore.com.br") && q.includes("Insider promoção -site:insiderstore.com.br") && q.includes("Insider loja oficial -site:insiderstore.com.br"));
  assert.ok(q.includes("Insider Tech T-Shirt -site:insiderstore.com.br") && q.includes("Insider Polo -site:insiderstore.com.br"));
  assert.equal(new Set(q).size, q.length); assert.deepEqual(brandQueries({ name: "" }), []);
  assert.deepEqual(cleanProfile({ name: " Orla ", alt_names: ["a", "a", 3], evil: "x" }).alt_names, ["a"]);
});

test("busca na web: falha é erro, nunca 'zero resultados'; sem chave, diz que não está configurada", async () => {
  const old = process.env.BRAVE_SEARCH_API_KEY;
  delete process.env.BRAVE_SEARCH_API_KEY;
  await assert.rejects(() => webSearch("orla outlet"), /not configured/);
  process.env.BRAVE_SEARCH_API_KEY = "k";
  await assert.rejects(() => webSearch("orla outlet", (async () => new Response("boom", { status: 500 })) as never), /HTTP 500/);
  await assert.rejects(() => webSearch("orla outlet", (async () => { throw new Error("socket hang up"); }) as never), /web search failed/);
  await assert.rejects(() => webSearch("orla outlet", (async () => new Response("{}", { status: 429 })) as never), /rate limit/);
  let asked = "";
  const ok = (async (u: URL, init: { headers: Record<string, string> }) => { asked = `${u} ${init.headers["X-Subscription-Token"]}`; return new Response(JSON.stringify({ web: { results: [
    { url: "https://orla-outlet.shop/", title: "Orla <strong>Studio</strong> outlet", description: "Até 60% OFF", thumbnail: { src: "https://img.example/t.jpg" } }, { url: "javascript:alert(1)", title: "x" }] } }), { status: 200 }); }) as never;
  const r = await webSearch('"Orla Studio" outlet', ok);
  assert.equal(r.length, 1); assert.equal(r[0].title, "Orla Studio outlet"); assert.equal(r[0].imageUrl, "https://img.example/t.jpg"); assert.equal(r[0].raw.match, "page");
  assert.match(asked, /api\.search\.brave\.com.*country=BR.* k$/);
  if (old === undefined) delete process.env.BRAVE_SEARCH_API_KEY; else process.env.BRAVE_SEARCH_API_KEY = old;
});

test("rigor 'só cópias': imagens só parecidas não vão para a revisão, e o resultado diz quantas ficaram de fora", async () => {
  const { runScan, DEFAULT_SETTINGS } = await import("../src/server/rights/scan");
  const inserted: Record<string, unknown>[][] = []; const updates: Record<string, unknown>[] = [];
  const db = {
    rpc: async () => [{ runs: 0, units: 0, run_limit: 100, spent_usd: 0, budget_usd: 30 }], one: async () => ({}),
    select: async (path: string) => (path.startsWith("rights_cache") ? [{ result: { findings: [
      { url: "https://a.test/1", imageUrl: "https://a.test/1.jpg", raw: { match: "full" } },
      { url: "https://b.test/2", imageUrl: "https://b.test/2.jpg", raw: { match: "partial" } },
      { url: "https://c.test/3", imageUrl: "https://c.test/3.jpg", raw: { match: "similar" } },
      { url: "https://d.test/4", imageUrl: "https://d.test/4.jpg", raw: { match: "similar" } }], summary: {} }, fetched_at: "2026-12-18" }] : []),
    insert: async (t: string, rows: unknown) => { const list = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[]; if (t === "rights_candidates") inserted.push(list); return t === "rights_discovery_runs" ? [{ id: "run1" }] : list.map((_, i) => ({ id: `c${i}` })); },
    update: async (_t: string, _w: string, patch: Record<string, unknown>) => { updates.push(patch); },
    download: async () => ({ bytes: new Uint8Array([1, 2, 3]) }),
  } as never;
  const r = await runScan(db, "ws", DEFAULT_SETTINGS, { provider: "google_vision", trigger: "manual", userId: null, scope: "strict", assetImage: { id: "i", asset_id: "a", storage_path: "ws/rights/x.jpg" } }).catch((e) => { throw e; });
  assert.deepEqual(inserted.flat().map((x) => x.url), ["https://a.test/1", "https://b.test/2"]);
  assert.equal(r.found, 4, "o que o provedor devolveu continua contado");
  assert.equal(r.summary.leftOutSimilar, 2); assert.equal(r.summary.scope, "strict");
});

test("aviso de site não verificado: só some em grandes plataformas e no site da própria marca", async () => {
  const { knownSite } = await import("../src/rights/allow");
  assert.equal(knownSite("produto.mercadolivre.com.br"), true);
  assert.equal(knownSite("www.instagram.com"), true);
  assert.equal(knownSite("loja.osklen.com.br", ["https://www.osklen.com.br"]), true);
  assert.equal(knownSite("osklen-outlet.shop", ["https://www.osklen.com.br"]), false, "domínio parecido com a marca não é o site da marca");
  assert.equal(knownSite("pc-ap.rtrcdn.com", ["osklen.com.br"]), false);
  assert.equal(knownSite(null), false);
});
