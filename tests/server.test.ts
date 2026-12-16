import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { test } from "node:test";
import { decryptSecret, encryptSecret, maskSecret } from "../src/server/crypto";
import { backoffMs, classifyError, runSendBatch, TokenBucket, type SendRepo } from "../src/server/sending";
import { mapTemplateStatus, MetaApiError, WhatsAppCloudClient } from "../src/server/whatsapp/client";
import { isOptOut, mergeStatus, parseWebhook, serviceWindow, verifyChallenge, verifySignature } from "../src/server/whatsapp/webhook";
import type { DeliveryRecord } from "../src/domain/types";

const KEY = randomBytes(32).toString("base64");

test("secrets: AES-GCM round trip, tenant binding and tamper detection", () => {
  const env = encryptSecret("EAAG-token-123", "ws_a", KEY);
  assert.notEqual(env, encryptSecret("EAAG-token-123", "ws_a", KEY), "random IV");
  assert.equal(decryptSecret(env, "ws_a", KEY), "EAAG-token-123");
  assert.throws(() => decryptSecret(env, "ws_b", KEY), "ciphertext from another workspace must not decrypt");
  const parts = env.split(":");
  parts[3] = Buffer.from("tampered").toString("base64");
  assert.throws(() => decryptSecret(parts.join(":"), "ws_a", KEY));
  assert.throws(() => encryptSecret("x", "ws", Buffer.alloc(8).toString("base64")), /32 bytes/);
  assert.equal(maskSecret("EAAGabcdefgh1234"), "EAAG••••1234");
});

test("webhook: signature validation uses the raw body and constant-time compare", () => {
  const body = '{"object":"whatsapp_business_account"}';
  const sig = "sha256=" + createHmac("sha256", "app-secret").update(body).digest("hex");
  assert.ok(verifySignature(body, sig, "app-secret"));
  assert.ok(!verifySignature(body + " ", sig, "app-secret"));
  assert.ok(!verifySignature(body, sig, "other-secret"));
  assert.ok(!verifySignature(body, undefined, "app-secret"));
  assert.ok(!verifySignature(body, "sha256=abc", "app-secret"));
  const q = new URLSearchParams({ "hub.mode": "subscribe", "hub.verify_token": "tok", "hub.challenge": "42" });
  assert.equal(verifyChallenge(q, "tok"), "42");
  assert.equal(verifyChallenge(q, "wrong"), null);
});

test("webhook: parses messages, button replies, statuses and template updates", () => {
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA1",
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: "PN1" },
              contacts: [{ wa_id: "5548990001111", profile: { name: "Ana" } }],
              messages: [
                { from: "5548990001111", id: "wamid.IN1", timestamp: "1795720000", type: "text", text: { body: "Quero pedir!" } },
                { from: "5548990001111", id: "wamid.IN2", timestamp: "1795720060", type: "button", button: { text: "Parar promoções" } },
              ],
              statuses: [{ id: "wamid.OUT1", status: "delivered", timestamp: "1795719000", recipient_id: "5548990002222", pricing: { billable: true, category: "marketing" } }],
            },
          },
          { field: "message_template_status_update", value: { event: "APPROVED", message_template_name: "reativacao_cupom_15_v1" } },
        ],
      },
    ],
  };
  const ev = parseWebhook(payload);
  assert.equal(ev.length, 4);
  assert.deepEqual(ev[0], { type: "message", phoneNumberId: "PN1", from: "5548990001111", wamid: "wamid.IN1", at: new Date(1795720000 * 1000).toISOString(), text: "Quero pedir!", kind: "text", contactName: "Ana" });
  assert.ok(ev[1].type === "message" && isOptOut(ev[1].text));
  assert.ok(ev[2].type === "status" && ev[2].status === "delivered" && ev[2].billable === true);
  assert.ok(ev[3].type === "template_status" && ev[3].event === "APPROVED");
  assert.deepEqual(parseWebhook({ object: "page" }), []);
});

test("opt-out detection is explicit, not trigger-happy", () => {
  for (const t of ["SAIR", "parar", "Não quero mais receber essas mensagens", "me tira da lista", "Parar promoções", "stop"]) assert.ok(isOptOut(t), t);
  for (const t of ["Quero sair pra almoçar e pedir", "Pode parar o pedido de ontem e mandar outro?", "Qual o cardápio?"]) assert.ok(!isOptOut(t), t);
});

test("status merge never downgrades; 24h window", () => {
  assert.equal(mergeStatus("lida", "delivered"), "lida");
  assert.equal(mergeStatus("enviada", "read"), "lida");
  assert.equal(mergeStatus("enviada", "failed"), "falhou");
  assert.equal(mergeStatus("entregue", "failed"), "entregue");
  const now = new Date("2026-11-26T18:00:00Z");
  assert.ok(serviceWindow("2026-11-26T10:00:00Z", now).open);
  assert.ok(!serviceWindow("2026-11-25T17:00:00Z", now).open);
  assert.ok(!serviceWindow(undefined, now).open);
});

test("cloud client builds the template send request and maps errors", async () => {
  const calls: { url: string; init?: { body?: string; headers?: Record<string, string> } }[] = [];
  const ok = async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.X" }] }) };
  };
  const c = new WhatsAppCloudClient({ wabaId: "W", phoneNumberId: "PN", accessToken: "T", graphVersion: "v23.0" }, ok);
  const r = await c.sendTemplate({ toWaId: "5548990001111", templateName: "reativacao_cardapio_v1", language: "pt_BR", bodyParams: ["Ana", "Frango ao curry"] });
  assert.equal(r.wamid, "wamid.X");
  assert.equal(calls[0].url, "https://graph.facebook.com/v23.0/PN/messages");
  const body = JSON.parse(calls[0].init!.body!);
  assert.equal(body.type, "template");
  assert.deepEqual(body.template.components[0].parameters, [{ type: "text", text: "Ana" }, { type: "text", text: "Frango ao curry" }]);
  assert.equal(calls[0].init!.headers!.authorization, "Bearer T");
  const bad = new WhatsAppCloudClient({ wabaId: "W", phoneNumberId: "PN", accessToken: "T" }, async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "Rate", code: 130429 } }) }));
  await assert.rejects(bad.sendText("1", "x"), (e: unknown) => e instanceof MetaApiError && e.code === 130429);
  assert.equal(mapTemplateStatus("APPROVED"), "aprovado");
  assert.equal(mapTemplateStatus("PENDING"), "pendente");
});

test("error classification and backoff", () => {
  assert.ok(classifyError(new MetaApiError("x", 400, 130429)).retry);
  assert.ok(classifyError(new MetaApiError("x", 401, 190)).pauseWorkspace);
  assert.ok(classifyError(new MetaApiError("x", 400, 131050)).permanent);
  assert.ok(classifyError(new MetaApiError("x", 503)).retry);
  assert.ok(classifyError(new Error("ECONNRESET")).retry);
  assert.equal(backoffMs(1, () => 0), 1000);
  assert.ok(backoffMs(30, () => 1) <= 15 * 60_000);
  let t = 0;
  const b = new TokenBucket(2, 2, () => t);
  assert.equal(b.take(), 0);
  assert.equal(b.take(), 0);
  assert.equal(b.take(), 500);
  t = 1000;
  assert.equal(b.take(), 0);
});

// In-memory repo emulating the Postgres claim/lock semantics.
function memRepo(ids: string[], opts: { emergencyStop?: boolean; monthlyBudget?: number; ineligible?: string[] } = {}) {
  const rows = new Map<string, DeliveryRecord & { attempts: number; wamid?: string; retryAt?: string }>();
  for (const id of ids) rows.set(`cmp:${id}`, { idempotencyKey: `cmp:${id}`, campaignId: "cmp", customerId: id, status: "pendente", cost: 0.32, simulated: false, attempts: 0 });
  const audit: string[] = [];
  const repo: SendRepo = {
    async claimPending(_c, limit) { return [...rows.values()].filter((r) => r.status === "pendente").slice(0, limit).map((r) => ({ ...r })); },
    async markSent(k, wamid, at) { Object.assign(rows.get(k)!, { status: "enviada", wamid, sentAt: at }); },
    async markFailed(k, reason) { Object.assign(rows.get(k)!, { status: "falhou", failureReason: reason }); },
    async release(k, retryAt) { const r = rows.get(k)!; r.attempts++; r.retryAt = retryAt; },
    async isStillEligible(id) { return !(opts.ineligible ?? []).includes(id); },
    async workspaceState() { return { emergencyStop: !!opts.emergencyStop, campaignPaused: false, spentThisMonth: 0, monthlyBudget: opts.monthlyBudget ?? 1000 }; },
    async audit(e) { audit.push(e); },
  };
  return { repo, rows, audit };
}

test("sending worker: crash-safe and idempotent — nobody gets the message twice", async () => {
  const { repo, rows } = memRepo(["a", "b", "c", "d"]);
  const sentTo: string[] = [];
  let crashOn: string | undefined = "c";
  const transport = {
    async send(d: DeliveryRecord) {
      if (d.customerId === crashOn) { crashOn = undefined; throw new Error("ECONNRESET"); }
      sentTo.push(d.customerId);
      return { wamid: `wamid.${d.customerId}` };
    },
  };
  const r1 = await runSendBatch({ campaignId: "cmp", repo, transport, costPerMessage: 0.32, sleep: async () => {} });
  assert.deepEqual([r1.sent, r1.retried], [3, 1]);
  const r2 = await runSendBatch({ campaignId: "cmp", repo, transport, costPerMessage: 0.32, sleep: async () => {} });
  assert.equal(r2.sent, 1);
  const r3 = await runSendBatch({ campaignId: "cmp", repo, transport, costPerMessage: 0.32, sleep: async () => {} });
  assert.equal(r3.sent, 0);
  assert.deepEqual(sentTo.sort(), ["a", "b", "c", "d"]);
  assert.ok([...rows.values()].every((r) => r.wamid));
});

test("sending worker: emergency stop, budget, consent re-check and credential failure", async () => {
  const transport = { async send(d: DeliveryRecord) { return { wamid: d.customerId }; } };
  const stopped = memRepo(["a"], { emergencyStop: true });
  assert.equal((await runSendBatch({ campaignId: "cmp", repo: stopped.repo, transport, costPerMessage: 0.32 })).stoppedReason, "Parada de emergência ativa");
  const budget = memRepo(["a", "b", "c"], { monthlyBudget: 0.7 });
  const rb = await runSendBatch({ campaignId: "cmp", repo: budget.repo, transport, costPerMessage: 0.32 });
  assert.deepEqual([rb.sent, rb.stoppedReason], [2, "Orçamento mensal atingido"]);
  assert.ok(budget.audit.includes("envio_bloqueado_orcamento"));
  const consent = memRepo(["a", "b"], { ineligible: ["b"] });
  const rc = await runSendBatch({ campaignId: "cmp", repo: consent.repo, transport, costPerMessage: 0.32 });
  assert.deepEqual([rc.sent, rc.skipped], [1, 1]);
  assert.equal(consent.rows.get("cmp:b")!.status, "falhou");
  const cred = memRepo(["a", "b"]);
  const rcr = await runSendBatch({ campaignId: "cmp", repo: cred.repo, transport: { async send() { throw new MetaApiError("expired", 401, 190); } }, costPerMessage: 0.32 });
  assert.match(rcr.stoppedReason!, /Credencial/);
  assert.ok(cred.audit.includes("integracao_whatsapp_falhou"));
});

test("WhatsApp: photos are uploaded to Meta and sent by id; if upload fails, the link is used", async () => {
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2]);
  const sent: Record<string, unknown>[] = [];
  const graph = async (_u: string, i?: { body?: string }) => { sent.push(JSON.parse(i?.body ?? "{}")); return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.1" }] }) }; };
  const uploads: string[] = [];
  const raw = (async (u: RequestInfo | URL, i?: RequestInit) => {
    const url = String(u);
    if (url.endsWith("/PN/media")) { uploads.push(url); assert.ok(i?.body instanceof FormData); return new Response(JSON.stringify({ id: "MEDIA9" }), { status: 200 }); }
    if (url.includes("cdn.loja.com")) return new Response(JPEG as unknown as BodyInit, { status: 200, headers: { "content-type": "image/jpeg" } });
    return new Response("no", { status: 404 });
  }) as typeof fetch;
  const c = new WhatsAppCloudClient({ wabaId: "W", phoneNumberId: "PN", accessToken: "T" }, graph, raw);
  await c.sendImage("5521", "https://cdn.loja.com/a.jpg", "Prato");
  assert.deepEqual((sent[0] as { image: unknown }).image, { id: "MEDIA9", caption: "Prato" });
  await c.sendImage("5521", "https://cdn.loja.com/a.jpg");
  assert.equal(uploads.length, 1, "uploaded media is reused");
  await c.sendImage("5521", "https://outra.com/b.jpg");
  assert.deepEqual((sent[2] as { image: unknown }).image, { link: "https://outra.com/b.jpg" }, "falls back to the link");
});

test("fetchRemoteImage: reconhece a imagem pelos bytes quando o CDN manda tipo genérico", async () => {
  const { fetchRemoteImage, sniffImageType } = await import("../src/server/agents/providers");
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const mk = (type: string | null) => (async () => new Response(jpg, { status: 200, headers: type ? { "content-type": type } : {} })) as unknown as typeof fetch;
  assert.equal((await fetchRemoteImage("https://cdn.example.com/a", mk("application/octet-stream"))).type, "image/jpeg");
  assert.equal((await fetchRemoteImage("https://cdn.example.com/a", mk(null))).type, "image/jpeg");
  await assert.rejects(() => fetchRemoteImage("https://cdn.example.com/a", mk("text/html")));
  assert.equal(sniffImageType(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])), null);
});

test("carrossel da Meta: formato do pedido e proxy de foto só para o CDN da loja", async () => {
  let sent: any = null;
  const f = (async (_u: string, i?: RequestInit) => { sent = JSON.parse(String(i?.body)); return new Response(JSON.stringify({ messages: [{ id: "wamid.C" }] }), { status: 200 }); }) as unknown as typeof fetch;
  const c = new WhatsAppCloudClient({ phoneNumberId: "1", wabaId: "2", accessToken: "t" }, f as never);
  const r = await c.sendCarousel("5521999999999", "Opções 👇", [{ image: "https://x/a.jpg", body: "*A*\nR$ 1", buttonId: "add:F1", buttonTitle: "Quero este" }, { image: "https://x/b.jpg", body: "*B*", buttonId: "add:F2", buttonTitle: "Quero este" }]);
  assert.equal(r.wamid, "wamid.C");
  assert.equal(sent.interactive.type, "carousel");
  assert.deepEqual(sent.interactive.action.cards.map((k: any) => [k.card_index, k.header.image.link, k.action.buttons[0].quick_reply.id]), [[0, "https://x/a.jpg", "add:F1"], [1, "https://x/b.jpg", "add:F2"]]);

  process.env.SUPABASE_URL ||= "https://x.supabase.co"; process.env.SUPABASE_SERVICE_ROLE_KEY ||= "k";
  const { widgetHandler } = await import("../src/api/widget/[action]");
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const cdn = (async () => new Response(jpg, { status: 200, headers: { "content-type": "application/octet-stream" } })) as unknown as typeof fetch;
  const good = await widgetHandler(new Request("https://app.agentsbyforma.com/api/widget/photo?u=" + encodeURIComponent("https://cdn.awsli.com.br/300x300/a.jpg")), cdn);
  assert.equal(good.status, 200); assert.equal(good.headers.get("content-type"), "image/jpeg");
  const evil = await widgetHandler(new Request("https://app.agentsbyforma.com/api/widget/photo?u=" + encodeURIComponent("https://evil.example.com/a.jpg")), cdn);
  assert.equal(evil.status, 404);
});
