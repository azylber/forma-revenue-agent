// Regression: site. and sales. must never appear as two products, for customers or for Forma staff,
// even while the database still holds the legacy (closed) site. entitlement.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LivePortal } from "../src/portal/live";
import { CATALOG } from "../src/portal/catalog";
import { activeAgents, mrrByCurrency } from "../src/portal/types";

const WS = "2163177c-9414-49e5-a44c-976da20953c1";
const catalogRows = CATALOG.map((a) => ({ id: a.id, name: a.name, tagline: a.tagline, description: a.description, icon: a.icon, art: a.art, availability: a.availability, health: a.health, app_url: a.appUrl, capabilities: a.capabilities, required_integrations: a.requiredIntegrations, industries: a.industries, version: a.version, sort: a.sort }));
// What the database returns after the migration: sales. active with the inherited terms, site. closed as 'migrated'.
const agents = [
  { agent_id: "revenue", status: "active", monthly_fee: 0, currency: "BRL", activated_at: "2026-08-12T00:00:00Z" },
  { agent_id: "sales", status: "active", monthly_fee: 890, currency: "BRL", activated_at: "2026-11-03T00:00:00Z" },
  { agent_id: "site", status: "migrated", monthly_fee: 890, currency: "BRL", activated_at: "2026-11-03T00:00:00Z" },
];

function portal(staff: boolean) {
  globalThis.fetch = (async (url: string) => {
    const u = String(url);
    const body = u.includes("agent_catalog") ? catalogRows : u.includes("agency_staff") ? (staff ? [{ role: "admin" }] : []) : [];
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-range": "0-0/0" } });
  }) as typeof fetch;
  const api = {
    rpc: async (name: string) => {
      if (name === "admin_workspaces") return [{ id: WS, name: "Leve à Mesa", currency: "BRL", status: "active", created_at: "2026-08-01", agents }];
      if (name === "portal_workspace") return { id: WS, name: "Leve à Mesa", currency: "BRL", agents: agents.map((a) => ({ ...a, setup_fee: 0, limits: {} })), requests: [] };
      if (name === "admin_activity") return [];
      return null;
    },
    workspaces: async () => [{ id: WS, name: "Leve à Mesa", role: "owner" }],
  };
  return new LivePortal(api as never, async () => "token", "adriano@example.com");
}

for (const staff of [false, true]) {
  test(`${staff ? "Forma staff" : "customer"}: one website-assistant product (sales.), never site.`, async () => {
    const snap = await portal(staff).load();
    assert.ok(!snap.catalog.some((a) => a.id === "site"), "site. is not in the catalog");
    const ents = snap.entitlements[WS].map((e) => e.agentId);
    assert.ok(!ents.includes("site"), "the legacy site. entitlement is not shown");
    assert.deepEqual(activeAgents(snap, WS).map((e) => e.agentId).sort(), ["revenue", "sales"]);
    assert.equal(mrrByCurrency(snap).BRL ?? 0, 890, "the website assistant is billed once");
  });
}
