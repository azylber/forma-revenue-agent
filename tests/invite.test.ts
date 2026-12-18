import { test } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../src/api/admin/invite";

test("convite para quem já tem conta manda link de entrada, nunca 'redefinir senha'", async () => {
  process.env.SUPABASE_URL = "https://db.test"; process.env.SUPABASE_SERVICE_ROLE_KEY = "svc"; process.env.SUPABASE_PUBLISHABLE_KEY = "pub";
  const calls: { url: string; body: string }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string, init: { body?: string } = {}) => {
    calls.push({ url: String(u), body: init.body ?? "" });
    if (String(u).includes("/auth/v1/user")) return new Response("{}", { status: 200 });
    if (String(u).includes("workspace_invites")) return new Response('[{"id":"1"}]', { status: 200 });
    if (String(u).includes("/auth/v1/invite")) return new Response('{"msg":"already registered"}', { status: 422 });
    if (String(u).includes("/auth/v1/otp")) return new Response("{}", { status: 200 });
    return new Response("{}", { status: 500 });
  }) as never;
  try {
    const r = await POST(new Request("https://app.test/api/admin/invite", { method: "POST", headers: { authorization: "Bearer t" }, body: JSON.stringify({ workspaceId: "73033b62-616f-4a97-a2cc-4e4a09358e80", email: "Pessoa@Test.com" }) }));
    assert.deepEqual(await r.json(), { sent: "sign_in_link", existing: true });
    assert.ok(!calls.some((c) => c.url.includes("/recover")), "nenhum e-mail de redefinir senha");
    const otp = calls.find((c) => c.url.includes("/auth/v1/otp"))!;
    assert.deepEqual(JSON.parse(otp.body), { email: "pessoa@test.com", create_user: false }, "não cria conta nem mexe na senha");
  } finally { globalThis.fetch = real; }
});
