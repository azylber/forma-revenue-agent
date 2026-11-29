// Portal logic: entitlements, card states, ranking, money/costs separation, demo isolation and i18n.
import { strict as assert } from "node:assert";
import { beforeEach, test } from "node:test";

// DemoPortal persists to sessionStorage; give Node a tiny in-memory one.
const mem = new Map<string, string>();
(globalThis as unknown as { sessionStorage: Storage }).sessionStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear(), key: () => null, length: 0 } as Storage;

const { DemoPortal, demoSeed } = await import("../src/portal/demo");
const { activeAgents, cardState, costs, mrrByCurrency, rankCatalog, rankUpdates } = await import("../src/portal/types");
const { greetingKey, t } = await import("../src/portal/i18n");
const { CATALOG } = await import("../src/portal/catalog");

beforeEach(() => mem.clear());

test("demo customers have the agreed agents", () => {
  const s = demoSeed();
  assert.deepEqual(activeAgents(s, "demo-leve").map((e) => e.agentId), ["revenue", "sales"]);
  assert.deepEqual(activeAgents(s, "demo-cafe").map((e) => e.agentId).sort(), ["sales"]);
  assert.ok(!s.catalog.some((a) => a.id === "site"), "site. is part of sales., not a separate agent");
  assert.ok(activeAgents(s, "demo-viva").length >= 3);
});

test("a customer only ever sees their own organization", () => {
  const d = new DemoPortal({ kind: "customer", orgId: "demo-cafe" });
  const v = d.view();
  assert.deepEqual(v.orgs.map((o) => o.id), ["demo-cafe"]);
  assert.deepEqual(Object.keys(v.entitlements), ["demo-cafe"]);
  assert.ok(v.notifications.every((n) => n.orgId === "demo-cafe"));
  assert.equal(v.usage.length, 0, "Forma costs are internal");
  assert.equal(v.audit.length, 0);
  assert.equal(v.me.staff, undefined);
});

test("customers cannot call admin actions", async () => {
  const d = new DemoPortal({ kind: "customer", orgId: "demo-leve" });
  await assert.rejects(() => d.setAgent("demo-leve", "sales", "active"));
  await assert.rejects(() => d.createWorkspace({ name: "X", legalName: "", industry: "food", language: "en", timezone: "UTC", currency: "BRL", adminEmail: "a@b.co", agents: [], limits: { monthlyMessages: 1, monthlyCostBudget: 1 }, integrations: [], planName: "" }));
});

test("open_agent is rejected unless the entitlement is active", async () => {
  const d = new DemoPortal({ kind: "customer", orgId: "demo-leve" });
  assert.ok(await d.openAgent("demo-leve", "revenue"));
  await assert.rejects(() => d.openAgent("demo-leve", "rights"));
  await assert.rejects(() => d.openAgent("demo-cafe", "revenue"), "other org");
  d.setViewer({ kind: "staff" });
  await d.setAgent("demo-leve", "revenue", "suspended");
  d.setViewer({ kind: "customer", orgId: "demo-leve" });
  await assert.rejects(() => d.openAgent("demo-leve", "revenue"));
});

test("coming-soon agents can't be activated, and new registry agents start not operational", async () => {
  const d = new DemoPortal({ kind: "staff" });
  await assert.rejects(() => d.setAgent("demo-leve", "operations", "active"));
  await d.setCatalog({ ...CATALOG[0], id: "pricing", name: "Pricing", availability: "available", health: "operational" });
  const a = d.state.catalog.find((c) => c.id === "pricing")!;
  assert.equal(a.health, "not_operational");
});

test("card states and catalog ranking", () => {
  const s = demoSeed();
  const org = s.orgs.find((o) => o.id === "demo-leve")!;
  const byId = (id: string) => s.catalog.find((a) => a.id === id)!;
  assert.equal(cardState(s, "demo-leve", byId("revenue")), "active");
  assert.equal(cardState(s, "demo-leve", byId("support")), "requested");
  assert.equal(cardState(s, "demo-leve", byId("sales")), "active");
  assert.equal(cardState(s, "demo-leve", byId("operations")), "coming_soon");
  const ranked = rankCatalog(s, org).map((a) => a.id);
  assert.ok(ranked.indexOf("rights") < ranked.indexOf("operations"), "available-now before coming soon");
  const ups = rankUpdates(s, "demo-viva");
  assert.ok(ups[0].needsDecision, "decisions first");
});

test("MRR is kept per currency and costs separate measured / estimated / customer-paid", () => {
  const s = demoSeed();
  const mrr = mrrByCurrency(s);
  assert.ok(mrr.BRL > 0);
  const c = costs(s, { orgId: "demo-leve", sinceDays: 30 });
  assert.ok(Object.keys(c.measured).length >= 1);
  assert.ok(Object.keys(c.estimated).length >= 1);
  for (const v of [c.measured, c.estimated, c.customerPaid]) for (const n of Object.values(v)) assert.ok(n >= 0);
});

test("i18n has both languages and timezone greetings", () => {
  assert.notEqual(t("en", "home.expand"), t("pt-BR", "home.expand"));
  assert.equal(greetingKey(new Date("2026-11-27T12:00:00Z"), "America/Sao_Paulo"), "greet.morning");
  assert.equal(greetingKey(new Date("2026-11-27T23:00:00Z"), "America/Sao_Paulo"), "greet.evening");
});
