// Fontes de marketplace e de anúncio pago do Ivo pelo treg (Adriano, 28/12/2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHANNELS, channelById, readPrice } from "../src/server/rights/channels";

const withEnv = async (vars: Record<string, string | undefined>, fn: () => Promise<void>) => {
  const old: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  try { await fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};
const res = (body: unknown, status = 200, headers: Record<string, string> = {}) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(headers), json: async () => body }) as unknown as Response;
type Seen = { url: string; init: RequestInit };
const spy = (body: unknown, headers: Record<string, string> = {}) => { const seen: Seen[] = []; const f = (async (url: string, init: RequestInit) => { seen.push({ url: String(url), init }); return res(body, 200, headers); }) as unknown as typeof fetch; return { seen, f }; };

test("canais: preço lido em real e em dólar; formato desconhecido não vira número inventado", () => {
  assert.deepEqual(readPrice("R$ 1.299,90"), { price: 1299.9, currency: "BRL" });
  assert.deepEqual(readPrice("R$ 89,90"), { price: 89.9, currency: "BRL" });
  assert.deepEqual(readPrice("R$ 1.299"), { price: 1299, currency: "BRL" });
  assert.deepEqual(readPrice("$1,299.90"), { price: 1299.9, currency: "USD" });
  assert.deepEqual(readPrice(19.99), { price: 19.99 });
  assert.deepEqual(readPrice({ value: 59.9, currency: "BRL" }), { price: 59.9, currency: "BRL" });
  assert.deepEqual(readPrice("consulte"), {}); assert.deepEqual(readPrice(undefined), {}); assert.deepEqual(readPrice(0), {});
});

test("canais: Google Shopping chama o treg em português do Brasil e guarda vendedor, preço e foto", async () => {
  await withEnv({ TREG_TOKEN: "segredo" }, async () => {
    const { seen, f } = spy({ shopping: [{ title: "Tênis Osklen <b>Riva</b>", source: "Loja Barata", link: "https://lojabarata.exemplo/p/1", price: "R$ 89,90", imageUrl: "https://img.exemplo/1.jpg" }, { title: "sem endereço" }] }, { "x-treg-cost-micro": "2000" });
    const r = await channelById("google_shopping")!.run("osklen tênis", f, "ws-1");
    assert.equal(seen[0].url, "https://treg.to/call/serper.google.serp.shopping");
    const h = seen[0].init.headers as Record<string, string>;
    assert.equal(h["X-Treg-Token"], "segredo"); assert.equal(h["X-Treg-Route-Max-Cost"], "0.05"); assert.equal(h["X-Treg-Meta"], "workspace=ws-1");
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { q: "osklen tênis", gl: "br", hl: "pt-br", num: 40 });
    assert.equal(r.costUsd, 0.002); assert.equal(r.shape, "shopping");
    assert.deepEqual(r.found, [{ url: "https://lojabarata.exemplo/p/1", title: "Tênis Osklen Riva", seller: "Loja Barata", price: 89.9, currency: "BRL", imageUrl: "https://img.exemplo/1.jpg", raw: { match: "listing", kind: "shopping", query: "osklen tênis" } }]);
  });
});

test("canais: anúncio da Meta vira o endereço público da biblioteca de anúncios; link com token de acesso nunca é guardado", async () => {
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const { seen, f } = spy({ output: { ads: [
      { id: "1234567890", page_name: "Osklen Outlet BR", ad_creative_bodies: ["Queima de estoque Osklen 80% OFF"], ad_snapshot_url: "https://www.facebook.com/ads/archive/render_ad/?id=1234567890&access_token=SEGREDO", ad_delivery_start_time: "2026-12-20" },
      { page_name: "Sem número", ad_snapshot_url: "https://www.facebook.com/ads/archive/render_ad/?id=9&access_token=SEGREDO" } ] } });
    const r = await channelById("meta_ads")!.run("osklen", f);
    assert.equal(seen[0].url, "https://treg.to/call/treg.meta-ads.library.search");
    assert.deepEqual(JSON.parse(String(seen[0].init.body)), { q: "osklen", country: "BR" });
    assert.equal(r.shape, "output.ads"); assert.equal(r.found.length, 1, "sem número do anúncio e só com link de token: fica de fora");
    assert.equal(r.found[0].url, "https://www.facebook.com/ads/library/?id=1234567890");
    assert.equal(r.found[0].seller, "Osklen Outlet BR"); assert.match(String(r.found[0].title), /Osklen Outlet BR: Queima de estoque/);
    assert.ok(!JSON.stringify(r.found).includes("SEGREDO"));
    // nenhum anúncio é resposta válida; formato desconhecido é erro
    assert.deepEqual((await channelById("meta_ads")!.run("osklen", spy({ output: { ads: [] } }).f)).found, []);
    await assert.rejects(() => channelById("meta_ads")!.run("osklen", spy({ message: "ok" }).f), /format we could not read/);
  });
});

test("canais: Amazon monta o endereço do produto no Brasil; TikTok Shop vai por GET com a região BR", async () => {
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const a = spy({ output: { products: [{ asin: "B0ABCDEF12", title: "Camiseta Osklen", price: { value: 59.9, currency: "BRL" }, image: "https://img.exemplo/a.jpg", sponsored: true }, { asin: "B0ABCDEF13", url: "/Camiseta/dp/B0ABCDEF13/ref=sr_1_2", title: "Outra" }] } });
    const ra = await channelById("amazon")!.run("osklen", a.f);
    assert.deepEqual(JSON.parse(String(a.seen[0].init.body)), { q: "osklen", country: "br" });
    assert.deepEqual(ra.found.map((x) => x.url), ["https://www.amazon.com.br/dp/B0ABCDEF12", "https://www.amazon.com.br/Camiseta/dp/B0ABCDEF13"]);
    assert.equal(ra.found[0].price, 59.9); assert.equal(ra.found[0].raw.sponsored, true);
    const t = spy({ code: 200, data: { products: [{ product_id: "1729384756", title: "Boné Osklen", seller_info: { shop_name: "Loja TT" }, product_price_info: { sale_price_format: "R$ 39,90" }, image: { url_list: ["https://img.exemplo/t.jpg"] } }] } });
    const rt = await channelById("tiktok_shop")!.run("osklen boné", t.f);
    assert.equal(t.seen[0].init.method, "GET");
    assert.equal(t.seen[0].url, "https://treg.to/call/tikhub.tiktok-shop-web-fetch-search-products-list-v2?search_word=osklen+bon%C3%A9&offset=0&region=BR");
    assert.deepEqual(rt.found, [{ url: "https://www.tiktok.com/view/product/1729384756", title: "Boné Osklen", seller: "Loja TT", price: 39.9, currency: "BRL", imageUrl: "https://img.exemplo/t.jpg", raw: { match: "listing", kind: "tiktok_shop", query: "osklen boné" } }]);
  });
});

test("canais pelo Google: busca de imagens restrita ao site do marketplace, e cada anúncio vem com a foto", async () => {
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    for (const [id, site] of [["shopee", "shopee.com.br"], ["mercadolivre_web", "mercadolivre.com.br"], ["aliexpress", "aliexpress.com"], ["temu", "temu.com"], ["shein", "shein.com"], ["alibaba", "alibaba.com"]] as const) {
      const g = spy({ images: [{ title: "Sunga Osklen", imageUrl: `https://cdn.${site}/1.jpg`, thumbnailUrl: "https://t.exemplo/1.jpg", link: `https://${site}/item/1`, source: "x" }, { title: "repetido", imageUrl: "https://cdn.exemplo/2.jpg", link: `https://${site}/item/1` }, { title: "sem foto", link: `https://${site}/item/3` }] }, { "x-treg-cost-micro": "2000" });
      const r = await channelById(id)!.run("osklen", g.f, "ws-1");
      assert.equal(g.seen.length, 1); assert.equal(g.seen[0].url, "https://treg.to/call/serper.google.serp.images");
      assert.deepEqual(JSON.parse(String(g.seen[0].init.body)), { q: `osklen site:${site}`, gl: "br", hl: "pt-br", num: 100 });
      assert.deepEqual(r.found, [{ url: `https://${site}/item/1`, title: "Sunga Osklen", imageUrl: `https://cdn.${site}/1.jpg`, raw: { match: "listing", kind: id === "mercadolivre_web" ? "mercadolivre" : id, query: "osklen", via: "google_images" } }]);
      assert.equal(r.costUsd, 0.002); assert.equal(channelById(id)!.viaGoogle, site);
    }
    assert.equal(CHANNELS.length, 10);
    // a busca de imagens falhou: cai na busca comum do mesmo site (páginas sem foto), que já funcionava
    const seen: string[] = [];
    const f = (async (url: string) => { seen.push(String(url)); return String(url).endsWith("serp.images") ? res({}, 500) : res({ output: { results: [{ url: "https://shopee.com.br/item/9", title: "Osklen" }] } }, 200, { "x-treg-cost-micro": "1000" }); }) as unknown as typeof fetch;
    const r = await channelById("shopee")!.run("osklen", f);
    assert.deepEqual(seen, ["https://treg.to/call/serper.google.serp.images", "https://treg.to/call/treg.google.serp.organic"]);
    assert.equal(r.found[0].url, "https://shopee.com.br/item/9"); assert.equal(r.found[0].raw.via, "google_search"); assert.match(r.shape, /^fallback:/);
    // sem saldo: não tenta de novo por outro caminho
    await assert.rejects(() => channelById("shopee")!.run("osklen", (async () => res({}, 402, { "x-treg-error-code": "insufficient_balance" })) as unknown as typeof fetch), /no balance/);
  });
});

test("canais: falha nunca vira 'zero resultados', e canal desligado na marca não chama ninguém", async () => {
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const bad = (r: Response) => (async () => r) as unknown as typeof fetch;
    await assert.rejects(() => channelById("google_shopping")!.run("osklen", bad(res({}, 402, { "x-treg-error-code": "insufficient_balance" }))), /no balance or the call is above the cost cap \(insufficient_balance\)/);
    await assert.rejects(() => channelById("amazon")!.run("osklen", bad(res({}, 500))), /Amazon failed: HTTP 500/);
    await assert.rejects(() => channelById("tiktok_shop")!.run("osklen", bad(res({ detail: "x" }))), /format we could not read/);
    await assert.rejects(() => channelById("google_shopping")!.run("osklen", (async () => { throw new Error("timeout"); }) as unknown as typeof fetch), /Google Shopping failed: timeout/);
    const { runScan, DEFAULT_SETTINGS } = await import("../src/server/rights/scan");
    const inserted: Record<string, unknown>[] = []; const runs: Record<string, unknown>[] = []; const updates: Record<string, unknown>[] = []; let calls = 0;
    const db = { rpc: async () => [{ runs: 0, units: 0, run_limit: 100, spent_usd: 0, budget_usd: 30 }], one: async () => ({}), select: async () => [],
      insert: async (t: string, rows: unknown) => { const list = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[]; if (t === "rights_candidates") inserted.push(...list); if (t === "rights_discovery_runs") runs.push(...list); return t === "rights_discovery_runs" ? [{ id: "run1" }] : list.map((_, i) => ({ id: `c${i}` })); },
      update: async (_t: string, _w: string, patch: Record<string, unknown>) => { updates.push(patch); } } as never;
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => { if (String(url).startsWith("https://treg.to/")) { calls++; return res({ shopping: [{ title: "Tênis", source: "Loja", link: "https://loja.exemplo/p", price: "R$ 50,00" }] }, 200, { "x-treg-cost-micro": "2000" }); } throw new Error("sem rede no teste"); }) as never;
    try {
      const input = { provider: "google_shopping", trigger: "manual" as const, userId: null, query: "osklen tênis" };
      await assert.rejects(() => runScan(db, "ws", { ...DEFAULT_SETTINGS, channels: [] }, input), /Google Shopping is turned off/);
      assert.equal(calls, 0);
      await assert.rejects(() => runScan(db, "ws", DEFAULT_SETTINGS, { ...input, provider: "inventado" }), /unknown provider/);
      const r = await runScan(db, "ws", { ...DEFAULT_SETTINGS, channels: ["google_shopping"] }, input);
      assert.equal(calls, 1); assert.equal(runs[0].provider, "google_shopping"); assert.equal(runs[0].source_kind, "keywords");
      assert.equal(inserted[0].source, "google_shopping"); assert.equal(inserted[0].match_type, "listing"); assert.equal(inserted[0].price, 50); assert.equal(inserted[0].currency, "BRL"); assert.equal(inserted[0].seller, "Loja");
      assert.equal(r.costUsd, 0.002); assert.equal(updates.find((u) => u.status === "done")!.cost_measured, true);
    } finally { globalThis.fetch = realFetch; }
  });
});

test("canais: a lista das telas é a mesma do servidor (ids, custo estimado e quais vão pelo Google)", async () => {
  const { CHANNEL_INFO } = await import("../src/rights/channels-info");
  assert.deepEqual(CHANNEL_INFO.map((c) => [c.id, c.estUsd, c.viaGoogle ?? null]), CHANNELS.map((c) => [c.id, c.estUsd, c.viaGoogle ?? null]));
});

test("canais: resposta sem resultado guarda só o esqueleto (nomes de campos e tamanhos), para diferenciar 'não há' de 'li errado'", async () => {
  const { sketch } = await import("../src/server/rights/channels");
  assert.equal(sketch({ code: 200, message: "ok", data: { total: 0, products: [], more: { a: { b: { c: 1 } } } } }), "{code,message,data{total,products[0],more{a{b{…}}}}}");
  assert.equal(sketch({ output: { ads: [{ id: "1", body: { text: "segredo" } }] } }), "{output{ads[1:{id,body{…}}]}}");
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const r = await channelById("tiktok_shop")!.run("osklen", spy({ code: 200, message: "segredo", data: { products: [] } }).f);
    assert.deepEqual(r.found, []); assert.equal(r.sketch, "{code,message,data{products[0]}}"); assert.ok(!String(r.sketch).includes("segredo"));
    const ok = await channelById("google_shopping")!.run("osklen", spy({ shopping: [{ title: "x", link: "https://a.exemplo/p" }] }).f);
    assert.equal(ok.sketch, undefined);
  });
});
