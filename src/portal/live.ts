// Live portal: Supabase with the signed-in user's token. Every permission is enforced in the database
// (RLS + checks inside each function); this file only shapes data for the UI.
// Staff (agency_staff) get Forma Control data; customers get only their own workspaces.
import { CATALOG } from "./catalog";
import type { WorkspaceFlow, ActivationRequest, AgentMetric, Impact, Overview, SiteDashboard, AgentUpdate, AuditEntry, BillingRecord, CatalogAgent, Currency, EntStatus, ImpactReport, Integration, Invite, NewWorkspace, Notification, Org, PortalActions, Role, Snapshot, StaffRole, UsageEvent } from "./types";
import { Api, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "../real/supabase";

type Row = Record<string, unknown>;
const s = (v: unknown) => (v == null ? undefined : String(v));
const n = (v: unknown) => Number(v ?? 0);

const INT_STATUS: Record<string, Integration["status"]> = { conectado: "connected", erro: "error", desconectado: "disconnected" };

export class LivePortal implements PortalActions {
  state: Snapshot | null = null;
  private subs = new Set<() => void>();
  private timer?: ReturnType<typeof setInterval>;
  constructor(private api: Api, private token: () => Promise<string>, private email: string) {}

  subscribe(fn: () => void) {
    this.subs.add(fn);
    // Entitlement changes made in Control show up without a reload: refresh on focus and every 30 s.
    if (!this.timer) {
      this.timer = setInterval(() => this.load().catch(() => {}), 30_000);
      addEventListener("focus", this.onFocus);
    }
    return () => { this.subs.delete(fn); if (!this.subs.size) { clearInterval(this.timer); this.timer = undefined; removeEventListener("focus", this.onFocus); } };
  }
  private onFocus = () => { this.load().catch(() => {}); };

  private async get<T = Row[]>(path: string, extra: Record<string, string> = {}): Promise<T> {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${await this.token()}`, ...extra } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json() as Promise<T>;
  }
  private async count(path: string): Promise<number> {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method: "HEAD", headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${await this.token()}`, prefer: "count=exact", range: "0-0" } });
    return Number(res.headers.get("content-range")?.split("/")[1] ?? 0) || 0;
  }

  async load(): Promise<Snapshot> {
    const joined = await this.api.rpc<number>("accept_my_invites").catch(() => 0);
    const [catalogRows, staffRows] = await Promise.all([
      this.get("agent_catalog?select=*&order=sort.asc").catch(() => []),
      this.get<{ role: StaffRole }[]>("agency_staff?select=role").catch(() => []),
    ]);
    const catalog: CatalogAgent[] = (catalogRows as Row[]).length ? (catalogRows as Row[]).map((r) => ({
      id: String(r.id), name: String(r.name), tagline: String(r.tagline), description: String(r.description ?? ""), icon: String(r.icon), art: String(r.art),
      availability: r.availability as CatalogAgent["availability"], health: r.health as CatalogAgent["health"], appUrl: s(r.app_url),
      capabilities: (r.capabilities as string[]) ?? [], requiredIntegrations: (r.required_integrations as string[]) ?? [], industries: (r.industries as string[]) ?? [], version: String(r.version), sort: n(r.sort),
    })) : CATALOG;
    const staff = staffRows[0]?.role;
    // site. is now a capability of sales.: retired catalog entries and their closed ('migrated') entitlements are
    // never shown as products, for customers or for Forma staff.
    const current = catalog.filter((c) => c.availability !== "retired");
    const snap: Snapshot = { ...(staff ? await this.loadStaff(current, staff) : await this.loadCustomer(current)), joined: Number(joined) || 0 };
    this.state = snap;
    this.subs.forEach((f) => f());
    return snap;
  }

  private async loadCustomer(catalog: CatalogAgent[]): Promise<Snapshot> {
    const mine = await this.api.workspaces();
    const details = await Promise.all(mine.map((w) => this.api.rpc<Row>("portal_workspace", { p_ws: w.id })));
    const orgs: Org[] = details.map((d) => ({ id: String(d.id), name: String(d.name), industry: s(d.industry), language: (d.language as Org["language"]) ?? "pt-BR", timezone: String(d.timezone ?? "America/Sao_Paulo"), currency: (d.currency as Currency) ?? "BRL", status: (d.status as Org["status"]) ?? "active", createdAt: "" }));
    await this.attachLogos(orgs);
    const entitlements: Snapshot["entitlements"] = {};
    const requests: ActivationRequest[] = [];
    for (const d of details) {
      // Fees and limits come only for owners/admins (the database decides); others see none.
      entitlements[String(d.id)] = ((d.agents as Row[]) ?? []).map((a) => ({ agentId: String(a.agent_id), status: a.status as EntStatus, setupFee: n(a.setup_fee), monthlyFee: n(a.monthly_fee), currency: (s(a.currency) ?? s(d.currency) ?? "BRL") as Currency, activatedAt: String(a.activated_at), ...(a.limits ? { limits: a.limits as Record<string, number> } : {}), ...("monthly_fee" in a ? { termsVisible: true } : {}),
        ...(a.cancelled_at ? { cancelledAt: String(a.cancelled_at) } : {}), ...(Array.isArray(a.included_capabilities) ? { includedCapabilities: a.included_capabilities as string[] } : {}),
        ...(Array.isArray(a.extra_capabilities) ? { extraCapabilities: a.extra_capabilities as { id: string; name: string; monthly_fee?: number }[] } : {}),
        ...(a.overage && typeof a.overage === "object" ? { overage: a.overage as Record<string, number> } : {}), ...(a.price_negotiated ? { priceNegotiated: true } : {}) }))
        // site. is now a capability of sales.: its legacy row isn't shown as a separate agent.
        .filter((e) => (e.status as string) !== "migrated" && catalog.some((c) => c.id === e.agentId));
      const reqRows = (d.requests as Row[] | undefined);
      if (reqRows) for (const q of reqRows) requests.push({ id: String(q.id), orgId: String(d.id), agentId: String(q.agent_id), status: q.status as ActivationRequest["status"], kind: (s(q.kind) as ActivationRequest["kind"]) ?? "activation", message: s(q.message), createdAt: String(q.created_at) });
      else for (const id of (d.pending_requests as string[]) ?? []) requests.push({ id: `${d.id}-${id}`, orgId: String(d.id), agentId: id, status: "pending", createdAt: "" });
    }
    const [notifs, updates, reports, integs, billing] = await Promise.all([
      this.get("notifications?select=*&order=created_at.desc&limit=100").catch(() => []),
      this.get("agent_updates?select=*&dismissed_at=is.null&order=priority.desc").catch(() => []),
      this.get("impact_reports?select=*&order=period.desc").catch(() => []),
      this.get("integrations?select=workspace_id,provider,status,last_sync_at,last_checked_at,last_error").catch(() => []),
      this.get("billing_records?select=*&order=created_at.desc").catch(() => []),
    ]);
    // Metrics shown only when backed by data the user can read.
    const metrics: Snapshot["metrics"] = {};
    for (const o of orgs) {
      metrics[o.id] = {};
      if (entitlements[o.id]?.some((e) => e.agentId === "revenue" && e.status === "active")) {
        const [customers, optIn, awaiting] = await Promise.all([
          this.count(`customers?workspace_id=eq.${o.id}&select=id`), this.count(`customers?workspace_id=eq.${o.id}&consent=eq.opt_in&select=id`),
          this.count(`campaigns?workspace_id=eq.${o.id}&status=eq.aguardando_aprovacao&select=id`),
        ]);
        const m: AgentMetric[] = [{ label: "Customers in your base", value: customers, kind: "count", measured: true }, { label: "Awaiting approval", value: awaiting, kind: "count", measured: true }];
        if (customers) m.push({ label: "Authorized WhatsApp", value: optIn, kind: "count", measured: true });
        metrics[o.id].revenue = m;
      }
    }
    return {
      mode: "live",
      me: { id: "", email: this.email, name: this.email.split("@")[0], memberships: mine.map((w) => ({ orgId: w.id, role: w.role as Role })) },
      catalog, orgs, entitlements, requests, metrics,
      notifications: (notifs as Row[]).map(mapNotif), updates: (updates as Row[]).map(mapUpdate), reports: (reports as Row[]).map(mapReport),
      integrations: (integs as Row[]).map(mapIntegration), billing: (billing as Row[]).map(mapBilling),
      usage: [], invites: [], audit: [], members: {},
    };
  }

  private async loadStaff(catalog: CatalogAgent[], staff: StaffRole): Promise<Snapshot> {
    const [rows, reqs, invites, billing, usage, audit, integs] = await Promise.all([
      this.api.rpc<Row[]>("admin_workspaces"),
      this.get("activation_requests?select=*&order=created_at.desc").catch(() => []),
      this.get("workspace_invites?select=*&order=created_at.desc").catch(() => []),
      this.get("billing_records?select=*&order=created_at.desc").catch(() => []),
      this.get("usage_events?select=*&order=at.desc&limit=2000").catch(() => []),
      this.api.rpc<Row[]>("admin_activity", { p_limit: 300 }).catch(() => []),
      this.get("integrations?select=workspace_id,provider,status,last_sync_at,last_checked_at,last_error").catch(() => []),
    ]);
    const orgs: Org[] = rows.map((r) => ({ id: String(r.id), name: String(r.name), industry: s(r.industry), language: "pt-BR", timezone: "America/Sao_Paulo", currency: (r.currency as Currency) ?? "BRL", status: (r.status as Org["status"]) ?? "active", planName: s(r.plan_name), createdAt: String(r.created_at), memberCount: n(r.members) }));
    await this.attachLogos(orgs);
    const entitlements: Snapshot["entitlements"] = {};
    for (const r of rows) entitlements[String(r.id)] = ((r.agents as Row[]) ?? [])
      .filter((a) => a.status !== "migrated" && catalog.some((c) => c.id === a.agent_id))
      .map((a) => ({ agentId: String(a.agent_id), status: a.status as EntStatus, setupFee: 0, monthlyFee: n(a.monthly_fee), currency: (a.currency as Currency) ?? "BRL", activatedAt: "" }));
    return {
      mode: "live",
      me: { id: "", email: this.email, name: this.email.split("@")[0], staff, memberships: [] },
      catalog, orgs, entitlements, metrics: {}, notifications: [], updates: [], reports: [],
      requests: (reqs as Row[]).map((r) => ({ id: String(r.id), orgId: String(r.workspace_id), agentId: String(r.agent_id), message: s(r.message), status: r.status as ActivationRequest["status"], createdAt: String(r.created_at) })),
      invites: (invites as Row[]).map((r): Invite => ({ id: String(r.id), orgId: String(r.workspace_id), email: String(r.email), role: r.role as Role, createdAt: String(r.created_at), acceptedAt: s(r.accepted_at) })),
      billing: (billing as Row[]).map(mapBilling),
      usage: (usage as Row[]).map((r): UsageEvent => ({ orgId: String(r.workspace_id), agentId: s(r.agent_id), kind: r.kind as UsageEvent["kind"], quantity: n(r.quantity), unit: String(r.unit), cost: n(r.cost), currency: r.currency as Currency, paidBy: r.paid_by as UsageEvent["paidBy"], measured: Boolean(r.measured), at: String(r.at), note: s(r.note) })),
      audit: (audit as Row[]).map((r): AuditEntry => ({ at: String(r.at), actor: String(r.actor_type), action: String(r.action), target: s(r.target), orgId: s(r.workspace_id) })),
      integrations: (integs as Row[]).map(mapIntegration),
      members: {},
    };
  }

  async createWorkspace(w: NewWorkspace) {
    const id = await this.api.rpc<string>("admin_create_workspace", { p: { name: w.name, legal_name: w.legalName, industry: w.industry, language: w.language, timezone: w.timezone, currency: w.currency, plan_name: w.planName } });
    for (const a of w.agents) await this.api.rpc("admin_set_agent", { p_ws: id, p_agent: a.agentId, p_status: "active", p_setup_fee: a.setupFee, p_monthly_fee: a.monthlyFee, p_currency: w.currency });
    await this.api.rpc("agency_set_limits", { ws: id, p_limits: { monthly_messages: w.limits.monthlyMessages, monthly_cost_budget: w.limits.monthlyCostBudget }, p_features: null }).catch(() => undefined);
    await this.invite(id, w.adminEmail, "owner");
    await this.load();
    return id;
  }
  async invite(orgId: string, email: string, role: Role) {
    await this.api.rpc("admin_invite", { p_ws: orgId, p_email: email, p_role: role });
    // Sends the secure sign-in invitation e-mail (server-side, service role never reaches the browser).
    const r = await fetch("/api/admin/invite", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${await this.token()}` }, body: JSON.stringify({ workspaceId: orgId, email }) }).catch(() => null);
    const out = r ? await r.json().catch(() => ({})) as { sent?: string; existing?: boolean; error?: string } : { error: "network" };
    return { existing: Boolean(out.existing), emailed: Boolean(out.sent) };
  }
  async setAgent(orgId: string, agentId: string, status: EntStatus | null, p: { setupFee?: number; monthlyFee?: number; currency?: Currency } = {}) {
    await this.api.rpc("admin_set_agent", { p_ws: orgId, p_agent: agentId, p_status: status, p_setup_fee: p.setupFee ?? null, p_monthly_fee: p.monthlyFee ?? null, p_currency: p.currency ?? null });
    await this.load();
  }
  async enterWorkspace(orgId: string) { await this.api.rpc("staff_join_workspace", { p_ws: orgId }); }
  async setWorkspaceStatus(orgId: string, status: Org["status"]) { await this.api.rpc("admin_set_workspace_status", { p_ws: orgId, p_status: status }); await this.load(); }
  async decideRequest(id: string, approve: boolean) { await this.api.rpc("admin_decide_request", { p_id: id, p_approve: approve }); await this.load(); }
  async requestActivation(orgId: string, agentId: string, message?: string) { await this.api.rpc("request_activation", { p_ws: orgId, p_agent: agentId, p_message: message ?? null }); await this.load(); }
  async openAgent(orgId: string, agentId: string) { return this.api.rpc<string>("open_agent", { p_ws: orgId, p_agent: agentId }); }
  async overview(orgId: string, days: number) { return this.api.rpc<Overview>("workspace_overview", { p_ws: orgId, p_days: days }); }
  async impact(orgId: string, from: string, to: string) { return this.api.rpc<Impact>("workspace_impact", { p_ws: orgId, p_from: from, p_to: to }); }
  async siteDashboard(orgId: string, from: string, to: string) { return this.api.rpc<SiteDashboard | null>("site_dashboard", { p_ws: orgId, p_from: from, p_to: to }); }
  async flows(): Promise<WorkspaceFlow[]> {
    const rows = await this.api.rpc<Row[]>("admin_flows");
    return rows.map((r) => ({ id: String(r.id), orgId: String(r.workspace_id), templateId: String(r.template_id), version: n(r.template_version), params: (r.params as Record<string, unknown>) ?? {}, status: r.status as WorkspaceFlow["status"], updatedAt: String(r.updated_at) }));
  }
  async applyFlow(orgId: string, templateId: string, version: number, params: Record<string, unknown>, status: "active" | "paused") {
    await this.api.rpc("admin_apply_flow", { p_ws: orgId, p_template: templateId, p_version: version, p_params: params, p_status: status });
  }
  async setFlowStatus(id: string, status: WorkspaceFlow["status"]) { await this.api.rpc("admin_set_flow_status", { p_id: id, p_status: status }); }
  async whatsapp<T>(orgId: string, action: string, query: Record<string, string> = {}, post?: Record<string, unknown>): Promise<T> {
    const auth = { authorization: `Bearer ${await this.token()}` };
    const r = post
      ? await fetch(`/api/whatsapp/${encodeURIComponent(action)}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ ...post, ws: orgId }) })
      : await fetch(`/api/whatsapp/${encodeURIComponent(action)}?${new URLSearchParams({ ...query, ws: orgId })}`, { headers: auth });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    return j as T;
  }
  async logCommercial(orgId: string, agentId: string | null, event: "agent_viewed" | "demo_opened" | "bundle_viewed") { await this.api.rpc("log_commercial_event", { p_ws: orgId, p_agent: agentId, p_event: event }).catch(() => undefined); }
  async markRead(orgId: string, ids?: string[]) { await this.api.rpc("mark_notifications_read", { p_ws: orgId, p_ids: ids ?? null }); await this.load(); }
  async addBilling(orgId: string, r: Omit<BillingRecord, "id" | "orgId" | "createdAt">) {
    await this.api.rpc("admin_add_billing", { p_ws: orgId, p: { kind: r.kind, description: r.description, amount: r.amount, currency: r.currency, status: r.status, due_date: r.dueDate ?? null, paid_at: r.paidAt ?? null } });
    await this.load();
  }
  async addUsage(orgId: string, u: Omit<UsageEvent, "orgId">) {
    await this.api.rpc("admin_add_usage", { p_ws: orgId, p: { agent_id: u.agentId ?? null, kind: u.kind, quantity: u.quantity, unit: u.unit, cost: u.cost, currency: u.currency, paid_by: u.paidBy, measured: u.measured, note: u.note ?? null } });
    await this.load();
  }
  private async attachLogos(orgs: Org[]) {
    const logos = await Promise.all(orgs.map((o) => this.api.rpc<string | null>("workspace_logo", { p_ws: o.id }).catch(() => null)));
    orgs.forEach((o, i) => { if (logos[i]) o.logo = logos[i]!; });
  }
  async setLogo(orgId: string, dataUrl: string | null) { await this.api.rpc("set_workspace_logo", { p_ws: orgId, p_logo: dataUrl }); await this.load(); }
  async setCatalog(a: CatalogAgent) {
    const body = { id: a.id, name: a.name, tagline: a.tagline, description: a.description, icon: a.icon, art: a.art, availability: a.availability, app_url: a.appUrl ?? null, capabilities: a.capabilities, required_integrations: a.requiredIntegrations, industries: a.industries, version: a.version, sort: a.sort };
    const res = await fetch(`${SUPABASE_URL}/rest/v1/agent_catalog?on_conflict=id`, { method: "POST", headers: { apikey: SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${await this.token()}`, "content-type": "application/json", prefer: "resolution=merge-duplicates" }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(res.status === 403 || res.status === 401 ? "Only Forma super admins can edit the registry." : `HTTP ${res.status}`);
    await this.load();
  }
}

const mapNotif = (r: Row): Notification => ({ id: String(r.id), orgId: String(r.workspace_id), kind: r.kind as Notification["kind"], title: String(r.title), body: s(r.body), href: s(r.href), createdAt: String(r.created_at), readAt: s(r.read_at) });
const mapUpdate = (r: Row): AgentUpdate => ({ id: String(r.id), orgId: String(r.workspace_id), agentId: String(r.agent_id), title: String(r.title), body: s(r.body), impact: s(r.impact), href: s(r.href), priority: n(r.priority), needsDecision: Boolean(r.needs_decision), createdAt: String(r.created_at) });
const mapReport = (r: Row): ImpactReport => {
  const m = (r.metrics as Row) ?? {};
  return { id: String(r.id), orgId: String(r.workspace_id), period: String(r.period).slice(0, 7), agentId: s(r.agent_id), summary: String(r.summary ?? ""), metrics: (m.items as ImpactReport["metrics"]) ?? [], recommendations: (m.recommendations as string[]) ?? [], history: (m.history as ImpactReport["history"]) ?? [] };
};
const mapIntegration = (r: Row): Integration => ({ orgId: String(r.workspace_id), provider: String(r.provider), status: INT_STATUS[String(r.status)] ?? "not_configured", lastSyncAt: s(r.last_sync_at) ?? s(r.last_checked_at), lastError: s(r.last_error) });
const mapBilling = (r: Row): BillingRecord => ({ id: String(r.id), orgId: String(r.workspace_id), kind: r.kind as BillingRecord["kind"], description: String(r.description), amount: n(r.amount), currency: r.currency as Currency, status: r.status as BillingRecord["status"], dueDate: s(r.due_date), paidAt: s(r.paid_at), createdAt: String(r.created_at) });
