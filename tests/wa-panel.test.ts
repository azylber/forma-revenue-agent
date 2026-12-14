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

// Meta falsa por rota: lista de números, registro e inscrição do app.
function metaWorld(o: { numbers?: unknown[]; registerOk?: boolean; subscribeOk?: boolean; role?: string; listError?: boolean } = {}) {
  const base = world(o.role ?? "owner");
  const calls: { method: string; url: string; body: unknown }[] = [];
  const numbers = o.numbers ?? [{ id: "900000000000001", display_phone_number: "+55 21 99764-5409", verified_name: "Leve à Mesa", status: "PENDING" }];
  const f = (async (u: string | URL, init?: RequestInit) => {
    const url = String(u), method = init?.method ?? "GET";
    const res = (status: number, b: unknown) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
    if (url.startsWith("https://graph.facebook.com")) {
      calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
      assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${TOKEN}`);
      if (url.includes("/phone_numbers")) { assert.ok(!url.includes("fields="), "lista só com os campos padrão"); return o.listError ? res(400, { error: { message: "Invalid parameter", code: 100, error_subcode: 33, error_user_msg: "Sem permissão para esta conta do WhatsApp", fbtrace_id: "Abc123" } }) : res(200, { data: (numbers as { status?: string }[]).map(({ status: _s, ...n }) => n) }); }
      if (url.includes("?fields=status")) { const id = url.split("/").pop()!.split("?")[0]; const n = (numbers as { id: string; status?: string }[]).find((x) => x.id === id); return res(200, { id, status: n?.status }); }
      if (url.endsWith("/register")) return o.registerOk === false ? res(400, { error: { message: "Two-step verification PIN mismatch" } }) : res(200, { success: true });
      if (url.endsWith("/subscribed_apps")) return o.subscribeOk === false ? res(400, { error: { message: "Permissions error" } }) : res(200, { success: true });
      return res(404, { error: { message: "unexpected" } });
    }
    return base.f(u, init);
  }) as typeof fetch;
  return { f, writes: base.writes, calls };
}
const WABA = "1987437699332113";

test("conectar: acha o número pela conta, registra com o PIN, liga o app e guarda o token criptografado", async () => {
  const w = metaWorld();
  const r = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "123456" }), "connect", w.f);
  const j = await r.json() as Record<string, unknown>;
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.displayPhone, "+55 21 99764-5409");
  assert.equal(j.registered, true);
  assert.ok(!JSON.stringify(j).includes(TOKEN) && !JSON.stringify(j).includes("123456"));
  const reg = w.calls.find((x) => x.url.endsWith("/900000000000001/register"))!;
  assert.deepEqual(reg.body, { messaging_product: "whatsapp", pin: "123456" });
  assert.ok(w.calls.some((x) => x.method === "POST" && x.url.endsWith(`/${WABA}/subscribed_apps`)), "liga o app à conta");
  const integ = w.writes.find((x) => x.url.includes("/integrations"))!.body as { secret_ciphertext: string; status: string; config: Record<string, unknown> };
  assert.equal(integ.status, "conectado");
  assert.equal(integ.config.phone_number_id, "900000000000001");
  assert.equal(integ.config.waba_id, WABA);
  assert.ok(!JSON.stringify(integ).includes("123456"), "o PIN não é guardado");
  assert.ok(!JSON.stringify(integ.config).includes(TOKEN), "o token não vai para o config");
  assert.equal(decryptSecret(integ.secret_ciphertext, WS), TOKEN);
  assert.ok(w.writes.some((x) => x.url.includes("/wa_agent_settings") && (x.body as { mode: string }).mode === "off"), "começa desligado");
  assert.ok(w.writes.some((x) => x.url.includes("/audit_logs")));
});

test("conectar: sem PIN só passa se o número já está conectado; PIN recusado num número pendente não salva", async () => {
  const noPin = metaWorld();
  const r1 = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN }), "connect", noPin.f);
  assert.equal(r1.status, 400);
  assert.match(((await r1.json()) as { error: string }).error, /PIN/);
  assert.ok(!noPin.writes.some((x) => x.url.includes("/integrations")));

  const already = metaWorld({ numbers: [{ id: "900000000000001", display_phone_number: "+55 21 99764-5409", verified_name: "Leve à Mesa", status: "CONNECTED" }] });
  const r2 = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN }), "connect", already.f);
  assert.equal(r2.status, 200);
  assert.ok(!already.calls.some((x) => x.url.endsWith("/register")), "sem PIN não tenta registrar");
  assert.ok(already.calls.some((x) => x.url.endsWith("/subscribed_apps")));

  const badPin = metaWorld({ registerOk: false });
  const r3 = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "111111" }), "connect", badPin.f);
  assert.equal(r3.status, 400);
  assert.match(((await r3.json()) as { error: string }).error, /registrar o número/);
  assert.ok(!badPin.writes.some((x) => x.url.includes("/integrations")));

  const noSub = metaWorld({ subscribeOk: false });
  const r4 = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "123456" }), "connect", noSub.f);
  assert.equal(r4.status, 400);
  assert.match(((await r4.json()) as { error: string }).error, /ligar a conta ao app/);
  assert.ok(!noSub.writes.some((x) => x.url.includes("/integrations")));
});

test("conectar: conta com vários números pede o Phone Number ID; token recusado não salva; validações", async () => {
  const two = [{ id: "900000000000001", display_phone_number: "+55 21 99764-5409", verified_name: "A", status: "PENDING" }, { id: "900000000000002", display_phone_number: "+55 21 90000-0000", verified_name: "B", status: "PENDING" }];
  const many = metaWorld({ numbers: two });
  const r = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "123456" }), "connect", many.f);
  assert.equal(r.status, 400);
  assert.match(((await r.json()) as { error: string }).error, /900000000000002/);
  const pick = metaWorld({ numbers: two });
  const r2 = await panelPOST(req({ ws: WS, wabaId: WABA, phoneNumberId: "900000000000002", token: TOKEN, pin: "123456" }), "connect", pick.f);
  assert.equal(r2.status, 200);
  assert.ok(pick.calls.some((x) => x.url.endsWith("/900000000000002/register")));
  const wrong = metaWorld({ numbers: two });
  assert.equal((await panelPOST(req({ ws: WS, wabaId: WABA, phoneNumberId: "123456789", token: TOKEN, pin: "123456" }), "connect", wrong.f)).status, 400);

  const bad = metaWorld({ listError: true });
  const r3 = await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "123456" }), "connect", bad.f);
  assert.equal(r3.status, 400);
  const e3 = ((await r3.json()) as { error: string }).error;
  assert.match(e3, /Invalid parameter — Sem permissão para esta conta do WhatsApp — \(código 100, subcódigo 33\) — trace Abc123/);
  assert.ok(!e3.includes(TOKEN));
  assert.ok(!bad.writes.some((x) => x.url.includes("/integrations")));

  assert.equal((await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "123456" }), "connect", metaWorld({ role: "operator" }).f)).status, 403);
  assert.equal((await panelPOST(req({ ws: WS, wabaId: "abc", token: TOKEN, pin: "123456" }), "connect", metaWorld().f)).status, 400);
  assert.equal((await panelPOST(req({ ws: WS, wabaId: WABA, token: TOKEN, pin: "12a4" }), "connect", metaWorld().f)).status, 400);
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
