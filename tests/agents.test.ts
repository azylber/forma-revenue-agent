// Rights + Contract Intelligence server logic with every external service mocked.
import { strict as assert } from "node:assert";
import { afterEach, beforeEach, test } from "node:test";
import { assemble, parseTranscript } from "../src/server/agents/claude";
import { fetchRemoteImage, searchMercadoLivre, visionWebDetection } from "../src/server/agents/providers";
import { splitPlainText } from "../src/api/ci/extract";
import { compareDocs, serialize } from "../src/ci";
import { CONTRACT_V1, CONTRACT_V2 } from "./fixtures/ci_samples";

const WS = "aaaaaaaa-0000-0000-0000-000000000001";
type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];
const realFetch = globalThis.fetch;
const saved = { ...process.env };
function mockFetch(routes: [RegExp, (c: Call) => Response | Promise<Response>][]) {
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const c = { url: String(url), init }; calls.push(c);
    const r = routes.find(([re]) => re.test(c.url));
    if (!r) throw new Error(`unexpected fetch ${c.url}`);
    return r[1](c);
  }) as typeof fetch;
}
const J = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json" } });
beforeEach(() => { calls = []; Object.assign(process.env, { SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "service", SUPABASE_PUBLISHABLE_KEY: "pub" }); });
afterEach(() => { globalThis.fetch = realFetch; for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });

test("PDF transcription parsing keeps only requested pages and the total", () => {
  const t = "TOTAL_PAGES: 3\n=== PAGE 1 ===\n1. Parties\n1.1. A and B.\n=== PAGE 2 ===\n[blank]\n=== PAGE 3 ===\n2. Fees";
  const r = parseTranscript(t, 2, 3);
  assert.equal(r.total, 3);
  assert.deepEqual(r.pages.map((p) => p.page), [2, 3]);
  assert.throws(() => parseTranscript("Sorry, I can't.", 1, 8));
});

test("citations map Claude block indexes to page numbers and are numbered once", () => {
  const docs = [{ documentId: "d1", title: "Original", pages: [{ page: 4, text: "x" }, { page: 5, text: "y" }] }];
  const r = assemble([
    { type: "text", text: "Payment moved to 60 days", citations: [{ type: "content_block_location", cited_text: "within 60 days", document_index: 0, start_block_index: 1, end_block_index: 2 }] },
    { type: "text", text: " and again", citations: [{ type: "content_block_location", cited_text: "within 60 days", document_index: 0, start_block_index: 1, end_block_index: 2 }] },
  ], docs);
  assert.equal(r.citations.length, 1);
  assert.equal(r.citations[0].page, 5);
  assert.match(r.text, /60 days \[1\] and again \[1\]/);
});

test("plain-text contracts are split on page markers without AI", () => {
  const pages = splitPlainText("intro\n[page 2]\n1. Parties\n[page 3]\n2. Fees");
  assert.deepEqual(pages.map((p) => p.page), [1, 2, 3]);
  assert.match(pages[1].text, /Parties/);
});

test("deterministic comparison finds the sample's key changes and serializes without cycles", () => {
  const r = serialize(compareDocs(CONTRACT_V1, CONTRACT_V2, { side: "supplier" }));
  const titles = r.findings.map((f) => f.title);
  assert.ok(titles.some((t) => /Payment term/.test(t)), titles.join(" | "));
  assert.ok(titles.some((t) => /Warranty removed/.test(t)), titles.join(" | "));
  assert.doesNotThrow(() => JSON.stringify(r));
  assert.ok(r.findings.every((f) => !("pair" in f)));
});

test("Mercado Livre uses the official API with an app token", async () => {
  Object.assign(process.env, { ML_CLIENT_ID: "id", ML_CLIENT_SECRET: "secret" });
  mockFetch([
    [/oauth\/token/, () => J({ access_token: "tok", expires_in: 21600 })],
    [/sites\/MLB\/search/, () => J({ results: [{ id: "MLB1", title: "Bolsa", price: 99.9, currency_id: "BRL", permalink: "https://produto.mercadolivre.com.br/MLB-1", thumbnail: "http://http2.mlstatic.com/D_1-I.jpg", seller: { id: 7 } }] })],
  ]);
  const r = await searchMercadoLivre("bolsa verão");
  assert.equal(r.length, 1);
  assert.equal(r[0].imageUrl, "https://http2.mlstatic.com/D_1-O.jpg");
  assert.equal(new Headers(calls[1].init?.headers).get("authorization"), "Bearer tok");
  assert.match(calls[1].url, /q=bolsa%20ver%C3%A3o/);
});

test("Google Vision web detection returns pages with matching images", async () => {
  process.env.GOOGLE_VISION_API_KEY = "k";
  mockFetch([[/vision\.googleapis\.com/, () => J({ responses: [{ webDetection: { pagesWithMatchingImages: [
    { url: "https://shop.test/p/1", pageTitle: "<b>Bolsa</b> copy", fullMatchingImages: [{ url: "https://shop.test/i/1.jpg" }] },
    { url: "javascript:alert(1)" }] } }] })]]);
  const r = await visionWebDetection(new Uint8Array([1, 2, 3]));
  assert.equal(r.length, 1);
  assert.equal(r[0].title, "Bolsa copy");
  assert.equal(r[0].raw.match, "full");
});

test("providers are off without credentials", async () => {
  delete process.env.GOOGLE_VISION_API_KEY; delete process.env.ML_CLIENT_ID;
  await assert.rejects(() => visionWebDetection(new Uint8Array([1])), /not configured/);
  await assert.rejects(() => searchMercadoLivre("x y"), /not configured/);
});

test("remote image fetch refuses private hosts, http and non-images", async () => {
  for (const u of ["http://shop.test/a.jpg", "https://127.0.0.1/a.jpg", "https://localhost/a.jpg", "https://10.0.0.2/x.png", "https://metadata.google.internal/x"]) {
    await assert.rejects(() => fetchRemoteImage(u), /not allowed/, u);
  }
  mockFetch([[/shop\.test/, () => new Response("<html>", { headers: { "content-type": "text/html" } })]]);
  await assert.rejects(() => fetchRemoteImage("https://shop.test/a.jpg"), /not a supported image/);
});

test("API: discovery is rejected when the agent is not enabled (database says no)", async () => {
  mockFetch([
    [/auth\/v1\/user/, () => J({ id: "u1" })],
    [/rpc\/agent_access/, () => J({ message: "agent not enabled for this workspace" }, 400)],
  ]);
  const { POST } = await import("../src/api/rights/discover");
  const res = await POST(new Request("https://app.test/api/rights/discover", { method: "POST", headers: { authorization: "Bearer user" }, body: JSON.stringify({ workspaceId: WS, provider: "mercadolivre", query: "bolsa" }) }));
  assert.equal(res.status, 403);
  assert.ok(!calls.some((c) => /mercadolibre/.test(c.url)), "provider never called");
});

test("API: viewers cannot start discovery; no token is 401", async () => {
  mockFetch([[/auth\/v1\/user/, () => J({ id: "u1" })], [/rpc\/agent_access/, () => J("viewer")]]);
  const { POST } = await import("../src/api/rights/discover");
  const r1 = await POST(new Request("https://app.test/x", { method: "POST", headers: { authorization: "Bearer user" }, body: JSON.stringify({ workspaceId: WS, provider: "mercadolivre", query: "bolsa" }) }));
  assert.equal(r1.status, 403);
  const r2 = await POST(new Request("https://app.test/x", { method: "POST", body: JSON.stringify({ workspaceId: WS, provider: "mercadolivre" }) }));
  assert.equal(r2.status, 401);
});

test("API: discovery stores candidates with the service role and records usage, within budget", async () => {
  Object.assign(process.env, { ML_CLIENT_ID: "id", ML_CLIENT_SECRET: "secret" });
  const inserted: Record<string, unknown[]> = {};
  mockFetch([
    [/auth\/v1\/user/, () => J({ id: "u1" })],
    [/rpc\/agent_access/, () => J("owner")],
    [/organization_agents\?/, () => J([{ limits: { monthly_discovery_runs: 5 } }])],
    [/rights_discovery_runs\?workspace_id/, () => J([])],
    [/oauth\/token/, () => J({ access_token: "tok", expires_in: 21600 })],
    [/sites\/MLB\/search/, () => J({ results: [{ id: "MLB1", title: "Bolsa", price: 10, currency_id: "BRL", permalink: "https://produto.mercadolivre.com.br/MLB-1" }] })],
    [/rest\/v1\/(rights_discovery_runs|rights_candidates|usage_events)/, (c) => {
      const t = /rest\/v1\/(\w+)/.exec(c.url)![1];
      if (c.init?.method === "PATCH") return new Response(null, { status: 204 });
      if (!c.init?.method || c.init.method === "GET") return J(t === "rights_candidates" ? [{ url: "https://produto.mercadolivre.com.br/MLB-0" }] : []);
      assert.ok(!c.url.includes("on_conflict"), "no ON CONFLICT against a partial unique index");
      (inserted[t] ??= []).push(JSON.parse(String(c.init?.body)));
      assert.equal(new Headers(c.init?.headers).get("authorization"), "Bearer service");
      return J([{ id: "11111111-1111-1111-1111-111111111111" }], 201);
    }],
  ]);
  const { POST } = await import("../src/api/rights/discover");
  const res = await POST(new Request("https://app.test/x", { method: "POST", headers: { authorization: "Bearer user" }, body: JSON.stringify({ workspaceId: WS, provider: "mercadolivre", query: "bolsa" }) }));
  assert.equal(res.status, 200, await res.clone().text());
  const cand = (inserted.rights_candidates[0] as Record<string, unknown>[])[0];
  assert.equal(cand.source, "mercadolivre");
  assert.equal(cand.workspace_id, WS);
  assert.ok(inserted.usage_events.length === 1);
});

test("API: discovery refuses when the monthly limit is used up", async () => {
  Object.assign(process.env, { ML_CLIENT_ID: "id", ML_CLIENT_SECRET: "secret" });
  mockFetch([
    [/auth\/v1\/user/, () => J({ id: "u1" })], [/rpc\/agent_access/, () => J("owner")],
    [/organization_agents\?/, () => J([{ limits: { monthly_discovery_runs: 1 } }])],
    [/rights_discovery_runs\?workspace_id/, () => J([{ id: "r1" }])],
  ]);
  const { POST } = await import("../src/api/rights/discover");
  const res = await POST(new Request("https://app.test/x", { method: "POST", headers: { authorization: "Bearer user" }, body: JSON.stringify({ workspaceId: WS, provider: "mercadolivre", query: "bolsa" }) }));
  assert.equal(res.status, 429);
});

test("API: questions answer only with configured AI and store citations", async () => {
  process.env.ANTHROPIC_API_KEY = "sk-test";
  let sentToClaude: Record<string, unknown> | null = null;
  const stored: unknown[] = [];
  mockFetch([
    [/auth\/v1\/user/, () => J({ id: "u1" })], [/rpc\/agent_access/, () => J("operator")],
    [/organization_agents\?/, () => J([{ limits: {} }])],
    [/usage_events\?workspace_id/, () => J([])],
    [/ci_documents\?id=eq/, () => J([{ id: "d1", title: "Contrato", extraction_status: "done" }])],
    [/ci_pages\?document_id/, () => J([{ page: 1, text: "4.1. Pay within 60 days." }])],
    [/api\.anthropic\.com/, (c) => { sentToClaude = JSON.parse(String(c.init?.body)); return J({ stop_reason: "end_turn", usage: { input_tokens: 100, output_tokens: 20 }, content: [{ type: "text", text: "60 days", citations: [{ type: "content_block_location", cited_text: "Pay within 60 days.", document_index: 0, start_block_index: 0, end_block_index: 1 }] }] }); }],
    [/rest\/v1\/(ci_questions|usage_events)/, (c) => { stored.push(JSON.parse(String(c.init?.body))); return J([{ id: "q1" }], 201); }],
  ]);
  const { POST } = await import("../src/api/ci/ask");
  const res = await POST(new Request("https://app.test/x", { method: "POST", headers: { authorization: "Bearer user" }, body: JSON.stringify({ workspaceId: WS, documentIds: ["dddddddd-0000-0000-0000-000000000001"], question: "Qual o prazo de pagamento?" }) }));
  assert.equal(res.status, 200, await res.clone().text());
  const out = (await res.json()) as { answer: string; citations: { page: number }[] };
  assert.equal(out.citations[0].page, 1);
  const doc = (sentToClaude!.messages as { content: Record<string, unknown>[] }[])[0].content[0];
  assert.deepEqual(doc.citations, { enabled: true });
  assert.equal(stored.length, 2);
});

test("Portuguese contracts: sections, durations in dias and payment changes are detected", () => {
  const v1 = "# Contrato\n[page 1]\n4. Pagamento\n4.1. O Contratante pagará em até 30 (trinta) dias da emissão da nota.\n5. Garantia\n5.1. Garantia de 12 meses.";
  const v2 = "# Contrato\n[page 1]\n4. Pagamento\n4.1. O Contratante pagará em até 60 (sessenta) dias da emissão da nota.";
  const r = serialize(compareDocs(v1, v2, { side: "supplier" }));
  assert.ok(r.findings.some((f) => /Payment term extended/.test(f.title) && /30 to 60 dias/.test(f.what)), JSON.stringify(r.findings.map((f) => f.what)));
  assert.ok(r.findings.some((f) => f.kind === "removed"));
});

test("Portuguese obligations ('deverá', 'obriga-se') are flagged as new obligations", () => {
  const v1 = "[page 1]\n2. Níveis de Serviço\n2.1. Atendimento em dias úteis.";
  const v2 = "[page 1]\n2. Níveis de Serviço\n2.1. Atendimento em dias úteis.\n2.2. A Contratada deverá manter equipe de plantão 24 horas.";
  const r = serialize(compareDocs(v1, v2, { side: "supplier" }));
  assert.ok(r.findings.some((f) => f.title === "New obligation added"), JSON.stringify(r.findings.map((f) => f.title)));
});

test("citations point at the clause: pages are split into clause blocks", async () => {
  const { toBlocks } = await import("../src/server/agents/claude");
  const b = toBlocks([{ page: 2, text: "4. Pagamento\n4.1. Pagar em 60 dias.\n4.2. Notas no primeiro dia útil.\n5. Pessoal\n5.1. Responsável pelos empregados." }, { page: 3, text: "" }]);
  assert.deepEqual(b.map((x) => x.page), [2, 2, 2, 2, 2, 3]);
  assert.equal(b[1].text, "4.1. Pagar em 60 dias.");
  const r = assemble([{ type: "text", text: "60 dias", citations: [{ type: "content_block_location", cited_text: "4.1. Pagar em 60 dias.", document_index: 0, start_block_index: 1, end_block_index: 2 }] }],
    [{ documentId: "d", title: "v2", pages: [{ page: 2, text: "4. Pagamento\n4.1. Pagar em 60 dias." }] }]);
  assert.equal(r.citations[0].page, 2);
});

test("signature lines do not create findings (scanned copies often lose them)", () => {
  const a = "[page 1]\n11. Foro\n11.1. Fica eleito o foro de Florianópolis/SC.\n_______________ _______________\nContratante Contratada";
  const b = "[page 1]\n11. Foro\n11.1. Fica eleito o foro de Florianópolis/SC.\nContratante Contratada";
  const r = serialize(compareDocs(a, b));
  assert.equal(r.findings.length, 0, JSON.stringify(r.findings.map((f) => f.title)));
});
