import assert from "node:assert/strict";
import { test } from "node:test";
import { Api, emailFromJwt, fromDb, sessionFromUrlHash, toImportRow } from "../src/real/supabase";

const jwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;

test("real: reads the session from the sign-in link, or its error", () => {
  const s = sessionFromUrlHash(`#access_token=${jwt({ email: "a@b.com" })}&refresh_token=r1&expires_in=3600&type=magiclink`, 1000);
  assert.ok(s && !("error" in s));
  assert.equal(s.refreshToken, "r1");
  assert.equal(s.expiresAt, 1000 + 3_600_000);
  assert.equal(s.email, "a@b.com");
  const e = sessionFromUrlHash("#error=access_denied&error_description=Email+link+is+invalid+or+has+expired");
  assert.deepEqual(e, { error: "Email link is invalid or has expired" });
  assert.equal(sessionFromUrlHash("#/clientes"), null);
  assert.equal(emailFromJwt("garbage"), undefined);
});

test("real: import rows carry only mapped fields; db rows map back to customers", () => {
  const row = toImportRow({ id: "x", name: "Maria", phone: "+5521999990001", consent: "opt_in", consentSource: "checkout_site", tags: ["vip"], createdAt: "2026-11-27",
    importedStats: { lastPurchase: "2026-11-01", totalPurchases: 3, lifetimeSpend: 210 } });
  assert.deepEqual(Object.keys(row).sort(), ["consent", "consent_source", "name", "phone", "stats", "tags"]);
  const c = fromDb({ id: "1", name: "Maria", phone_e164: "+5521999990001", consent: "opt_out", consent_source: "algo-estranho", consent_at: null, opt_out_at: "2026-11-02", tags: [], imported_stats: null, created_at: "2026-11-27" });
  assert.equal(c.consentSource, "desconhecida");
  assert.equal(c.optOutAt, "2026-11-02");
  assert.equal(c.importedStats, undefined);
});

test("real: customer reads are scoped to the workspace and paginated; import goes in chunks of 500", async () => {
  const calls: { url: string; headers: Record<string, string>; body?: string }[] = [];
  const orig = globalThis.fetch;
  let page = 0;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: init.body as string | undefined });
    if (url.includes("/rest/v1/customers")) {
      const n = page++ === 0 ? 1000 : 3;
      return new Response(JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: `${page}-${i}`, name: "N", phone_e164: "+5521999990001", consent: "unknown", consent_source: null, consent_at: null, opt_out_at: null, tags: [], imported_stats: null, created_at: "2026-11-27" }))));
    }
    return new Response(JSON.stringify({ inserted: 1, updated: 2, skipped: 0 }));
  }) as typeof fetch;
  try {
    const api = new Api({ accessToken: "tok", refreshToken: "r", expiresAt: Date.now() + 3_600_000 }, () => {});
    const list = await api.customers("ws-1");
    assert.equal(list.length, 1003);
    assert.ok(calls.every((c) => c.url.includes("workspace_id=eq.ws-1") && c.headers.authorization === "Bearer tok"));
    assert.deepEqual(calls.map((c) => c.headers.range), ["0-999", "1000-1999"]);
    calls.length = 0;
    const people = Array.from({ length: 1200 }, (_, i) => ({ id: `${i}`, name: "N", phone: "+5521999990001", consent: "unknown" as const, consentSource: "importacao" as const, tags: [], createdAt: "x" }));
    const r = await api.importCustomers("ws-1", people);
    assert.equal(calls.length, 3);
    assert.deepEqual(calls.map((c) => JSON.parse(c.body!).p_rows.length), [500, 500, 200]);
    assert.ok(calls.every((c) => c.url.endsWith("/rest/v1/rpc/import_customers") && JSON.parse(c.body!).p_ws === "ws-1"));
    assert.deepEqual(r, { inserted: 3, updated: 6, skipped: 0 });
  } finally {
    globalThis.fetch = orig;
  }
});

import { autoMapOrderColumns, buildOrdersImport } from "../src/domain/orders-import";

test("orders import: maps the Consumer sales report, links by name, skips cancelled/ambiguous/unknown", () => {
  const header = ["Código", "Data Abertura", "Status", "Colaborador", "Cliente", "Tipo", "Data Fechamento", "Origem", "Total", "Total Recebido", "Abrir"];
  const map = autoMapOrderColumns(header);
  assert.deepEqual(map, ["codigo", "data", "status", "ignorar", "cliente", "tipo", "ignorar", "origem", "total", "total_recebido", "ignorar"]);
  const cust = (id: string, name: string) => ({ id, name, phone: "+5521999990001", consent: "unknown" as const, consentSource: "importacao" as const, tags: [], createdAt: "x" });
  const customers = [cust("a", "Maria Silva"), cust("b", "João Souza"), cust("c", "Ana Lima"), cust("d", "ana  lima")];
  const rows = [header,
    ["101", "27/11/2026 14:33", "Finalizado", "x", "MARIA SILVA", "Entrega", "", "Site", "R$ 120,00", "R$ 110,00", "abrir"],
    ["102", "26/11/2026", "Cancelado", "x", "João Souza", "", "", "", "50,00", "0", ""],
    ["103", "25/11/2026", "Finalizado", "x", "Ana Lima", "", "", "", "40,00", "", ""],
    ["104", "24/11/2026", "Finalizado", "x", "Pedro Novo", "", "", "", "35,00", "", ""],
    ["101", "27/11/2026", "Finalizado", "x", "Maria Silva", "", "", "", "120,00", "", ""],
    ["105", "data ruim", "Finalizado", "x", "João Souza", "", "", "", "10,00", "", ""],
    ["106", "01/10/2026", "Finalizado", "x", "joão souza", "Retirada", "", "WhatsApp", "60", "", ""],
  ];
  const p = buildOrdersImport(rows, map, customers);
  assert.deepEqual(p.rows.map((r) => [r.externalId, r.customerId, r.orderedAt, r.total]), [["101", "a", "2026-11-27", 110], ["106", "b", "2026-10-01", 60]]);
  assert.deepEqual(p.cancelled, ["102"]);
  assert.deepEqual(p.ambiguous, [{ name: "Ana Lima", orders: 1 }]);
  assert.deepEqual(p.unmatched, [{ name: "Pedro Novo", orders: 1, total: 35 }]);
  assert.equal(p.duplicates, 1);
  assert.equal(p.invalid.length, 1);
  assert.equal(p.matchedCustomers, 2);
  assert.equal(p.matchedRevenue, 170);
  assert.equal(p.rows[1].channel, "WhatsApp");
});
