// Isolated demo environment for Forma Workspace + Forma Control. FICTIONAL data, kept in this browser tab only
// (sessionStorage) and never sent to the database. Every simulated record is labeled in the UI.
//
// Demo-only catalog note: to demonstrate multi-agent layouts, Support and Knowledge run here as
// "early access pilots". In the real registry they stay "coming soon" until they ship.
import { CATALOG } from "./catalog";
import type { WorkspaceFlow, AgentImpact, AgentUpdate, AttentionItem, Impact, ImpactMetric, Overview, SiteDashboard, OverviewMetric, RecentItem, AuditEntry, BillingRecord, CatalogAgent, Currency, EntStatus, NewWorkspace, Org, PortalActions, Role, Snapshot, UsageEvent } from "./types";

const KEY = "forma-portal-demo-v1";
export type DemoViewer = { kind: "staff" } | { kind: "customer"; orgId: string };

const day = (n: number, now = new Date()) => new Date(now.getTime() - n * 86_400_000).toISOString();
const month = (back: number, now = new Date()) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)); return d.toISOString().slice(0, 7); };

export function demoSeed(now = new Date()): Snapshot {
  const catalog: CatalogAgent[] = CATALOG.filter((a) => a.availability !== "retired");
  const orgs: Org[] = [
    { id: "demo-leve", name: "Leve à Mesa", industry: "food", language: "pt-BR", timezone: "America/Sao_Paulo", currency: "BRL", status: "active", planName: "Growth", createdAt: day(120, now) },
    { id: "demo-cafe", name: "Café Praiano", industry: "food", language: "pt-BR", timezone: "America/Sao_Paulo", currency: "BRL", status: "active", planName: "Starter", createdAt: day(60, now) },
    { id: "demo-viva", name: "Viva Saudável", industry: "health", language: "pt-BR", timezone: "America/Sao_Paulo", currency: "BRL", status: "active", planName: "Growth", createdAt: day(30, now) },
  ];
  const ent = (agentId: string, monthlyFee: number, setupFee: number, days: number, status: EntStatus = "active", currency: Currency = "BRL") => ({ agentId, status, monthlyFee, setupFee, currency, activatedAt: day(days, now), termsVisible: true });
  const updates: AgentUpdate[] = [
    { id: "u1", orgId: "demo-leve", agentId: "revenue", title: "I've identified 248 inactive customers and prepared a reactivation campaign.", body: "They used to order every two to three weeks and haven't ordered in over 45 days. The campaign is ready for your approval.", impact: "Estimated impact: +R$ 6,750 in revenue (9% conversion).", href: "#/campanhas", priority: 80, needsDecision: true, createdAt: day(0.2, now) },
    { id: "u2", orgId: "demo-cafe", agentId: "revenue", title: "Your weekend menu campaign is ready for approval.", body: "1,120 customers who opted in will receive it on Friday at 10:00.", href: "#/campanhas", priority: 70, needsDecision: true, createdAt: day(0.5, now) },
    { id: "u3", orgId: "demo-cafe", agentId: "support", title: "Support answered 182 questions this week.", body: "14 conversations were handed to your team. Most common topic: delivery areas.", priority: 40, needsDecision: false, createdAt: day(1, now) },
    { id: "u4", orgId: "demo-viva", agentId: "support", title: "3 conversations are waiting for a person.", body: "Customers asked about allergens; the agent never answers health questions on its own.", priority: 90, needsDecision: true, createdAt: day(0.1, now) },
    { id: "u5", orgId: "demo-viva", agentId: "revenue", title: "126 customers bought only once. A second-purchase campaign is ready.", impact: "Estimated impact: +R$ 3,900 (8% conversion).", href: "#/campanhas", priority: 60, needsDecision: true, createdAt: day(0.8, now) },
    { id: "u6", orgId: "demo-viva", agentId: "knowledge", title: "Your new price list is indexed.", body: "Answers about prices now cite the November list.", priority: 20, needsDecision: false, createdAt: day(2, now) },
  ];
  const m = (label: string, value: number, kind: "count" | "money" | "hours" = "count", measured = true) => ({ label, value, kind, measured, currency: "BRL" as Currency });
  const usage: UsageEvent[] = [];
  const addUsage = (orgId: string, agentId: string, kind: UsageEvent["kind"], cost: number, paidBy: UsageEvent["paidBy"], measured: boolean, quantity: number, unit: string, d: number) =>
    usage.push({ orgId, agentId, kind, cost, currency: kind === "whatsapp" ? "BRL" : "USD", paidBy, measured, quantity, unit, at: day(d, now) });
  for (let w = 0; w < 4; w++) {
    addUsage("demo-leve", "revenue", "llm", 14.2 - w, "forma", true, 1_900_000 - w * 80_000, "tokens", 3 + w * 7);
    addUsage("demo-leve", "revenue", "whatsapp", 310 + w * 12, "customer", true, 1050, "messages", 3 + w * 7);
    addUsage("demo-cafe", "revenue", "llm", 4.1, "forma", true, 520_000, "tokens", 4 + w * 7);
    addUsage("demo-cafe", "support", "llm", 2.3, "forma", true, 310_000, "tokens", 4 + w * 7);
    addUsage("demo-viva", "revenue", "llm", 9.6, "forma", true, 1_300_000, "tokens", 2 + w * 7);
    addUsage("demo-viva", "support", "llm", 11.8, "forma", true, 1_600_000, "tokens", 2 + w * 7);
    addUsage("demo-viva", "knowledge", "processing", 3.4, "forma", false, 1, "allocation", 2 + w * 7);
  }
  addUsage("demo-leve", "revenue", "storage", 2.5, "forma", false, 1, "allocation", 5);
  const billing: BillingRecord[] = [
    { id: "b1", orgId: "demo-leve", kind: "setup_fee", description: "Implementation — Revenue", amount: 3500, currency: "BRL", status: "paid", paidAt: day(118, now), createdAt: day(120, now) },
    { id: "b2", orgId: "demo-leve", kind: "recurring", description: `Monthly fee — ${month(0, now)}`, amount: 2490, currency: "BRL", status: "invoiced", dueDate: day(-5, now).slice(0, 10), createdAt: day(2, now) },
    { id: "b3", orgId: "demo-leve", kind: "recurring", description: `Monthly fee — ${month(1, now)}`, amount: 2490, currency: "BRL", status: "paid", paidAt: day(27, now), createdAt: day(32, now) },
    { id: "b4", orgId: "demo-cafe", kind: "setup_fee", description: "Implementation — Revenue + Support", amount: 1800, currency: "BRL", status: "paid", paidAt: day(58, now), createdAt: day(60, now) },
    { id: "b5", orgId: "demo-cafe", kind: "recurring", description: `Monthly fee — ${month(0, now)}`, amount: 790, currency: "BRL", status: "overdue", dueDate: day(6, now).slice(0, 10), createdAt: day(20, now) },
    { id: "b6", orgId: "demo-viva", kind: "setup_fee", description: "Implementation — 3 agents", amount: 6000, currency: "BRL", status: "invoiced", dueDate: day(-10, now).slice(0, 10), createdAt: day(30, now) },
  ];
  const history = (base: number) => Array.from({ length: 6 }, (_, i) => ({ period: month(6 - i, now), value: Math.round(base * (0.55 + i * 0.09)) }));
  const audit: AuditEntry[] = [
    { at: day(0.2, now), actor: "Revenue agent", action: "agent.update", target: "Reactivation campaign prepared", orgId: "demo-leve" },
    { at: day(1, now), actor: "ana@forma.example", action: "billing.record", target: "Monthly fee invoiced", orgId: "demo-leve" },
    { at: day(6, now), actor: "WhatsApp (simulated)", action: "integration.error", target: "Token expired", orgId: "demo-viva" },
    { at: day(30, now), actor: "ana@forma.example", action: "workspace.create", target: "Viva Saudável", orgId: "demo-viva" },
    { at: day(30, now), actor: "ana@forma.example", action: "agent.active", target: "revenue, support, knowledge", orgId: "demo-viva" },
    { at: day(60, now), actor: "ana@forma.example", action: "workspace.create", target: "Café Praiano", orgId: "demo-cafe" },
    { at: day(120, now), actor: "ana@forma.example", action: "workspace.create", target: "Leve à Mesa", orgId: "demo-leve" },
  ];
  return {
    mode: "demo",
    me: { id: "demo-staff", email: "ana@forma.example", name: "Ana (Forma)", staff: "admin", memberships: [] },
    catalog, orgs,
    entitlements: {
      "demo-leve": [ent("revenue", 1290, 2500, 118), ent("sales", 890, 1500, 26)],
      "demo-cafe": [ent("sales", 590, 1200, 40)],
      "demo-viva": [ent("revenue", 1290, 2000, 29), ent("rights", 1490, 3000, 29), ent("contract-intelligence", 990, 2000, 20)],
    },
    notifications: [
      { id: "n1", orgId: "demo-leve", kind: "approval", title: "Reactivation campaign awaits approval", body: "248 customers · ready to send Monday 10:00", href: "#/campanhas", createdAt: day(0.2, now) },
      { id: "n2", orgId: "demo-leve", kind: "report", title: `Your ${month(1, now)} impact report is ready`, href: "#/workspace/reports", createdAt: day(2, now) },
      { id: "n3", orgId: "demo-leve", kind: "integration", title: "Consumer sales file is 9 days old", body: "Upload the latest sales report so results stay current.", href: "#/workspace/integrations", createdAt: day(3, now), readAt: day(2, now) },
      { id: "n4", orgId: "demo-cafe", kind: "approval", title: "Weekend menu campaign awaits approval", href: "#/campanhas", createdAt: day(0.5, now) },
      { id: "n5", orgId: "demo-viva", kind: "alert", title: "WhatsApp connection needs attention", body: "The access token expired. Messages are paused until it is reconnected.", href: "#/workspace/integrations", createdAt: day(6, now) },
      { id: "n6", orgId: "demo-viva", kind: "approval", title: "3 conversations need a person", href: "#/workspace/agents/support", createdAt: day(0.1, now) },
    ],
    updates,
    metrics: {
      "demo-leve": { revenue: [m("Opportunities found", 248), m("Awaiting approval", 3), m("Customers reactivated (30d)", 26), m("Revenue associated with campaigns", 18940, "money")] },
      "demo-cafe": { revenue: [m("Opportunities found", 96), m("Awaiting approval", 1)], support: [m("Questions answered (7d)", 182), m("Handed to your team", 14)] },
      "demo-viva": { revenue: [m("Opportunities found", 126), m("Awaiting approval", 1)], support: [m("Questions answered (7d)", 341), m("Waiting for a person", 3)], knowledge: [m("Documents indexed", 48), m("Answers with sources (7d)", 77)] },
    },
    integrations: [
      { orgId: "demo-leve", provider: "whatsapp", status: "connected", lastSyncAt: day(0.05, now), detail: "+55 21 9••••-7990 · simulated" },
      { orgId: "demo-leve", provider: "consumer", status: "manual", lastSyncAt: day(9, now), detail: "Sales report imported by file" },
      { orgId: "demo-leve", provider: "csv", status: "manual", lastSyncAt: day(9, now), detail: "15,300 customers" },
      { orgId: "demo-cafe", provider: "whatsapp", status: "connected", lastSyncAt: day(0.1, now), detail: "simulated" },
      { orgId: "demo-cafe", provider: "csv", status: "manual", lastSyncAt: day(15, now) },
      { orgId: "demo-viva", provider: "whatsapp", status: "error", lastSyncAt: day(6, now), lastError: "Access token expired (simulated)" },
      { orgId: "demo-viva", provider: "crm", status: "connected", lastSyncAt: day(0.3, now), detail: "simulated" },
    ],
    usage, billing,
    reports: [
      { id: "r1", orgId: "demo-leve", period: month(1, now), agentId: "revenue", summary: "Four campaigns reached 4,198 customers. 112 of them ordered within 7 days of a message.",
        metrics: [{ label: "Campaigns sent", value: 4, kind: "count", measured: true }, { label: "Messages delivered", value: 4198, kind: "count", measured: true },
          { label: "Customers who ordered within 7 days", value: 112, kind: "count", measured: true, note: "Orders after a message are associated, not proven to be caused by it." },
          { label: "Revenue associated with campaigns", value: 18940, kind: "money", measured: true }, { label: "Opt-outs", value: 9, kind: "count", measured: true },
          { label: "Hours saved", value: 14, kind: "hours", measured: false, note: "Estimate: 3.5 h per campaign prepared by the agent." }],
        recommendations: ["Run the reactivation campaign for 248 inactive customers.", "Upload a fresh sales report: results use data from 9 days ago.", "Test a weekday lunch offer with customers who order at noon."],
        history: history(18940) },
      { id: "r2", orgId: "demo-viva", period: month(1, now), agentId: "support", summary: "Support answered 1,240 questions and handed 61 to the team.",
        metrics: [{ label: "Questions answered", value: 1240, kind: "count", measured: true }, { label: "Handed to your team", value: 61, kind: "count", measured: true }, { label: "Hours saved", value: 41, kind: "hours", measured: false, note: "Estimate: 2 min per answered question." }],
        recommendations: ["Add the delivery-area list to the knowledge base."], history: history(1240) },
    ],
    requests: [{ id: "q1", orgId: "demo-leve", agentId: "support", message: "We'd like the site assistant answering questions.", status: "pending", createdAt: day(1, now), by: "owner@levemesa.example" }],
    invites: [],
    audit,
    members: {
      "demo-leve": [{ email: "owner@levemesa.example", role: "owner", name: "Leve à Mesa owner" }, { email: "ops@levemesa.example", role: "operator" }],
      "demo-cafe": [{ email: "dono@cafepraiano.example", role: "owner" }],
      "demo-viva": [{ email: "admin@vivasaudavel.example", role: "owner" }, { email: "time@vivasaudavel.example", role: "viewer" }],
    },
  };
}

export class DemoPortal implements PortalActions {
  state: Snapshot;
  viewer: DemoViewer;
  private subs = new Set<() => void>();
  constructor(viewer: DemoViewer = { kind: "customer", orgId: "demo-leve" }) {
    let saved: { state: Snapshot; viewer: DemoViewer } | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { /* fresh */ }
    this.state = saved?.state?.mode === "demo" ? saved.state : demoSeed();
    this.viewer = saved?.viewer ?? viewer;
  }
  subscribe(fn: () => void) { this.subs.add(fn); return () => { this.subs.delete(fn); }; }
  private commit(next: Snapshot) {
    this.state = next;
    try { sessionStorage.setItem(KEY, JSON.stringify({ state: next, viewer: this.viewer })); } catch { /* private mode */ }
    this.subs.forEach((f) => f());
  }
  setViewer(v: DemoViewer) { this.viewer = v; this.commit(this.state); }
  /** Switch viewer without notifying subscribers (called during render). */
  applyViewer(v: DemoViewer) { this.viewer = v; try { sessionStorage.setItem(KEY, JSON.stringify({ state: this.state, viewer: v })); } catch { /* private mode */ } }
  reset() { this.commit(demoSeed()); }

  /** What the current viewer may see: a customer only ever gets their own organization. */
  view(): Snapshot {
    const s = this.state;
    if (this.viewer.kind === "staff") return { ...s, me: s.me };
    const orgId = this.viewer.orgId;
    const only = <T extends { orgId: string }>(xs: T[]) => xs.filter((x) => x.orgId === orgId);
    const owner = s.members[orgId]?.find((m) => m.role === "owner");
    return {
      ...s,
      me: { id: `demo-${orgId}-owner`, email: owner?.email ?? "owner@example.com", name: owner?.name ?? "Owner", memberships: [{ orgId, role: "owner" }] },
      orgs: s.orgs.filter((o) => o.id === orgId),
      entitlements: { [orgId]: s.entitlements[orgId] ?? [] },
      notifications: only(s.notifications), updates: only(s.updates), integrations: only(s.integrations), reports: only(s.reports),
      requests: only(s.requests), billing: only(s.billing), usage: [], audit: [], invites: [],
      metrics: { [orgId]: s.metrics[orgId] ?? {} }, members: { [orgId]: s.members[orgId] ?? [] },
    };
  }

  private log(e: Omit<AuditEntry, "at" | "actor">, s: Snapshot): AuditEntry[] {
    const actor = this.viewer.kind === "staff" ? s.me.email : (s.members[this.viewer.orgId]?.[0]?.email ?? "customer");
    return [{ at: new Date().toISOString(), actor, ...e }, ...s.audit];
  }
  private requireStaff() { if (this.viewer.kind !== "staff") throw new Error("not allowed"); }

  async createWorkspace(w: NewWorkspace) {
    this.requireStaff();
    const s = this.state;
    const id = `demo-${w.name.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Math.random().toString(36).slice(2, 6)}`;
    const org: Org = { id, name: w.name.trim(), legalName: w.legalName, industry: w.industry, language: w.language, timezone: w.timezone, currency: w.currency, status: "active", planName: w.planName, createdAt: new Date().toISOString() };
    for (const a of w.agents) { const c = s.catalog.find((x) => x.id === a.agentId); if (!c || c.availability === "coming_soon") throw new Error(`${a.agentId}: agent is not available yet`); }
    const ents = w.agents.map((a) => ({ agentId: a.agentId, status: "active" as const, setupFee: a.setupFee, monthlyFee: a.monthlyFee, currency: w.currency, activatedAt: new Date().toISOString() }));
    let audit = this.log({ action: "workspace.create", target: org.name, orgId: id }, s);
    audit = [{ ...audit[0], action: "member.invited", target: w.adminEmail }, ...audit];
    if (ents.length) audit = [{ ...audit[0], action: "agent.active", target: ents.map((e) => e.agentId).join(", ") }, ...audit];
    this.commit({
      ...s, orgs: [...s.orgs, org], entitlements: { ...s.entitlements, [id]: ents },
      members: { ...s.members, [id]: [{ email: w.adminEmail.toLowerCase(), role: "owner" }] },
      invites: [...s.invites, { id: `i${Date.now()}`, orgId: id, email: w.adminEmail.toLowerCase(), role: "owner", createdAt: new Date().toISOString() }],
      integrations: [...s.integrations, ...w.integrations.map((p) => ({ orgId: id, provider: p, status: "not_configured" as const }))],
      notifications: [...ents.map((e, i) => ({ id: `n${Date.now()}${i}`, orgId: id, kind: "task" as const, title: `${s.catalog.find((c) => c.id === e.agentId)?.name} is now active`, href: `#/workspace/agents/${e.agentId}`, createdAt: new Date().toISOString() })), ...s.notifications],
      metrics: { ...s.metrics, [id]: {} },
      billing: [...s.billing, ...w.agents.filter((a) => a.setupFee > 0).map((a, i) => ({ id: `b${Date.now()}${i}`, orgId: id, kind: "setup_fee" as const, description: `Implementation — ${a.agentId}`, amount: a.setupFee, currency: w.currency, status: "scheduled" as const, createdAt: new Date().toISOString() }))],
      audit,
    });
    return id;
  }
  async invite(orgId: string, email: string, role: Role) {
    const s = this.state;
    this.commit({ ...s, invites: [...s.invites, { id: `i${Date.now()}`, orgId, email: email.toLowerCase(), role, createdAt: new Date().toISOString() }], members: { ...s.members, [orgId]: [...(s.members[orgId] ?? []), { email: email.toLowerCase(), role }] }, audit: this.log({ action: "member.invited", target: email, orgId }, s) });
  }
  async setAgent(orgId: string, agentId: string, status: EntStatus | null, pricing: { setupFee?: number; monthlyFee?: number; currency?: Currency } = {}) {
    this.requireStaff();
    const s = this.state;
    const c = s.catalog.find((x) => x.id === agentId);
    if (!c) throw new Error("unknown agent");
    if (status === "active" && c.availability === "coming_soon") throw new Error("agent is not available yet");
    const cur = s.entitlements[orgId] ?? [];
    const prev = cur.find((e) => e.agentId === agentId);
    const org = s.orgs.find((o) => o.id === orgId)!;
    const next = status === null ? cur.filter((e) => e.agentId !== agentId)
      : prev ? cur.map((e) => (e.agentId === agentId ? { ...e, status, setupFee: pricing.setupFee ?? e.setupFee, monthlyFee: pricing.monthlyFee ?? e.monthlyFee, currency: pricing.currency ?? e.currency, activatedAt: status === "active" && e.status !== "active" ? new Date().toISOString() : e.activatedAt } : e))
      : [...cur, { agentId, status, setupFee: pricing.setupFee ?? 0, monthlyFee: pricing.monthlyFee ?? 0, currency: pricing.currency ?? org.currency, activatedAt: new Date().toISOString() }];
    const becameActive = status === "active" && prev?.status !== "active";
    this.commit({
      ...s, entitlements: { ...s.entitlements, [orgId]: next },
      requests: s.requests.map((r) => (r.orgId === orgId && r.agentId === agentId && r.status === "pending" && status === "active" ? { ...r, status: "approved" } : r)),
      notifications: becameActive ? [{ id: `n${Date.now()}`, orgId, kind: "task", title: `${c.name} is now active`, body: `Your ${c.name} agent is ready to use.`, href: `#/workspace/agents/${agentId}`, createdAt: new Date().toISOString() }, ...s.notifications] : s.notifications,
      audit: this.log({ action: status === null ? "agent.removed" : `agent.${status}`, target: agentId, orgId }, s),
    });
  }
  async enterWorkspace() { /* na demonstração não há acesso a conceder */ }
  async setWorkspaceStatus(orgId: string, status: Org["status"]) {
    this.requireStaff();
    const s = this.state;
    this.commit({ ...s, orgs: s.orgs.map((o) => (o.id === orgId ? { ...o, status } : o)), audit: this.log({ action: `workspace.${status}`, orgId }, s) });
  }
  async decideRequest(id: string, approve: boolean) {
    this.requireStaff();
    const r = this.state.requests.find((x) => x.id === id);
    if (!r) throw new Error("request not found");
    if (approve) return this.setAgent(r.orgId, r.agentId, "active");
    const s = this.state;
    this.commit({ ...s, requests: s.requests.map((x) => (x.id === id ? { ...x, status: "declined" } : x)), audit: this.log({ action: "agent.activation_declined", target: r.agentId, orgId: r.orgId }, s) });
  }
  async requestActivation(orgId: string, agentId: string, message?: string) {
    const s = this.state;
    if (this.viewer.kind === "customer" && this.viewer.orgId !== orgId) throw new Error("not allowed");
    if ((s.entitlements[orgId] ?? []).some((e) => e.agentId === agentId && e.status === "active")) throw new Error("agent already active");
    const exists = s.requests.find((r) => r.orgId === orgId && r.agentId === agentId && r.status === "pending");
    this.commit({
      ...s, requests: exists ? s.requests.map((r) => (r === exists ? { ...r, message } : r)) : [{ id: `q${Date.now()}`, orgId, agentId, message, status: "pending", kind: s.catalog.find((c) => c.id === agentId)?.availability === "coming_soon" ? "interest" : "activation", createdAt: new Date().toISOString(), by: s.members[orgId]?.[0]?.email }, ...s.requests],
      audit: this.log({ action: "agent.activation_requested", target: agentId, orgId }, s),
    });
  }
  /** Illustrative overview for the demo workspaces (fictional data, labelled as such in the UI). */
  async overview(orgId: string, days: number): Promise<Overview> {
    const s = this.state;
    const active = new Set((s.entitlements[orgId] ?? []).filter((e) => e.status === "active").map((e) => e.agentId));
    const f = Math.max(1, Math.round(days / 30));
    const confirmed: OverviewMetric[] = [], activity: OverviewMetric[] = [], attention: AttentionItem[] = [], agents: Overview["agents"] = {}, recent: RecentItem[] = [];
    const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    if (active.has("revenue")) {
      confirmed.push({ agent: "revenue", id: "attributed_orders", value: 31 * f, unit: "count" }, { agent: "revenue", id: "attributed_revenue", value: 2480 * f, unit: "money" });
      activity.push({ agent: "revenue", id: "campaigns_sent", value: 2 * f, unit: "count" });
      const awaiting = s.updates.filter((u) => u.orgId === orgId && u.agentId === "revenue" && u.needsDecision).length;
      if (awaiting) attention.push({ agent: "revenue", id: "campaigns_awaiting", value: awaiting, href: "#/campanhas" });
      agents.revenue = { customers: 2140, awaiting, last: ago(5) };
      recent.push({ at: ago(5), agent: "revenue", kind: "campaign_aguardando_aprovacao", text: "Reativação de inativos" }, { at: ago(80), agent: "revenue", kind: "campaign_concluida", text: "Cardápio de verão" });
    }
    if (active.has("support")) { activity.push({ agent: "support", id: "questions_answered", value: 182 * f, unit: "count" }); agents.support = { last: ago(2) }; }
    if (active.has("knowledge")) { activity.push({ agent: "knowledge", id: "questions_answered", value: 64 * f, unit: "count" }); agents.knowledge = { last: ago(30) }; }
    return { days, confirmed, activity, estimated: [], attention, agents, recent: recent.sort((a, b) => b.at.localeCompare(a.at)), illustrative: true };
  }
  /** Illustrative impact for the demo workspaces (fictional, labelled as such in the UI). Same shape as live. */
  async impact(orgId: string, from: string, to: string): Promise<Impact> {
    const s = this.state;
    const active = new Set((s.entitlements[orgId] ?? []).filter((e) => e.status === "active").map((e) => e.agentId));
    const f = Math.max(0.25, (new Date(to).getTime() - new Date(from).getTime()) / (30 * 86_400_000));
    const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const m = (id: string, cls: ImpactMetric["class"], value: number | null, prev: number | null, unit: ImpactMetric["unit"] = "count", extra: Partial<ImpactMetric> = {}): ImpactMetric =>
      ({ id, class: cls, unit, value: value == null ? null : unit === "count" ? Math.round(value * f) : value, prev: prev == null ? null : unit === "count" ? Math.round(prev * f) : prev, ...extra });
    const agents: Record<string, AgentImpact> = {};
    const attention: AttentionItem[] = [];
    const recent: RecentItem[] = [];
    if (active.has("revenue")) {
      const awaiting = s.updates.filter((u) => u.orgId === orgId && u.agentId === "revenue" && u.needsDecision).length;
      agents.revenue = { ever: true, last: ago(5), state: { customers: 2140, awaiting, whatsapp: true }, metrics: [
        m("customers_replied", "outcome", 42, 37), m("customers_reached", "activity", 1240, 1150), m("messages_sent", "activity", 436, 401), m("campaigns_started", "activity", 3, 2),
        m("messages_delivered", "outcome", 421, 390), m("messages_read", "outcome", 318, 270), m("replies", "outcome", 57, 44),
        m("reply_rate", "outcome", 8.4, 7.6, "percent"), m("tracked_clicks", "outcome", null, null, "count", { reason: "not_instrumented" }), m("click_rate", "outcome", null, null, "percent", { reason: "not_instrumented" })] };
      if (awaiting) attention.push({ agent: "revenue", id: "campaigns_awaiting", value: awaiting, href: "#/campanhas" });
      recent.push({ at: ago(5), agent: "revenue", kind: "campaign_aguardando_aprovacao", text: "Reativação de inativos" }, { at: ago(80), agent: "revenue", kind: "campaign_concluida", text: "Cardápio de verão" });
    }
    if (active.has("sales")) {
      agents.sales = { ever: true, last: ago(3), state: { menu_status: "ok", menu_items: 47, menu_at: ago(6), last_seen: ago(1) }, metrics: [
        m("sessions_opened", "activity", 512, 470), m("conversations_started", "activity", 315, 288), m("sessions_with_products", "activity", 188, 170),
        m("orders_prepared", "outcome", 86, 72), m("orders_built", "outcome", 121, 104), m("cart_value", "outcome", Math.round(7840 * f), Math.round(6610 * f), "money", { unvalued: 0 }),
        m("conversation_to_whatsapp", "outcome", 27.3, 25.1, "percent")] };
      recent.push({ at: ago(6), agent: "sales", kind: "menu_refreshed", text: "47" }, { at: ago(3), agent: "sales", kind: "whatsapp_order_click", text: "96" });
    }
    for (const id of ["support", "knowledge", "operations"]) if (active.has(id)) agents[id] = { ever: false, last: null, metrics: [m("not_operational", "activity", null, null, "count", { reason: "not_instrumented" })] };
    if (active.has("rights")) agents.rights = { ever: true, last: ago(20), state: { awaiting: 12 }, metrics: [m("findings_validated", "outcome", 5, 2), m("assets_monitored", "activity", 24, 24, "count", { state: true }), m("searches", "activity", 18, 9), m("matches_found", "activity", 96, 40), m("matches_reviewed", "activity", 84, 31), m("investigations", "outcome", 5, 2), m("notices_prepared", "outcome", 3, 1)] };
    if (active.has("contract-intelligence")) agents["contract-intelligence"] = { ever: true, last: ago(30), metrics: [m("relevant_changes", "outcome", 11, 6), m("documents_analyzed", "activity", 14, 9), m("comparisons", "activity", 7, 4), m("changes_identified", "outcome", 63, 35), m("obligations_identified", "outcome", null, null, "count", { reason: "not_instrumented" }), m("deadlines_extracted", "outcome", null, null, "count", { reason: "not_instrumented" })] };
    return { from, to, agents, attention, recent: recent.sort((a, b) => b.at.localeCompare(a.at)), illustrative: true };
  }
  async siteDashboard(orgId: string, from: string, to: string): Promise<SiteDashboard | null> {
    const imp = await this.impact(orgId, from, to);
    if (!imp.agents.sales) return null;
    const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
    const v = (id: string) => imp.agents.sales.metrics.find((x) => x.id === id)?.value ?? 0;
    return { client: "demo", site: "https://www.exemplo.com.br", whatsapp: "5511999990000", last_seen: ago(1), last_event: ago(3), metrics: imp.agents.sales.metrics,
      funnel: { opened: v("sessions_opened"), interacted: v("conversations_started"), products: v("sessions_with_products"), built: v("orders_built"), whatsapp: v("orders_prepared") },
      orders: [{ at: ago(3), value: 96, items: [{ id: "a", name: "Strogonoff de frango", qty: 2, price: 32 }, { id: "b", name: "Sopa detox", qty: 1, price: 32 }] },
        { at: ago(9), value: 291.6, items: [{ id: "c", name: "Pacote Leve Clássicos (10 pratos)", qty: 1, price: 291.6 }] }],
      menu: { status: "ok", fetched_at: ago(6), checked_at: ago(6), products: 47, problems: [], changes: [] }, illustrative: true };
  }
  // Modelos (fictional): Leve à Mesa (demo) já usa o atendente.
  private flowList: WorkspaceFlow[] = [];
  async flows() { return this.flowList.map((f) => ({ ...f })); }
  async applyFlow(orgId: string, templateId: string, version: number, params: Record<string, unknown>, status: "active" | "paused") {
    const cur = this.flowList.find((f) => f.orgId === orgId && f.templateId === templateId);
    const at = new Date().toISOString();
    if (cur) Object.assign(cur, { version, params, status, updatedAt: at });
    else this.flowList.push({ id: `flow-${this.flowList.length + 1}`, orgId, templateId, version, params, status, updatedAt: at });
  }
  async setFlowStatus(id: string, status: WorkspaceFlow["status"]) { const f = this.flowList.find((x) => x.id === id); if (f) { f.status = status; f.updatedAt = new Date().toISOString(); } }
  // Sales → WhatsApp (fictional): a connected number in test mode and two conversations.
  private wa = demoWhatsApp();
  async whatsapp<T>(_orgId: string, action: string, query: Record<string, string> = {}, post?: Record<string, unknown>): Promise<T> {
    const w = this.wa, now = new Date().toISOString();
    if (!post) {
      if (action === "status") return { role: "owner", connection: w.connection, settings: w.settings, notifyOwner: false, illustrative: true } as T;
      if (action === "conversations") return { conversations: w.conversations } as T;
      if (action === "messages") return { messages: w.messages.filter((m) => m.conversation === query.conv) } as T;
      throw new Error("not found");
    }
    if (action === "settings") { w.settings = { ...w.settings, mode: post.mode as "off", testNumbers: (post.testNumbers as string[]) ?? [], teamNote: (post.teamNote as string) || null, teamPhone: (post.teamPhone as string) || null }; return { ok: true } as T; }
    if (action === "team-template") { w.settings.teamTemplate = "aviso_atendimento_forma"; w.settings.teamTemplateStatus = "pendente"; return { ok: true, status: "pendente" } as T; }
    if (action === "connect") { w.connection = { ...w.connection, status: "conectado" }; return { ok: true } as T; }
    if (action === "disconnect") { w.connection = { status: "desconectado" }; w.settings.mode = "off"; return { ok: true } as T; }
    const c = w.conversations.find((x) => x.id === post.conv);
    if (!c) throw new Error("not found");
    if (action === "conversation") { c.status = post.status as string; return { ok: true } as T; }
    if (action === "reply") { w.messages.push({ id: w.messages.length + 1, conversation: c.id, direction: "out", author: "team", body: String(post.text), kind: "text", at: now }); c.status = "human"; c.last_message_at = now; return { ok: true } as T; }
    throw new Error("not found");
  }
  async logCommercial() { /* demo: nothing is recorded */ }
  async openAgent(orgId: string, agentId: string) {
    const ok = (this.state.entitlements[orgId] ?? []).some((e) => e.agentId === agentId && e.status === "active");
    if (!ok || (this.viewer.kind === "customer" && this.viewer.orgId !== orgId)) throw new Error("agent not enabled for this workspace");
    // Demo: Revenue opens the Revenue demo; other agents open their public demos.
    return agentId === "revenue" ? "#/demo/revenue" : agentId === "sales" ? `#/workspace/sales?demo=1&org=${orgId}` : this.state.catalog.find((c) => c.id === agentId)?.appUrl ?? `#/workspace/agents/${agentId}`;
  }
  async markRead(orgId: string, ids?: string[]) {
    const s = this.state;
    this.commit({ ...s, notifications: s.notifications.map((n) => (n.orgId === orgId && !n.readAt && (!ids || ids.includes(n.id)) ? { ...n, readAt: new Date().toISOString() } : n)) });
  }
  async addBilling(orgId: string, r: Omit<BillingRecord, "id" | "orgId" | "createdAt">) {
    this.requireStaff();
    const s = this.state;
    this.commit({ ...s, billing: [{ ...r, id: `b${Date.now()}`, orgId, createdAt: new Date().toISOString() }, ...s.billing], audit: this.log({ action: "billing.record", target: r.description, orgId }, s) });
  }
  async addUsage(orgId: string, u: Omit<UsageEvent, "orgId">) {
    this.requireStaff();
    const s = this.state;
    this.commit({ ...s, usage: [{ ...u, orgId }, ...s.usage], audit: this.log({ action: "usage.manual_entry", target: u.kind, orgId }, s) });
  }
  async setLogo(orgId: string, dataUrl: string | null) {
    const s = this.state;
    const role = this.viewer.kind === "customer" && this.viewer.orgId === orgId ? "owner" : this.viewer.kind === "staff" ? "staff" : null;
    if (!role) throw new Error("not allowed");
    this.commit({ ...s, orgs: s.orgs.map((o) => (o.id === orgId ? { ...o, logo: dataUrl ?? undefined } : o)), audit: this.log({ action: dataUrl ? "workspace.logo_updated" : "workspace.logo_removed", orgId }, s) });
  }
  async setCatalog(a: CatalogAgent) {
    this.requireStaff();
    const s = this.state;
    const exists = s.catalog.some((c) => c.id === a.id);
    this.commit({ ...s, catalog: exists ? s.catalog.map((c) => (c.id === a.id ? a : c)) : [...s.catalog, { ...a, health: "not_operational" }], audit: this.log({ action: exists ? "agent.registry_updated" : "agent.registered", target: a.id }, s) });
  }
}

function demoWhatsApp() {
  const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const order = { lines: [{ id: "P1", name: "Sopa Detox de legumes", qty: 4, unit: 20, total: 80 }, { id: "P2", name: "Carne com abobrinha, purê de inhame e brócolis", qty: 3, unit: 32, total: 96 }], subtotal: 176, freeDelivery: true, name: "Mariana", address: "Rua Exemplo, 100 — Tijuca", payment: "pix" };
  const msgs: [string, "in" | "out", string, string, number][] = [
    ["c1", "in", "customer", "Oi! Vocês têm opções low carb?", 42], ["c1", "out", "agent", "Oi, Mariana! Temos sim: a Carne com abobrinha, purê de inhame e brócolis (R$ 32) e a Sopa Detox de legumes (R$ 20) são low carb. Quer montar um pedido?", 41],
    ["c1", "in", "customer", "Quero 4 sopas e 3 carnes. Entrega na Rua Exemplo, 100, Tijuca. Pago no Pix", 30], ["c1", "out", "agent", "Pedido anotado! A equipe confirma o dia da entrega e manda a chave Pix por aqui.\n\n*Resumo do pedido*\n4x Sopa Detox de legumes — R$ 80,00\n3x Carne com abobrinha, purê de inhame e brócolis — R$ 96,00\nSubtotal: *R$ 176,00*\nEntrega: grátis (pedido a partir de R$ 150,00)", 29],
    ["c2", "in", "customer", "Vocês entregam em Niterói?", 8], ["c2", "out", "agent", "Entregamos sim! Para Niterói há pedido mínimo e prazo diferente; a equipe confirma os detalhes por aqui. Quer ver o cardápio?", 7],
  ];
  return {
    connection: { status: "conectado", displayPhone: "+55 11 99999-0000", verifiedName: "Leve à Mesa (demo)", phoneNumberId: "100000000000000", wabaId: "200000000000000", quality: "GREEN", lastCheckedAt: ago(60 * 24), lastError: null } as Record<string, unknown>,
    settings: { mode: "test" as "off" | "test" | "live", testNumbers: ["+5511999990000"], teamNote: null as string | null, catalog: true, teamPhone: null as string | null, teamTemplate: null as string | null, teamTemplateStatus: null as string | null },
    conversations: [
      { id: "c1", wa_id: "5521988880000", contact_name: "Mariana", status: "human", order_data: order, order_status: "handed_off", handoff_reason: "pedido confirmado", handoff_at: ago(29), last_inbound_at: ago(30), last_message_at: ago(29) },
      { id: "c2", wa_id: "5521977770000", contact_name: "Rafael", status: "bot", order_data: null, order_status: null, handoff_reason: null, handoff_at: null, last_inbound_at: ago(8), last_message_at: ago(7) },
    ] as ({ id: string; status: string; last_message_at: string } & Record<string, unknown>)[],
    messages: msgs.map(([conversation, direction, author, body, m], i) => ({ id: i + 1, conversation, direction, author, body, kind: "text", at: ago(m) })) as { id: number; conversation: string; direction: string; author: string; body: string; kind: string; at: string }[],
  };
}
