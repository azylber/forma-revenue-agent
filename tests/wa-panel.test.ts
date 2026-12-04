import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { panelPOST } from "../src/server/wa-panel";
import { decryptSecret } from "../src/server/crypto";

const WS = "aaaaaaaa-0000-0000-0000-000000000001";
const CONV = "f0000000-0000-0000-0000-0000000000a1";
process.env.SUPABASE_URL = "https://db.test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
process.env.CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64");

function world(role = "owner", meta: { ok: boolean; body: unknown } = { ok: true, body: { display_phone_number: "+55 21 99764-5409", verified_name: "Leve à Mesa" } }) {
  const writes: { method: string; url: string; body: unknown }[] = [];
  const f = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u), method = init?.method ?? "GET";
    const res = (status: number, b: unknown) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (url.endsWith("/auth/v1/user")) return res(200, { id: "user-1" });
    if (url.includes("/rpc/agent_access")) return res(200, role);
    if (url.startsWith("https://graph.facebook.com")) return res(meta.ok ? 200 : 400, meta.body);
    if (method !== "GET") { writes.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null }); return res(201, []); }
    if (url.includes("/wa_conversations")) return res(200, [{ id: CONV, wa_id: "5521999990000", last_inbound_at: new Date(Date.now() - 30 * 3_600_000).toISOString(), status: "human" }]);
    return res(200, []);
  }) as typeof fetch;
  return { f, writes };
}
const req = (body: unknown) => new Request("https://app.test/api/whatsapp/x", { method: "POST", headers: { authorization: "Bearer t", "content-type": "application/json" }, body: JSON.stringify(body) });
const TOKEN = "EAA" + "x".repeat(60);

test("conectar: testa na Meta, guarda o token criptografado e não devolve o token", async () => {
  const w = world();
  const r = await panelPOST(req({ ws: WS, phoneNumberId: "1434990769705482", wabaId: "1657558879431994", token: TOKEN }), "connect", w.f);
  const j = await r.json() as Record<string, unknown>;
  assert.equal(r.status, 200);
  assert.equal(j.displayPhone, "+55 21 99764-5409");
  assert.ok(!JSON.stringify(j).includes(TOKEN));
  const integ = w.writes.find((x) => x.url.includes("/integrations"))!.body as { secret_ciphertext: string; status: string; config: Record<string, unknown> };
  assert.equal(integ.status, "conectado");
  assert.ok(!JSON.stringify(integ.config).includes(TOKEN), "o token não vai para o config");
  assert.equal(decryptSecret(integ.secret_ciphertext, WS), TOKEN);
  assert.ok(w.writes.some((x) => x.url.includes("/wa_agent_settings") && (x.body as { mode: string }).mode === "off"), "começa desligado");
  assert.ok(w.writes.some((x) => x.url.includes("/audit_logs")));
});

test("conectar: token recusado pela Meta não é salvo; operador não conecta", async () => {
  const bad = world("owner", { ok: false, body: { error: { message: "Invalid OAuth access token", code: 190 } } });
  const r = await panelPOST(req({ ws: WS, phoneNumberId: "1434990769705482", wabaId: "1657558879431994", token: TOKEN }), "connect", bad.f);
  assert.equal(r.status, 400);
  assert.match(((await r.json()) as { error: string }).error, /Invalid OAuth/);
  assert.ok(!bad.writes.some((x) => x.url.includes("/integrations")));
  const op = world("operator");
  assert.equal((await panelPOST(req({ ws: WS, phoneNumberId: "1", wabaId: "2", token: TOKEN }), "connect", op.f)).status, 403);
  assert.equal((await panelPOST(req({ ws: WS, phoneNumberId: "abc", wabaId: "2", token: TOKEN }), "connect", world().f)).status, 400);
});

test("modo: números de teste válidos e obrigatórios no modo teste", async () => {
  assert.equal((await panelPOST(req({ ws: WS, mode: "test", testNumbers: [] }), "settings", world().f)).status, 400);
  assert.equal((await panelPOST(req({ ws: WS, mode: "test", testNumbers: ["123"] }), "settings", world().f)).status, 400);
  assert.equal((await panelPOST(req({ ws: WS, mode: "sempre" }), "settings", world().f)).status, 400);
  assert.equal((await panelPOST(req({ ws: WS, mode: "test", testNumbers: ["(21) 99999-0000"] }), "settings", world().f)).status, 400, "sem WhatsApp conectado não liga");
  assert.equal((await panelPOST(req({ ws: WS, mode: "off" }), "settings", world("viewer").f)).status, 403);
});

test("aviso para quem atende: número válido e modelo criado na Meta com o token guardado", async () => {
  assert.equal((await panelPOST(req({ ws: WS, mode: "off", teamPhone: "123" }), "settings", world().f)).status, 400);
  const w = world("owner", { ok: true, body: { id: "tpl1", status: "PENDING" } });
  // integração conectada com o token criptografado
  const { encryptSecret } = await import("../src/server/crypto");
  const enc = encryptSecret(TOKEN, WS);
  const f = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u);
    if (url.includes("/integrations") && (init?.method ?? "GET") === "GET") return new Response(JSON.stringify([{ status: "conectado", config: { phone_number_id: "1434990769705482", waba_id: "1657558879431994", verified_name: "Leve à Mesa" }, secret_ciphertext: enc }]), { status: 200 });
    if (url.includes("graph.facebook.com")) { assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${TOKEN}`); const b = JSON.parse(String(init?.body)); assert.equal(b.category, "UTILITY"); assert.match(b.components[0].text, /^Leve à Mesa: .*\{\{1\}\}.*painel da Forma\.$/); }
    return w.f(u, init);
  }) as typeof fetch;
  const r = await panelPOST(req({ ws: WS }), "team-template", f);
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as { status: string }).status, "pendente");
  assert.ok(w.writes.some((x) => x.url.includes("/wa_agent_settings") && (x.body as { team_template: string }).team_template === "aviso_atendimento_forma"));
  assert.equal((await panelPOST(req({ ws: WS }), "team-template", world("operator").f)).status, 403);
});

test("resposta da equipe fora da janela de 24h é bloqueada", async () => {
  const r = await panelPOST(req({ ws: WS, conv: CONV, text: "Oi!" }), "reply", world("operator").f);
  assert.equal(r.status, 409);
  assert.equal((await panelPOST(req({ ws: WS, conv: CONV, text: "Oi!" }), "reply", world("viewer").f)).status, 403);
});
