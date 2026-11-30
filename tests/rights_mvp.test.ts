import { test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../src/rights/classify";
import { pageMeta, parseRobots, robotsAllows, safeUrl, jsonLd } from "../src/server/rights/web";
import { mapApifyItem } from "../src/server/rights/apify";
import { readCatalog } from "../src/server/rights/catalog";

test("classify: exact image on a marketplace far below the official price → suspected counterfeit", () => {
  const r = classify({ source: "google_vision", match: "full", domain: "produto.mercadolivre.com.br", price: 40, officialPrice: 120, brand: "Acme" });
  assert.equal(r.type, "counterfeit");
  assert.ok(r.reasons.includes("price_far_below_official"));
});
test("classify: exact image on a marketplace at normal price → potentially unauthorized seller", () => {
  assert.equal(classify({ source: "apify", match: "listing", pdq: "same_image", price: 115, officialPrice: 120 }).type, "unauthorized_seller");
});
test("classify: exact image on an unrelated site → copyright", () => {
  assert.equal(classify({ source: "google_vision", match: "full", domain: "blog-qualquer.com" }).type, "copyright");
});
test("classify: brand in a non-official domain with the same image → impersonation", () => {
  assert.equal(classify({ source: "google_vision", match: "partial", domain: "acme-ofertas.shop", brand: "Acme", officialDomains: ["acme.com.br"] }).type, "impersonation");
});
test("classify: only visually similar → copycat, low strength", () => {
  const r = classify({ source: "google_vision", match: "similar", domain: "outra.com" });
  assert.equal(r.type, "copycat"); assert.equal(r.level, "low");
});
test("classify: the brand's own domain is never flagged", () => {
  const r = classify({ source: "google_vision", match: "full", domain: "loja.acme.com.br", officialDomains: ["acme.com.br"] });
  assert.equal(r.type, "unclear"); assert.deepEqual(r.reasons, ["official_domain"]);
});
test("classify: no signals → unclear", () => {
  assert.equal(classify({ source: "google_vision", match: "page", domain: "x.com" }).type, "unclear");
});
test("classify: CLIP similarity alone raises similar but not exact", () => {
  assert.equal(classify({ source: "google_vision", match: "page", domain: "x.com", clip: 0.9 }).type, "copycat");
});

test("web: private addresses and odd ports are refused", () => {
  for (const u of ["http://localhost/a", "https://127.0.0.1/", "https://10.0.0.5/x", "https://metadata.google.internal/", "https://exemplo.com:8443/", "file:///etc/passwd"])
    assert.throws(() => safeUrl(u), u);
  assert.equal(safeUrl("https://loja.com/p#x").toString(), "https://loja.com/p");
});
test("web: robots.txt longest match wins, specific agent group preferred", () => {
  const rules = parseRobots("User-agent: *\nDisallow: /checkout\nDisallow: /p/\nAllow: /p/ok\n\nUser-agent: OtherBot\nDisallow: /");
  assert.equal(robotsAllows(rules, "/p/123"), false);
  assert.equal(robotsAllows(rules, "/p/ok-item"), true);
  assert.equal(robotsAllows(rules, "/home"), true);
  assert.equal(robotsAllows(parseRobots("User-agent: FormaRightsBot\nDisallow: /\n\nUser-agent: *\nAllow: /"), "/x"), false);
});
test("web: page metadata from JSON-LD Product (price, currency, seller, sku)", () => {
  const html = `<html><head><title>T</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Tênis X","sku":"ABC-1","image":["/img/a.jpg"],"brand":{"@type":"Brand","name":"Acme"},"offers":{"@type":"Offer","price":"199.90","priceCurrency":"BRL","seller":{"@type":"Organization","name":"Loja Y"},"availability":"https://schema.org/InStock"}}</script></head></html>`;
  const m = pageMeta(html, "https://loja.com/p/1");
  assert.deepEqual(m, { title: "Tênis X", image: "https://loja.com/img/a.jpg", price: 199.9, currency: "BRL", seller: "Loja Y", brand: "Acme", sku: "ABC-1", availability: "InStock" });
});
test("web: Open Graph fallback and Brazilian price format", () => {
  const m = pageMeta(`<meta property="og:title" content="Bolsa &amp; Cia"><meta property="og:image" content="https://cdn.x.com/b.jpg"><meta property="product:price:amount" content="1.299,90">`, "https://x.com/");
  assert.equal(m.title, "Bolsa & Cia"); assert.equal(m.price, 1299.9); assert.equal(m.image, "https://cdn.x.com/b.jpg");
});
test("web: JSON-LD @graph and ItemList are walked", () => {
  const items = jsonLd(`<script type="application/ld+json">{"@graph":[{"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":"Product","name":"A"}}]}]}</script>`);
  assert.ok(items.some((o) => o["@type"] === "Product" && o.name === "A"));
});

test("apify: common output shapes are mapped; items without a link are dropped", () => {
  const a = mapApifyItem({ title: "Kit", url: "http://shopee.com.br/i/1", price: "R$ 49,90", seller: { name: "lojax" }, images: ["//cf.shopee.com.br/a.jpg"] }, "shopee")!;
  assert.equal(a.url, "https://shopee.com.br/i/1"); assert.equal(a.price, 49.9); assert.equal(a.seller, "lojax"); assert.equal(a.imageUrl, "https://cf.shopee.com.br/a.jpg");
  assert.equal(mapApifyItem({ title: "no link" }, "x"), null);
});

const fake = (routes: Record<string, { status?: number; body: string; type?: string }>): typeof fetch => (async (input: RequestInfo | URL) => {
  const u = String(input); const r = routes[u] ?? { status: 404, body: "" };
  return new Response(r.body, { status: r.status ?? 200, headers: { "content-type": r.type ?? "text/html" } });
}) as typeof fetch;
test("catalog: Shopify store is read from products.json", async () => {
  const f = fake({
    "https://acme.com/robots.txt": { body: "User-agent: *\nDisallow: /cart", type: "text/plain" },
    "https://acme.com/": { body: `<meta property="og:site_name" content="Acme">` },
    "https://acme.com/products.json?limit=250&page=1": { type: "application/json", body: JSON.stringify({ products: [{ title: "Camiseta", handle: "camiseta", body_html: "<p>Algodão</p>", vendor: "Acme", variants: [{ sku: "C1", price: "89.00" }], images: [{ src: "//cdn.shopify.com/a.jpg" }] }, { title: "Sem foto", handle: "x", images: [] }] }) },
    "https://acme.com/products.json?limit=250&page=2": { type: "application/json", body: JSON.stringify({ products: [] }) },
  });
  const r = await readCatalog("https://acme.com/", f);
  assert.equal(r.method, "shopify"); assert.equal(r.items.length, 1);
  assert.deepEqual(r.items[0], { name: "Camiseta", sku: "C1", description: "Algodão", category: undefined, brand: "Acme", price: 89, url: "https://acme.com/products/camiseta", images: ["https://cdn.shopify.com/a.jpg"] });
  assert.ok(r.notes.includes("skipped_without_image:1")); assert.equal(r.brand, "Acme");
});
test("catalog: a site whose robots.txt forbids everything is refused", async () => {
  const f = fake({ "https://nope.com/robots.txt": { body: "User-agent: *\nDisallow: /", type: "text/plain" } });
  await assert.rejects(readCatalog("https://nope.com/", f), /robots/);
});
test("catalog: sitemap product pages with JSON-LD", async () => {
  const prod = (n: string) => ({ body: `<script type="application/ld+json">{"@type":"Product","name":"${n}","image":"https://loja.com.br/${n}.jpg","offers":{"price":10,"priceCurrency":"BRL"}}</script>` });
  const f = fake({
    "https://loja.com.br/robots.txt": { body: "User-agent: *\nAllow: /\nSitemap: https://loja.com.br/sm.xml", type: "text/plain" },
    "https://loja.com.br/": { body: "<title>Loja</title>" },
    "https://loja.com.br/sm.xml": { type: "application/xml", body: "<urlset><url><loc>https://loja.com.br/produto/a</loc></url><url><loc>https://loja.com.br/produto/b</loc></url><url><loc>https://loja.com.br/sobre</loc></url></urlset>" },
    "https://loja.com.br/produto/a": prod("a"), "https://loja.com.br/produto/b": prod("b"),
  });
  const r = await readCatalog("https://loja.com.br/", f);
  assert.equal(r.method, "sitemap"); assert.deepEqual(r.items.map((x) => x.name).sort(), ["a", "b"]);
});

// ───────────── scan: cache and budget (all external services mocked) ─────────────
const WS = "aaaaaaaa-0000-0000-0000-000000000001", IMG = "22222222-2222-2222-2222-222222222222", ASSET = "33333333-3333-3333-3333-333333333333";
const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
async function scan(opts: { cache?: unknown[]; spent?: number; budget?: number }) {
  const calls: string[] = []; const writes: { url: string; method: string; body: unknown }[] = [];
  Object.assign(process.env, { SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "service", GOOGLE_VISION_API_KEY: "k" });
  const routes: [RegExp, (u: string, i?: RequestInit) => Response][] = [
    [/auth\/v1\/user/, () => J({ id: "u1" })], [/rpc\/agent_access/, () => J("owner")], [/organization_agents\?/, () => J([])],
    [/rights_settings\?/, () => J(opts.budget != null ? [{ monthly_budget_usd: opts.budget }] : [])],
    [/rights_discovery_runs\?workspace_id=.*cost_usd/, () => J(opts.spent ? [{ cost_usd: opts.spent }] : [])],
    [/rights_discovery_runs\?workspace_id/, () => J([])],
    [/rights_asset_images\?id=eq/, () => J([{ id: IMG, asset_id: ASSET, storage_path: `${WS}/rights/a.jpg` }])],
    [/storage\/v1\/object/, () => new Response(new Uint8Array([9, 9, 9]), { headers: { "content-type": "image/jpeg" } })],
    [/rights_cache\?workspace_id/, () => J(opts.cache ?? [])],
    [/vision\.googleapis\.com/, () => J({ responses: [{ webDetection: { pagesWithMatchingImages: [{ url: "https://x.test/p", fullMatchingImages: [{ url: "https://x.test/i.jpg" }] }] } }] })],
    [/workspaces\?id/, () => J([{ name: "Acme" }])], [/rights_assets\?|rights_authorized\?/, () => J([])],
    [/rest\/v1\//, (u, i) => { const m = i?.method ?? "GET"; if (m === "GET") return J([]); writes.push({ url: u, method: m, body: i?.body ? JSON.parse(String(i.body)) : null }); return m === "PATCH" ? new Response(null, { status: 204 }) : J([{ id: "11111111-1111-1111-1111-111111111111" }], 201); }],
  ];
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL, i?: RequestInit) => { calls.push(String(u)); const r = routes.find(([re]) => re.test(String(u))); if (!r) throw new Error(`unexpected ${u}`); return r[1](String(u), i); }) as typeof fetch;
  try {
    const { POST } = await import("../src/api/rights/discover");
    const res = await POST(new Request("https://app.test/x", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ workspaceId: WS, provider: "google_vision", assetImageId: IMG }) }));
    return { res, calls, writes };
  } finally { globalThis.fetch = real; }
}
test("scan: over the monthly USD budget → 429 before any paid call", async () => {
  const { res, calls } = await scan({ spent: 29.999, budget: 30 });
  assert.equal(res.status, 429); assert.match(await res.text(), /budget/);
  assert.ok(!calls.some((c) => /vision\.googleapis/.test(c)));
});
test("scan: a cached result is reused without calling the provider and costs nothing", async () => {
  const { res, calls, writes } = await scan({ cache: [{ result: { findings: [{ url: "https://c.test/p", raw: { match: "full" } }], summary: {} }, fetched_at: new Date().toISOString() }] });
  assert.equal(res.status, 200, await res.clone().text());
  const out = await res.json() as { cached: boolean; costUsd: number; newCandidates: number };
  assert.equal(out.cached, true); assert.equal(out.costUsd, 0); assert.equal(out.newCandidates, 1);
  assert.ok(!calls.some((c) => /vision\.googleapis/.test(c)));
  assert.ok(writes.some((w) => /rights_discovery_runs/.test(w.url) && (w.body as { cached?: boolean }).cached === true));
});
test("scan: a fresh image calls Vision once, caches the result and records an estimated cost", async () => {
  const { res, calls, writes } = await scan({});
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal(calls.filter((c) => /vision\.googleapis/.test(c)).length, 1);
  assert.ok(writes.some((w) => /rights_cache/.test(w.url)));
  const done = writes.filter((w) => /rights_discovery_runs\?id=eq/.test(w.url) && w.method === "PATCH").pop()!.body as Record<string, unknown>;
  assert.equal(done.cost_measured, false); assert.equal(done.cost_usd, 0.0035);
});
