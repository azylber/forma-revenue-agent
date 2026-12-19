// Forma Workspace (customers) + Forma Control (Forma staff): shared model.
// Mirrors supabase/migrations/20261128000001_portal.sql. The demo source and the Supabase source both
// produce a Snapshot; the UI never knows which one it is reading, except to label simulated data.

export type Availability = "available" | "early_access" | "coming_soon" | "retired";
export type Health = "operational" | "degraded" | "not_operational";
export type EntStatus = "active" | "paused" | "suspended" | "migrated";
export type Role = "owner" | "admin" | "operator" | "viewer";
export type StaffRole = "admin" | "support";
export type Lang = "en" | "pt-BR";
export type Currency = "BRL" | "USD" | "EUR" | "GBP";

export interface CatalogAgent {
  id: string; name: string; tagline: string; description: string; icon: string; art: string;
  availability: Availability; health: Health; appUrl?: string; capabilities: string[]; requiredIntegrations: string[];
  industries: string[]; version: string; sort: number;
}
export interface Entitlement { agentId: string; status: EntStatus; setupFee: number; monthlyFee: number; currency: Currency; activatedAt: string; config?: Record<string, unknown>; limits?: Record<string, number>; termsVisible?: boolean; cancelledAt?: string; includedCapabilities?: string[]; extraCapabilities?: { id: string; name: string; monthly_fee?: number }[]; overage?: Record<string, number>; priceNegotiated?: boolean }
export interface Org {
  id: string; name: string; industry?: string; language: Lang; timezone: string; currency: Currency;
  status: "active" | "paused" | "suspended"; planName?: string; legalName?: string; createdAt: string; memberCount?: number; logo?: string;
}
export interface Me { id: string; email: string; name: string; staff?: StaffRole; memberships: { orgId: string; role: Role }[] }
export interface Notification { id: string; orgId: string; kind: "approval" | "recommendation" | "task" | "integration" | "report" | "alert"; title: string; body?: string; href?: string; createdAt: string; readAt?: string }
export interface AgentUpdate { id: string; orgId: string; agentId: string; title: string; body?: string; impact?: string; href?: string; priority: number; needsDecision: boolean; createdAt: string }
export interface AgentMetric { label: string; value: number; kind: "count" | "money" | "hours"; currency?: Currency; measured: boolean }
export type IntegrationStatus = "connected" | "error" | "disconnected" | "manual" | "not_configured";
export interface Integration { orgId: string; provider: string; status: IntegrationStatus; lastSyncAt?: string; lastError?: string; detail?: string }
export interface UsageEvent { orgId: string; agentId?: string; kind: "llm" | "whatsapp" | "processing" | "storage" | "third_party" | "other"; quantity: number; unit: string; cost: number; currency: Currency; paidBy: "forma" | "customer"; measured: boolean; at: string; note?: string }
export interface BillingRecord { id: string; orgId: string; kind: "setup_fee" | "recurring" | "usage_passthrough" | "payment" | "credit"; description: string; amount: number; currency: Currency; status: "scheduled" | "invoiced" | "paid" | "overdue" | "void"; dueDate?: string; paidAt?: string; createdAt: string }
export interface ReportMetric { label: string; value: number; kind: "count" | "money" | "hours" | "percent"; measured: boolean; note?: string }
export interface ImpactReport { id: string; orgId: string; period: string; agentId?: string; metrics: ReportMetric[]; summary: string; recommendations: string[]; history?: { period: string; value: number }[] }
export interface ActivationRequest { id: string; orgId: string; agentId: string; message?: string; status: "pending" | "approved" | "declined"; kind?: "activation" | "interest"; createdAt: string; by?: string }
/** Value overview for a workspace. Three classes are never mixed: confirmed outcomes, recorded activity, estimates.
 *  A metric absent from the lists has no data source; value 0 means it was measured as zero. */
export interface OverviewMetric { agent: string | null; id: string; value: number; unit: "count" | "money"; source?: string }
export interface AttentionItem { agent: string | null; id: string; value: number; href: string; provider?: string; at?: string }
export interface RecentItem { at: string; agent: string; kind: string; text: string }
export interface Overview { days: number; confirmed: OverviewMetric[]; activity: OverviewMetric[]; estimated: OverviewMetric[]; attention: AttentionItem[]; agents: Record<string, Record<string, unknown>>; recent: RecentItem[]; illustrative?: boolean }
/** Forma Impact Engine (per agent, per period). value null = not available for this workspace (see reason). */
export type MetricClass = "activity" | "outcome" | "estimate";
export interface ImpactMetric { id: string; class: MetricClass; unit: "count" | "money" | "percent"; value: number | null; prev?: number | null; reason?: "not_instrumented" | "whatsapp_not_connected"; unvalued?: number; state?: boolean }
export interface AgentImpact { metrics: ImpactMetric[]; ever: boolean; last: string | null; state?: Record<string, unknown> }
export interface Impact { from: string; to: string; agents: Record<string, AgentImpact>; attention: AttentionItem[]; recent: RecentItem[]; illustrative?: boolean }
export interface SiteOrder { at: string; value: number | null; items: { id: string; name: string; qty: number; price: number }[] | null }
export interface SiteDashboard {
  client: string; site: string | null; whatsapp: string | null; last_seen: string | null; last_event: string | null; metrics: ImpactMetric[];
  funnel: { opened: number; interacted: number; products: number; built: number; whatsapp: number }; orders: SiteOrder[];
  menu: { status: "ok" | "held"; fetched_at: string | null; checked_at: string | null; products: number; problems: string[]; changes: string[] } | null; illustrative?: boolean;
}
export interface Invite { id: string; orgId: string; email: string; role: Role; createdAt: string; acceptedAt?: string }
export interface AuditEntry { at: string; actor: string; action: string; target?: string; orgId?: string; detail?: string }

export interface Snapshot {
  mode: "demo" | "live";
  /** Invitations accepted when this snapshot was loaded (access granted to new organizations just now). */
  joined?: number;
  me: Me;
  catalog: CatalogAgent[];
  orgs: Org[];
  entitlements: Record<string, Entitlement[]>;
  notifications: Notification[];
  updates: AgentUpdate[];
  metrics: Record<string, Record<string, AgentMetric[]>>; // org -> agent -> metrics
  integrations: Integration[];
  usage: UsageEvent[];
  billing: BillingRecord[];
  reports: ImpactReport[];
  requests: ActivationRequest[];
  invites: Invite[];
  audit: AuditEntry[];
  members: Record<string, { email: string; role: Role; name?: string }[]>;
}

export interface NewWorkspace {
  name: string; legalName?: string; industry?: string; language: Lang; timezone: string; currency: Currency;
  adminEmail: string; agents: { agentId: string; setupFee: number; monthlyFee: number }[]; limits: { monthlyMessages: number; monthlyCostBudget: number };
  integrations: string[]; planName?: string;
}

/** Everything the portals can do. Demo and live implement the same contract. */
export interface PortalActions {
  createWorkspace(w: NewWorkspace): Promise<string>;
  invite(orgId: string, email: string, role: Role): Promise<{ existing: boolean; emailed: boolean } | void>;
  setAgent(orgId: string, agentId: string, status: EntStatus | null, pricing?: { setupFee?: number; monthlyFee?: number; currency?: Currency }): Promise<void>;
  setWorkspaceStatus(orgId: string, status: Org["status"]): Promise<void>;
  /** Equipe da Forma: entra no workspace do cliente como admin, para operar os agentes por lá. */
  enterWorkspace(orgId: string): Promise<void>;
  decideRequest(id: string, approve: boolean): Promise<void>;
  requestActivation(orgId: string, agentId: string, message?: string): Promise<void>;
  openAgent(orgId: string, agentId: string): Promise<string>; // resolves to the app URL, rejects when not enabled
  markRead(orgId: string, ids?: string[]): Promise<void>;
  addBilling(orgId: string, r: Omit<BillingRecord, "id" | "orgId" | "createdAt">): Promise<void>;
  addUsage(orgId: string, u: Omit<UsageEvent, "orgId">): Promise<void>;
  setCatalog(a: CatalogAgent): Promise<void>;
  setLogo(orgId: string, dataUrl: string | null): Promise<void>;
  overview(orgId: string, days: number): Promise<Overview>;
  impact(orgId: string, from: string, to: string): Promise<Impact>;
  siteDashboard(orgId: string, from: string, to: string): Promise<SiteDashboard | null>;
  /** Modelos aplicados por empresa (só equipe da Forma). */
  flows(): Promise<WorkspaceFlow[]>;
  applyFlow(orgId: string, templateId: string, version: number, params: Record<string, unknown>, status: "active" | "paused"): Promise<void>;
  setFlowStatus(id: string, status: WorkspaceFlow["status"]): Promise<void>;
  /** Sales → WhatsApp panel. GET when `post` is absent (query params), POST otherwise. */
  whatsapp<T = unknown>(orgId: string, action: string, query?: Record<string, string>, post?: Record<string, unknown>): Promise<T>;
  logCommercial(orgId: string, agentId: string | null, event: "agent_viewed" | "demo_opened" | "bundle_viewed"): Promise<void>;
}

export const isStaff = (me: Me) => Boolean(me.staff);
export const roleIn = (me: Me, orgId: string) => me.memberships.find((m) => m.orgId === orgId)?.role;
export interface WorkspaceFlow { id: string; orgId: string; templateId: string; version: number; params: Record<string, unknown>; status: "active" | "paused" | "archived"; updatedAt: string }

export const activeAgents = (s: Snapshot, orgId: string) => (s.entitlements[orgId] ?? []).filter((e) => e.status === "active");

/** Catalog card state for a customer: what the card shows and which CTA it gets. */
export type CardState = "active" | "paused" | "requested" | "locked" | "early_access" | "coming_soon";
export function cardState(s: Snapshot, orgId: string, a: CatalogAgent): CardState {
  const ent = (s.entitlements[orgId] ?? []).find((e) => e.agentId === a.id);
  if (ent?.status === "active") return "active";
  if (ent) return "paused";
  if (s.requests.some((r) => r.orgId === orgId && r.agentId === a.id && r.status === "pending")) return "requested";
  if (a.availability === "available") return "locked";
  if (a.availability === "retired") return "coming_soon";
  return a.availability;
}

/** Catalog order for a customer: active first, then relevant to their industry, then the rest. */
export function rankCatalog(s: Snapshot, org: Org): CatalogAgent[] {
  const score = (a: CatalogAgent) => {
    const st = cardState(s, org.id, a);
    return (st === "active" ? 0 : st === "paused" ? 1 : 10) + (org.industry && a.industries.includes(org.industry) ? 0 : 3) + (a.availability === "coming_soon" ? 2 : 0) + a.sort / 100;
  };
  return [...s.catalog].sort((a, b) => score(a) - score(b));
}

/** Most relevant update per org: pending decisions first, then priority, then recency. Active agents only. */
export function rankUpdates(s: Snapshot, orgId: string): AgentUpdate[] {
  const active = new Set(activeAgents(s, orgId).map((e) => e.agentId));
  return s.updates
    .filter((u) => u.orgId === orgId && active.has(u.agentId))
    .sort((a, b) => Number(b.needsDecision) - Number(a.needsDecision) || b.priority - a.priority || b.createdAt.localeCompare(a.createdAt));
}

/** MRR per currency (no FX conversion is invented). */
export function mrrByCurrency(s: Snapshot, orgIds?: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [org, ents] of Object.entries(s.entitlements)) {
    if (orgIds && !orgIds.includes(org)) continue;
    for (const e of ents) if (e.status === "active") out[e.currency] = (out[e.currency] ?? 0) + e.monthlyFee;
  }
  return out;
}

/** Costs paid by Forma, split into measured and estimated, per currency, within a window. */
export function costs(s: Snapshot, opts: { orgId?: string; sinceDays?: number; now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const since = new Date(now.getTime() - (opts.sinceDays ?? 30) * 86_400_000).toISOString();
  const out = { measured: {} as Record<string, number>, estimated: {} as Record<string, number>, customerPaid: {} as Record<string, number> };
  for (const u of s.usage) {
    if (u.at < since || (opts.orgId && u.orgId !== opts.orgId)) continue;
    const bucket = u.paidBy === "customer" ? out.customerPaid : u.measured ? out.measured : out.estimated;
    bucket[u.currency] = (bucket[u.currency] ?? 0) + u.cost;
  }
  return out;
}
