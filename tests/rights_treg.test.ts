// Busca na web do Ivo pelo treg (Adriano, 28/12/2026): formato da chamada, leitura da resposta em qualquer das formas
// que o treg devolve, custo medido pelo cabeçalho e erros que nunca viram "zero resultados".
import { test } from "node:test";
import assert from "node:assert/strict";
import { tregRows, tregSearch, webSearchReady, webSearchRun, webSearchUnitUsd, webSearchVia } from "../src/server/rights/websearch";

const withEnv = async (vars: Record<string, string | undefined>, fn: () => Promise<void>) => {
  const old: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  try { await fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};
const res = (body: unknown, status = 200, headers: Record<string, string> = {}) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(headers), json: async () => body }) as unknown as Response;

test("treg: quem está configurado decide o caminho da busca na web e a estimativa de custo", async () => {
  await withEnv({ TREG_TOKEN: undefined, BRAVE_SEARCH_API_KEY: undefined, WEB_SEARCH_USD_PER_QUERY: undefined }, async () => { assert.equal(webSearchVia(), null); assert.equal(webSearchReady(), false); });
  await withEnv({ TREG_TOKEN: undefined, BRAVE_SEARCH_API_KEY: "b", WEB_SEARCH_USD_PER_QUERY: undefined }, async () => { assert.equal(webSearchVia(), "brave"); assert.equal(webSearchUnitUsd(), 0.005); });
  await withEnv({ TREG_TOKEN: "t", BRAVE_SEARCH_API_KEY: "b", WEB_SEARCH_USD_PER_QUERY: undefined }, async () => { assert.equal(webSearchVia(), "treg"); assert.equal(webSearchReady(), true); assert.equal(webSearchUnitUsd(), 0.0005); });
});

test("treg: a chamada leva a chave, o teto de custo, a etiqueta da empresa e a busca em português do Brasil", async () => {
  await withEnv({ TREG_TOKEN: "segredo" }, async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url: String(url), init }; return res({ output: { results: [{ url: "https://loja.exemplo/osklen-outlet", title: "Osklen <b>Outlet</b>", snippet: "Tênis Osklen com 70% off" }] } }, 200, { "x-treg-cost-micro": "480" }); }) as unknown as typeof fetch;
    const r = await tregSearch("osklen outlet", f, { tag: "73033b62-616f-4a97-a2cc-4e4a09358e80" });
    assert.equal(seen!.url, "https://treg.to/call/treg.google.serp.organic");
    const h = seen!.init.headers as Record<string, string>;
    assert.equal(h["X-Treg-Token"], "segredo");
    assert.equal(h["X-Treg-Route-Max-Cost"], "0.02");
    assert.equal(h["X-Treg-Meta"], "workspace=73033b62-616f-4a97-a2cc-4e4a09358e80");
    assert.deepEqual(JSON.parse(String(seen!.init.body)), { q: "osklen outlet", country: "br", language: "pt", limit: 20 });
    assert.equal(r.via, "treg");
    assert.equal(r.costUsd, 0.00048, "custo real, lido do cabeçalho");
    assert.equal(r.shape, "output.results");
    assert.deepEqual(r.found, [{ url: "https://loja.exemplo/osklen-outlet", title: "Osklen Outlet", imageUrl: undefined, raw: { match: "page", kind: "web_search", query: "osklen outlet", snippet: "Tênis Osklen com 70% off" } }]);
    // quem chama a busca geral cai no treg quando ele está configurado
    assert.equal((await webSearchRun("osklen outlet", f)).via, "treg");
  });
});

test("treg: a resposta é lida nas formas que o provedor devolve; sem cabeçalho de custo, o custo não é inventado", async () => {
  assert.deepEqual(tregRows({ organic: [{ link: "https://a.com", title: "A" }, { link: "https://b.com" }] }), { rows: [{ link: "https://a.com", title: "A" }, { link: "https://b.com" }], shape: "organic" });
  assert.equal(tregRows({ output: { organic: [{ link: "https://a.com" }] }, raw: { organic: [{ link: "https://a.com" }, { link: "https://b.com" }] } }).shape, "raw.organic", "fica com a lista mais completa");
  assert.equal(tregRows({ data: { web: { results: [{ url: "https://a.com" }] } } }).shape, "data.web.results");
  assert.deepEqual(tregRows({ output: { results: [] } }), { rows: [], shape: "" });
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const serper = (async () => res({ organic: [{ link: "https://x.com/p", title: "X", snippet: "s", imageUrl: "https://x.com/i.jpg" }, { link: "javascript:alert(1)" }] })) as unknown as typeof fetch;
    const r = await tregSearch("marca", serper);
    assert.equal(r.costUsd, null);
    assert.equal(r.found.length, 1, "endereço que não é http(s) fica de fora");
    assert.equal(r.found[0].imageUrl, "https://x.com/i.jpg");
    // lista vazia que o provedor devolveu é zero resultado de verdade
    assert.deepEqual((await tregSearch("marca", (async () => res({ output: { results: [] } })) as unknown as typeof fetch)).found, []);
  });
});

test("treg: falha nunca vira 'zero resultados'", async () => {
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const fails = async (r: Response, re: RegExp) => assert.rejects(() => tregSearch("marca", (async () => r) as unknown as typeof fetch), re);
    await fails(res({}, 401), /key was refused/);
    await fails(res({}, 402, { "x-treg-error-code": "insufficient_balance" }), /no balance or the call is above the cost cap \(insufficient_balance\)/);
    await fails(res({}, 429, { "x-treg-error-code": "tag_spend_cap_reached" }), /limit reached \(tag_spend_cap_reached\)/);
    await fails(res({}, 500), /HTTP 500/);
    await fails(res({ message: "ok" }), /format we could not read/);
    await assert.rejects(() => tregSearch("marca", (async () => { throw new Error("socket hang up"); }) as unknown as typeof fetch), /web search failed: socket hang up/);
    await assert.rejects(() => tregSearch("a", (async () => res({})) as unknown as typeof fetch), /empty search/);
  });
  await withEnv({ TREG_TOKEN: undefined }, async () => { await assert.rejects(() => tregSearch("marca"), /not configured \(TREG_TOKEN\)/); });
});
