// Google Lens do Ivo pelo treg (Adriano, 28/12/2026): formato da chamada, leitura da resposta, custo medido e
// erros que nunca viram "zero resultados".
import { test } from "node:test";
import assert from "node:assert/strict";
import { lensReady, lensSearch, lensUnitUsd } from "../src/server/rights/lens";

const withEnv = async (vars: Record<string, string | undefined>, fn: () => Promise<void>) => {
  const old: Record<string, string | undefined> = {};
  for (const k of Object.keys(vars)) { old[k] = process.env[k]; if (vars[k] === undefined) delete process.env[k]; else process.env[k] = vars[k]; }
  try { await fn(); } finally { for (const k of Object.keys(old)) { if (old[k] === undefined) delete process.env[k]; else process.env[k] = old[k]; } }
};
const res = (body: unknown, status = 200, headers: Record<string, string> = {}) => ({ ok: status >= 200 && status < 300, status, headers: new Headers(headers), json: async () => body }) as unknown as Response;

test("lens: a chamada leva a chave, o teto de custo, a etiqueta da empresa e o endereço da imagem; resultado entra como 'semelhante'", async () => {
  await withEnv({ TREG_TOKEN: "segredo", LENS_USD_PER_IMAGE: undefined }, async () => {
    assert.equal(lensReady(), true); assert.equal(lensUnitUsd(), 0.003);
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url: String(url), init }; return res({ organic: [
      { title: "Tênis <b>Osklen</b>", source: "Loja X", link: "https://lojax.exemplo/p/1", imageUrl: "https://lojax.exemplo/i.jpg", thumbnailUrl: "https://t.exemplo/t.jpg" },
      { title: "sem endereço" }, { link: "ftp://x" } ] }, 200, { "x-treg-cost-micro": "3000" }); }) as unknown as typeof fetch;
    const r = await lensSearch("https://arquivos.exemplo/foto.jpg?token=abc", f, { tag: "73033b62-616f-4a97-a2cc-4e4a09358e80" });
    assert.equal(seen!.url, "https://treg.to/call/serper.google.serp.lens");
    const h = seen!.init.headers as Record<string, string>;
    assert.equal(h["X-Treg-Token"], "segredo"); assert.equal(h["X-Treg-Route-Max-Cost"], "0.02"); assert.equal(h["X-Treg-Meta"], "workspace=73033b62-616f-4a97-a2cc-4e4a09358e80");
    assert.deepEqual(JSON.parse(String(seen!.init.body)), { url: "https://arquivos.exemplo/foto.jpg?token=abc", gl: "br", hl: "pt-br" });
    assert.equal(r.costUsd, 0.003); assert.equal(r.shape, "organic");
    assert.deepEqual(r.found, [{ url: "https://lojax.exemplo/p/1", title: "Tênis Osklen", seller: "Loja X", imageUrl: "https://lojax.exemplo/i.jpg", raw: { match: "similar", kind: "lens", site: "Loja X" } }]);
    // resposta embrulhada pelo treg e sem cabeçalho de custo: lê igual e não inventa custo
    const w = await lensSearch("https://a.exemplo/f.png", (async () => res({ output: { organic: [{ link: "https://b.exemplo/p" }] } })) as unknown as typeof fetch);
    assert.equal(w.found.length, 1); assert.equal(w.costUsd, null); assert.equal(w.shape, "output.organic");
    // lista vazia devolvida pelo provedor é zero resultado de verdade
    assert.deepEqual((await lensSearch("https://a.exemplo/f.png", (async () => res({ searchParameters: {}, organic: [] })) as unknown as typeof fetch)).found, []);
  });
});

test("lens: falha nunca vira 'zero resultados'", async () => {
  await withEnv({ TREG_TOKEN: "t" }, async () => {
    const fails = async (r: Response, re: RegExp) => assert.rejects(() => lensSearch("https://a.exemplo/f.jpg", (async () => r) as unknown as typeof fetch), re);
    await fails(res({}, 401), /key was refused/);
    await fails(res({}, 402, { "x-treg-error-code": "insufficient_balance" }), /no balance or the call is above the cost cap \(insufficient_balance\)/);
    await fails(res({}, 429, { "x-treg-error-code": "platform_daily_cap_reached" }), /limit reached/);
    await fails(res({}, 400), /HTTP 400/);
    await fails(res({ message: "ok" }), /format we could not read/);
    await assert.rejects(() => lensSearch("http://a.exemplo/f.jpg"), /public https image address/);
    await assert.rejects(() => lensSearch("https://a.exemplo/f.jpg", (async () => { throw new Error("timeout"); }) as unknown as typeof fetch), /Google Lens failed: timeout/);
  });
  await withEnv({ TREG_TOKEN: undefined }, async () => { assert.equal(lensReady(), false); await assert.rejects(() => lensSearch("https://a.exemplo/f.jpg"), /not configured \(TREG_TOKEN\)/); });
});

test("lens na varredura: desligado não chama ninguém; ligado manda um link temporário da imagem, grava custo real e salva como Google Lens", async () => {
  const { runScan, DEFAULT_SETTINGS } = await import("../src/server/rights/scan");
  const inserted: Record<string, unknown>[] = []; const updates: Record<string, unknown>[] = []; const runs: Record<string, unknown>[] = []; const signed: [string, number][] = [];
  let downloads = 0; const calls: { url: string; body: string }[] = [];
  const db = {
    rpc: async () => [{ runs: 0, units: 0, run_limit: 100, spent_usd: 0, budget_usd: 30 }], one: async () => ({}),
    select: async () => [],
    insert: async (t: string, rows: unknown) => { const list = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[]; if (t === "rights_candidates") inserted.push(...list); if (t === "rights_discovery_runs") runs.push(...list); return t === "rights_discovery_runs" ? [{ id: "run1" }] : list.map((_, i) => ({ id: `c${i}` })); },
    update: async (_t: string, _w: string, patch: Record<string, unknown>) => { updates.push(patch); },
    download: async () => { downloads++; return { bytes: new Uint8Array([1]) }; },
    signedUrl: async (path: string, seconds: number) => { signed.push([path, seconds]); return "https://arquivos.exemplo/sign/x.jpg?token=t"; },
  } as never;
  const input = { provider: "google_lens" as const, trigger: "manual" as const, userId: null, assetImage: { id: "i", asset_id: "a", storage_path: "ws/rights/x.jpg" } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    if (String(url).startsWith("https://treg.to/")) { calls.push({ url: String(url), body: String(init.body) }); return res({ organic: [{ link: "https://copia.exemplo/p", title: "Cópia", source: "Copia", imageUrl: "https://copia.exemplo/i.jpg" }] }, 200, { "x-treg-cost-micro": "3000" }); }
    throw new Error("sem rede no teste");
  }) as never;
  try {
    await withEnv({ TREG_TOKEN: "t" }, async () => {
      await assert.rejects(() => runScan(db, "ws", { ...DEFAULT_SETTINGS, use_google_lens: false }, input), /Google Lens is turned off/);
      assert.equal(calls.length, 0, "desligado na marca: nenhuma chamada paga");
      const r = await runScan(db, "ws", { ...DEFAULT_SETTINGS, use_google_lens: true }, input);
      assert.deepEqual(signed, [["ws/rights/x.jpg", 900]], "link temporário de 15 minutos");
      assert.equal(downloads, 0, "o Lens abre a imagem pelo endereço");
      assert.equal(calls.length, 1); assert.equal(JSON.parse(calls[0].body).url, "https://arquivos.exemplo/sign/x.jpg?token=t");
      assert.equal(runs[0].provider, "google_lens"); assert.equal(runs[0].source_kind, "asset_image");
      assert.equal(inserted.length, 1);
      assert.equal(inserted[0].source, "google_lens"); assert.equal(inserted[0].match_type, "similar"); assert.equal(inserted[0].asset_image_id, "i"); assert.equal(inserted[0].image_url, "https://copia.exemplo/i.jpg");
      assert.equal(r.costUsd, 0.003); assert.equal(r.units, 1);
      const done = updates.find((u) => u.status === "done")!;
      assert.equal(done.cost_usd, 0.003); assert.equal(done.cost_measured, true);
    });
    await withEnv({ TREG_TOKEN: undefined }, async () => { await assert.rejects(() => runScan(db, "ws", { ...DEFAULT_SETTINGS, use_google_lens: true }, input), /turned off in scan settings or not configured/); });
  } finally { globalThis.fetch = realFetch; }
});

test("busca por endereço de imagem guarda a foto buscada como referência, e as outras buscas do mesmo clique apontam para ela", async () => {
  const { runScan, DEFAULT_SETTINGS } = await import("../src/server/rights/scan");
  const uploads: string[] = []; const updates: Record<string, unknown>[] = []; const runs: Record<string, unknown>[] = []; const inserted: Record<string, unknown>[] = [];
  const db = {
    rpc: async () => [{ runs: 0, units: 0, run_limit: 100, spent_usd: 0, budget_usd: 30 }], one: async () => ({}), select: async () => [],
    insert: async (t: string, rows: unknown) => { const list = (Array.isArray(rows) ? rows : [rows]) as Record<string, unknown>[]; if (t === "rights_discovery_runs") runs.push(...list); if (t === "rights_candidates") inserted.push(...list); return t === "rights_discovery_runs" ? [{ id: `run${runs.length}` }] : list.map((_, i) => ({ id: `c${i}` })); },
    update: async (_t: string, _w: string, patch: Record<string, unknown>) => { updates.push(patch); },
    upload: async (path: string) => { uploads.push(path); }, download: async () => ({ bytes: new Uint8Array([1]) }),
  } as never;
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    if (u.startsWith("https://fotos.exemplo/")) return new Response(png, { status: 200, headers: { "content-type": "image/png" } });
    if (u.includes("vision.googleapis.com")) return new Response(JSON.stringify({ responses: [{ webDetection: { pagesWithMatchingImages: [{ url: "https://copia.exemplo/p", fullMatchingImages: [{ url: "https://copia.exemplo/i.png" }] }], bestGuessLabels: [{ label: "short esportivo" }] } }] }), { status: 200 });
    if (u.startsWith("https://treg.to/")) return res({ shopping: [{ title: "Short", source: "Loja", link: "https://loja.exemplo/s", price: "R$ 99,00" }] });
    throw new Error("sem rede no teste");
  }) as never;
  try {
    await withEnv({ TREG_TOKEN: "t", GOOGLE_VISION_API_KEY: "k" }, async () => {
      const r = await runScan(db, "ws", DEFAULT_SETTINGS, { provider: "google_vision", trigger: "manual", userId: null, imageUrl: "https://fotos.exemplo/short.png" });
      assert.equal(uploads.length, 1); assert.match(uploads[0], /^ws\/rights\/ref-[0-9a-f]{32}\.png$/);
      assert.equal(r.refPath, uploads[0]);
      assert.equal((updates.find((u) => u.status === "done")!.summary as Record<string, unknown>).upload_path, uploads[0]);
      // a busca por palavras do mesmo clique aponta para a mesma foto, sem dizer que o achado é cópia dela
      updates.length = 0; inserted.length = 0;
      await runScan(db, "ws", { ...DEFAULT_SETTINGS, channels: ["google_shopping"] }, { provider: "google_shopping", trigger: "manual", userId: null, query: "marca short", refPath: uploads[0] });
      assert.equal((updates.find((u) => u.status === "done")!.summary as Record<string, unknown>).upload_path, uploads[0]);
      assert.equal(inserted[0].asset_image_id, null);
      // produto do catálogo: a busca por palavras guarda de qual imagem ela é, mas o achado não é ligado ao produto
      updates.length = 0; inserted.length = 0; runs.length = 0;
      await runScan(db, "ws", { ...DEFAULT_SETTINGS, channels: ["google_shopping"] }, { provider: "google_shopping", trigger: "manual", userId: null, query: "marca short 2", refAssetImage: { id: "img1", asset_id: "a1" } });
      assert.equal(runs[0].asset_image_id, "img1"); assert.equal(runs[0].asset_id, "a1");
      assert.equal(inserted[0].asset_image_id, null); assert.equal(inserted[0].asset_id, null);
    });
  } finally { globalThis.fetch = realFetch; }
});
