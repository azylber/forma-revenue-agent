import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCatalog, cleanName, parseCategoryPage, tagsFrom, PAGES, type CatalogProduct } from "../src/server/widget/leveamesa";
import { widgetHandler } from "../src/api/widget/[action]";
import { applyCatalog, BUSINESS, FAQS, PRODUCTS } from "../src/widget/kb-leveamesa";
import { answer } from "../src/widget/engine";
import { PAGES_HTML } from "./fixtures/leveamesa_pages";

const all = () => PAGES.flatMap(([path, cat]) => parseCategoryPage(PAGES_HTML[path], cat));

test("menu refresh: parses names, prices, weights, links and skips unavailable dishes", () => {
  const p = all();
  assert.equal(p.length, 13);
  const sopa = p.find((x) => x.id === "74547505")!;
  assert.deepEqual([sopa.name, sopa.price, sopa.weight, sopa.category], ["Sopa Detox de legumes", 20, "400g", "cremes_sopas"]);
  assert.equal(sopa.url, "https://www.leveamesa.com.br/sopa-detox-de-cenoura-repolho-aipo-couve-flor-e-abobrinha-gluten-free-lac-free-low-carb-vegano");
  const carne = p.find((x) => x.id === "74545220")!;
  assert.equal(carne.name, "Carne com abobrinha, purê de inhame e brócolis", "HTML entities decoded, tag list removed");
  assert.equal(p.find((x) => x.id === "152958606")!.weight, "380g");
  assert.ok(!p.some((x) => x.id === "999"), "unavailable dish not offered");
  const pack = p.find((x) => x.id === "83807783")!;
  assert.deepEqual([pack.name, pack.price, pack.was], ["Pacote Leve Vegetariano (10 pratos)", 302.4, 336]);
  assert.ok(pack.tags.includes("vegetariano"));
});

test("menu refresh: dietary tags come only from the business's own labels", () => {
  assert.deepEqual(tagsFrom("Sopa Detox (low carb/ glúten free/ lac free/ vegano) - 400g", "cremes_sopas").sort(), ["low_carb", "sem_gluten", "sem_lactose", "vegano", "vegetariano"].sort());
  assert.deepEqual(tagsFrom("Carne cremosa (sem glúten) - 400g", "carnes"), ["sem_gluten"]);
  assert.deepEqual(tagsFrom("Salmão com molho de ervas, salada de grão de bico - 380g", "carnes"), [], "nothing claimed when the site says nothing");
  assert.deepEqual(tagsFrom("Torta fit (low carb) - 250g", "vegetarianos").sort(), ["low_carb", "vegetariano"]);
  assert.deepEqual(cleanName("PF Natureba (frango em cubos com arroz integral) - 400g"), { name: "PF Natureba (frango em cubos com arroz integral)", weight: "400g" });
});

test("menu refresh: a broken or suspicious menu is held, not published", () => {
  const p = all();
  assert.equal(checkCatalog(p, null).ok, true);
  const noSoups = p.filter((x) => x.category !== "cremes_sopas");
  assert.match(checkCatalog(noSoups, p).problems.join(), /cremes_sopas/);
  assert.match(checkCatalog(p.slice(0, 6), p).problems.join(), /shrank|no products/);
  const jump = p.map((x) => (x.id === "74547505" ? { ...x, price: 200 } : x));
  assert.match(checkCatalog(jump, p).problems.join(), /more than 50%/);
  const small = p.map((x) => (x.id === "74547505" ? { ...x, price: 22 } : x));
  const ok = checkCatalog(small, p);
  assert.equal(ok.ok, true);
  assert.ok(ok.changes.some((c) => /R\$ 20.00 → R\$ 22.00/.test(c)));
});

function mockSite(store: { row: Record<string, unknown> | null }, pages = PAGES_HTML) {
  process.env.SUPABASE_URL = "https://sb.test"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  const calls: string[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input); calls.push(url);
    if (url.startsWith("https://www.leveamesa.com.br")) {
      const html = pages[new URL(url).pathname];
      return html ? new Response(html, { headers: { "content-type": "text/html" } }) : new Response("", { status: 500 });
    }
    if (url.includes("/rest/v1/widget_catalogs")) {
      const m = init?.method ?? "GET";
      if (m === "GET") return new Response(JSON.stringify(store.row ? [store.row] : []), { headers: { "content-type": "application/json" } });
      const body = JSON.parse(String(init?.body));
      store.row = { ...(store.row ?? {}), ...body };
      return m === "PATCH" ? new Response(null, { status: 204 }) : new Response(JSON.stringify([store.row]), { status: 201 });
    }
    return new Response("not mocked " + url, { status: 599 });
  }) as typeof fetch;
  return { f, calls };
}

test("API: daily refresh publishes a checked menu and only reads the business's own pages", async () => {
  delete process.env.CRON_SECRET;
  const store: { row: Record<string, unknown> | null } = { row: null };
  const { f, calls } = mockSite(store);
  const r = await widgetHandler(new Request("https://app.test/api/widget/refresh"), f);
  assert.deepEqual(await r.json(), { published: true, products: 13, changes: 0 });
  assert.equal(store.row!.status, "ok");
  assert.ok(calls.filter((u) => !u.startsWith("https://sb.test")).every((u) => u.startsWith("https://www.leveamesa.com.br/")));
  const c = await widgetHandler(new Request("https://app.test/api/widget/catalog?client=leveamesa"), f);
  assert.equal(c.headers.get("access-control-allow-origin"), "*");
  assert.equal(((await c.json()) as { products: unknown[] }).products.length, 13);
  const other = await widgetHandler(new Request("https://app.test/api/widget/catalog?client=other"), f);
  assert.equal(other.status, 404);
});

test("API: a failed or suspicious refresh keeps the last good menu", async () => {
  delete process.env.CRON_SECRET;
  const good = all();
  const store: { row: Record<string, unknown> | null } = { row: { client: "leveamesa", products: good, fetched_at: "2026-11-28T09:00:00Z", checked_at: "2026-11-28T09:00:00Z", status: "ok" } };
  const broken = { ...PAGES_HTML, "/cremes-e-sopas": "<html>novo layout</html>" };
  const r = await widgetHandler(new Request("https://app.test/api/widget/refresh"), mockSite(store, broken).f);
  const out = await r.json() as { published: boolean; problems: string[] };
  assert.equal(out.published, false);
  assert.equal(store.row!.status, "held");
  assert.deepEqual(store.row!.products, good, "last good menu untouched");
  store.row!.checked_at = "2026-11-27T09:00:00Z";
  const down = await widgetHandler(new Request("https://app.test/api/widget/refresh"), mockSite(store, {}).f);
  assert.equal(((await down.json()) as { published: boolean }).published, false);
  assert.deepEqual(store.row!.products, good);
});

test("API: with CRON_SECRET set, refresh requires it", async () => {
  process.env.CRON_SECRET = "s3cret";
  const store: { row: Record<string, unknown> | null } = { row: null };
  const { f } = mockSite(store);
  assert.equal((await widgetHandler(new Request("https://app.test/api/widget/refresh"), f)).status, 401);
  assert.equal((await widgetHandler(new Request("https://app.test/api/widget/refresh", { headers: { authorization: "Bearer s3cret" } }), f)).status, 200);
  delete process.env.CRON_SECRET;
});

test("widget: live menu replaces the bundled one; malformed data is ignored", () => {
  const before = PRODUCTS.length;
  assert.equal(applyCatalog({ products: [{ name: "x", price: 10, category: "frango", url: "https://evil.test/x" }], fetchedAt: "2026-11-29T09:00:00Z" }), false);
  assert.equal(PRODUCTS.length, before);
  const live = all().concat([{ id: "1", name: "Link ruim", price: 10, category: "frango", tags: [], url: "javascript:alert(1)" } as unknown as CatalogProduct]);
  assert.equal(applyCatalog({ products: live, fetchedAt: "2026-11-29T09:10:00Z" }), true);
  assert.equal(PRODUCTS.length, 13);
  assert.ok(PRODUCTS.every((p) => p.url.startsWith("https://www.leveamesa.com.br/")));
  assert.equal(BUSINESS.sourceDate, "29/11/2026");
  assert.match(FAQS.find((f) => f.id === "pacotes")!.answer, /Leve Emagrecimento \| Low Carb \(R\$\s?309,60\)/);
  assert.ok(answer("tem opções veganas?").products!.some((p) => p.name === "Moqueca de banana-da-terra com cuscuz marroquino"));
  assert.ok(!answer("tem opções veganas?").products!.some((p) => p.name.startsWith("Salmão")));
});

test("API: funnel counter accepts only known steps from known sites and never stores text", async () => {
  process.env.SUPABASE_URL = "https://sb.test"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  const { trackHandler } = await import("../src/api/widget/[action]");
  const sent: Record<string, unknown>[] = [];
  const f = (async (_u: RequestInfo | URL, init?: RequestInit) => { sent.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); }) as typeof fetch;
  const post = (body: unknown, origin = "https://www.leveamesa.com.br") =>
    trackHandler(new Request("https://app.test/api/widget/event", { method: "POST", headers: { origin, "content-type": "text/plain" }, body: typeof body === "string" ? body : JSON.stringify(body) }), f);
  const V = "0123456789abcdef0123";
  assert.equal((await post({ client: "leveamesa", event: "order_whatsapp", visit: V, value: 999, items: [{ id: "b", qty: 2 }, { id: "a", qty: 1, price: 1 }] })).status, 204);
  await post({ client: "leveamesa", event: "chat_open", visit: V, value: 999 });
  await post({ client: "leveamesa", event: "chat_open", visit: V }, "https://evil.test");
  await post({ client: "leveamesa", event: "chat_open" });
  await post({ client: "leveamesa", event: "chat_open", visit: "../../x" });
  await post({ client: "leveamesa", event: "purchase_completed", visit: V });
  await post({ client: "other", event: "chat_open", visit: V });
  await post("not json");
  await post({ client: "leveamesa", event: "first_message", visit: V, text: "meu cpf é 123" });
  await post({ client: "leveamesa", event: "loaded" });
  assert.deepEqual(sent, [
    { p_client: "leveamesa", p_visit: V, p_event: "order_whatsapp", p_items: [{ id: "a", qty: 1 }, { id: "b", qty: 2 }] },
    { p_client: "leveamesa", p_visit: V, p_event: "chat_open", p_items: null },
    { p_client: "leveamesa", p_visit: V, p_event: "first_message", p_items: null },
    { p_client: "leveamesa", p_visit: null, p_event: "loaded", p_items: null },
  ]);
});

test("catálogo: guarda a foto de cada prato (CDN da Loja Integrada), inclusive com carregamento preguiçoso", async () => {
  const { productImage, parseCategoryPage: parse } = await import("../src/server/widget/leveamesa");
  const { PAGES_HTML: pages } = await import("./fixtures/leveamesa_pages");
  const frango = parse(pages["/frango"], "frango");
  assert.equal(frango[0].image, "https://cdn.awsli.com.br/300x300/1734/1734370/produto/86125497/foto-86125497.jpg");
  assert.ok(frango.every((p) => p.image?.startsWith("https://cdn.awsli.com.br/")));
  assert.equal(productImage('<img src="https://cdn.awsli.com.br/production/static/img/produto-sem-imagem.gif" data-src="https://cdn.awsli.com.br/300x300/1/2/produto/3/a.jpg">'), "https://cdn.awsli.com.br/300x300/1/2/produto/3/a.jpg");
  assert.equal(productImage('<img src="https://evil.example/x.jpg">'), undefined, "só a CDN da loja");
  assert.equal(productImage("<div>sem foto</div>"), undefined);
});

test("catálogo: guarda o código que a loja mostra (F88, f300, PC2); ignora o que não parece código", async () => {
  const { productCode, parseCategoryPage: parse } = await import("../src/server/widget/leveamesa");
  const { PAGES_HTML: pages } = await import("./fixtures/leveamesa_pages");
  assert.deepEqual(parse(pages["/frango"], "frango").map((p) => p.code), ["F88", "f300"]);
  assert.deepEqual(parse(pages["/pacotes"], "pacotes").map((p) => p.code), ["PC6", "PC1"]);
  assert.equal(productCode('<div class="produto-sku hide">--PRODUTO_SKU--</div>'), undefined);
  assert.equal(productCode('<div class="produto-sku hide"></div>'), undefined);
});
