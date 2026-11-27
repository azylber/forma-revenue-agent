import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { eventKey, handleEvent, handleVerify, supabaseStore, toStored, type StoredEvent } from "../src/server/whatsapp/route";
import { parseWebhook } from "../src/server/whatsapp/webhook";

const SECRET = "app-secret-test";
const env = { WHATSAPP_VERIFY_TOKEN: "verify-me", META_APP_SECRET: SECRET };
const sign = (body: string) => `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;

const payload = {
  object: "whatsapp_business_account",
  entry: [{
    id: "WABA1",
    changes: [{
      field: "messages",
      value: {
        metadata: { phone_number_id: "PN1" },
        contacts: [{ wa_id: "5521965652329", profile: { name: "Ana" } }],
        messages: [{ from: "5521965652329", id: "wamid.IN1", timestamp: "1795800000", type: "text", text: { body: "Parar" } }],
        statuses: [{ id: "wamid.OUT1", status: "delivered", timestamp: "1795800001", recipient_id: "5521965652329" }],
      },
    }],
  }],
};

const post = (body: string, sig?: string) =>
  new Request("https://x.test/api/whatsapp/webhook", { method: "POST", body, headers: sig ? { "x-hub-signature-256": sig } : {} });

test("route: GET handshake returns the challenge only with the right token", () => {
  const ok = handleVerify(new Request("https://x.test/api?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=123"), env);
  assert.equal(ok.status, 200);
  const bad = handleVerify(new Request("https://x.test/api?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=123"), env);
  assert.equal(bad.status, 403);
  assert.equal(handleVerify(new Request("https://x.test/api"), {}).status, 503);
});

test("route: POST rejects missing or forged signatures and never stores them", async () => {
  const body = JSON.stringify(payload);
  let stored = 0;
  const store = async (rows: StoredEvent[]) => { stored += rows.length; };
  assert.equal((await handleEvent(post(body), env, store)).status, 401);
  assert.equal((await handleEvent(post(body, sign(body + " ")), env, store)).status, 401);
  assert.equal((await handleEvent(post(body, sign(body)), { WHATSAPP_VERIFY_TOKEN: "x" }, store)).status, 503);
  assert.equal(stored, 0);
});

test("route: valid POST stores deduped events and flags opt-outs", async () => {
  const body = JSON.stringify(payload);
  const seen: StoredEvent[] = [];
  const res = await handleEvent(post(body, sign(body)), env, async (rows) => { seen.push(...rows); });
  assert.equal(res.status, 200);
  assert.deepEqual(seen.map((r) => r.event_key), ["msg:wamid.IN1", "st:wamid.OUT1:delivered"]);
  assert.equal(seen[0].payload.optOut, true);
  // Same webhook again -> same keys (DB ignores duplicates)
  assert.deepEqual(toStored(parseWebhook(payload)).map((r) => r.event_key), seen.map((r) => r.event_key));
});

test("route: store failure returns 503 so Meta retries", async () => {
  const body = JSON.stringify(payload);
  const res = await handleEvent(post(body, sign(body)), env, async () => { throw new Error("down"); });
  assert.equal(res.status, 503);
});

test("route: template status keys are stable", () => {
  const e = { type: "template_status", wabaId: "W", templateName: "reativacao", event: "APPROVED" } as const;
  assert.equal(eventKey(e), eventKey({ ...e }));
});

test("route: supabase store uses ignore-duplicates and the service key only in headers", async () => {
  let call: { url: string; init: RequestInit } | undefined;
  const fake = (async (url: string, init: RequestInit) => { call = { url, init }; return new Response(null, { status: 201 }); }) as unknown as typeof fetch;
  await supabaseStore("https://p.supabase.co/", "svc-key", fake)([{ event_key: "k", payload: {} }]);
  assert.equal(call?.url, "https://p.supabase.co/rest/v1/webhook_events?on_conflict=event_key");
  const h = call?.init.headers as Record<string, string>;
  assert.match(h.prefer, /resolution=ignore-duplicates/);
  assert.equal(h.apikey, "svc-key");
  assert.ok(!String(call?.init.body).includes("svc-key"));
  assert.equal(h.authorization, undefined);
  await supabaseStore("https://p.supabase.co", "eyJlegacy", fake)([{ event_key: "k", payload: {} }]);
  assert.equal((call?.init.headers as Record<string, string>).authorization, "Bearer eyJlegacy");
});
