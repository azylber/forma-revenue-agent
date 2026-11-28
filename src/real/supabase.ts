// Minimal Supabase client for real workspaces (no SDK): e-mail link sign-in, session refresh, RPC and reads.
// Only the PUBLISHABLE key lives here — it is public by design; every read and write is checked by RLS in the
// database. The session (tokens only) is kept in localStorage; customer data is NEVER written to the browser.
import type { OrderRow } from "../domain/orders-import";
import type { ConsentSource, ConsentStatus, Customer, Order } from "../domain/types";

export const SUPABASE_URL = "https://fhpldqsybyvmlvrxdaxg.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_BjgLxOhiY-Ff64AHPLpbjA_1fIueW2H";
const SESSION_KEY = "forma-session-v1";

export interface Session { accessToken: string; refreshToken: string; expiresAt: number; email?: string }
export interface Workspace { id: string; name: string; role: "owner" | "admin" | "operator" | "viewer"; is_demo: boolean; real_sending: boolean }
export interface ImportResult { inserted: number; updated: number; skipped: number; removed?: number }

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const base = (extra: Record<string, string> = {}) => ({ apikey: SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json", ...extra });

/** Reads the tokens Supabase puts in the URL after the e-mail link (#access_token=…), or an error. */
export type LinkType = "signup" | "invite" | "recovery" | "magiclink" | "email_change" | string;
export function sessionFromUrlHash(hash: string, now = Date.now()): (Session & { linkType?: LinkType }) | { error: string } | null {
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  if (h.get("error_description") || h.get("error")) return { error: h.get("error_description") || h.get("error") || "erro" };
  const at = h.get("access_token"), rt = h.get("refresh_token");
  if (!at || !rt) return null;
  return { accessToken: at, refreshToken: rt, expiresAt: now + Number(h.get("expires_in") || 3600) * 1000, email: emailFromJwt(at), linkType: h.get("type") ?? undefined };
}

export function emailFromJwt(token: string): string | undefined {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.email === "string" ? p.email : undefined;
  } catch { return undefined; }
}

export function loadSession(): Session | null {
  try { const s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); return s?.accessToken ? s : null; } catch { return null; }
}
export function saveSession(s: Session | null) {
  try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* private mode */ }
}

async function check(res: Response): Promise<Response> {
  if (res.ok) return res;
  let msg = `HTTP ${res.status}`;
  try { const j = await res.json(); msg = j.message || j.msg || j.error_description || j.error || msg; } catch { /* not json */ }
  throw new ApiError(msg, res.status);
}

/** Sends the sign-in link. New e-mails get an account; access to data still requires workspace membership. */
export async function sendLoginLink(email: string, redirectTo: string): Promise<void> {
  await check(await fetch(`${SUPABASE_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST", headers: base(), body: JSON.stringify({ email: email.trim().toLowerCase(), create_user: true }),
  }));
}

const toSession = (j: { access_token: string; refresh_token: string; expires_in: number; user?: { email?: string } }): Session =>
  ({ accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + j.expires_in * 1000, email: j.user?.email ?? emailFromJwt(j.access_token) });

/** E-mail + password sign-in. */
export async function signInWithPassword(email: string, password: string): Promise<Session> {
  const res = await check(await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: base(), body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  }));
  return toSession(await res.json());
}

/** New account with a password. Returns a session only when e-mail confirmation is off; otherwise the person confirms by e-mail. */
export async function signUp(email: string, password: string, redirectTo: string, data: Record<string, string> = {}): Promise<Session | null> {
  const res = await check(await fetch(`${SUPABASE_URL}/auth/v1/signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST", headers: base(), body: JSON.stringify({ email: email.trim().toLowerCase(), password, data }),
  }));
  const j = await res.json();
  return j.access_token ? toSession(j) : null;
}

/** "Forgot my password" / first access: e-mails a link that signs the person in so they can set a password. */
export async function sendPasswordReset(email: string, redirectTo: string): Promise<void> {
  await check(await fetch(`${SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST", headers: base(), body: JSON.stringify({ email: email.trim().toLowerCase() }),
  }));
}

/** Sends the account confirmation e-mail again. */
export async function resendSignup(email: string, redirectTo: string): Promise<void> {
  await check(await fetch(`${SUPABASE_URL}/auth/v1/resend?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST", headers: base(), body: JSON.stringify({ type: "signup", email: email.trim().toLowerCase() }),
  }));
}

/** Sets (or changes) the signed-in person's password, optionally with profile data (full name). */
export async function setPassword(s: Session, password: string, data?: Record<string, string>): Promise<void> {
  await check(await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: "PUT", headers: base({ authorization: `Bearer ${s.accessToken}` }), body: JSON.stringify(data ? { password, data } : { password }),
  }));
}

export async function refresh(s: Session): Promise<Session> {
  const res = await check(await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST", headers: base(), body: JSON.stringify({ refresh_token: s.refreshToken }),
  }));
  const j = await res.json();
  return { accessToken: j.access_token, refreshToken: j.refresh_token, expiresAt: Date.now() + j.expires_in * 1000, email: j.user?.email ?? s.email };
}

export async function signOut(s: Session) {
  try { await fetch(`${SUPABASE_URL}/auth/v1/logout`, { method: "POST", headers: base({ authorization: `Bearer ${s.accessToken}` }) }); } catch { /* offline: local sign-out still happens */ }
  saveSession(null);
}

/** Authenticated calls. Refreshes the token shortly before it expires. */
export class Api {
  constructor(private session: Session, private onSession: (s: Session | null) => void) {}
  private async token(): Promise<string> {
    if (this.session.expiresAt - Date.now() < 60_000) {
      try { this.session = await refresh(this.session); saveSession(this.session); this.onSession(this.session); }
      catch (e) { saveSession(null); this.onSession(null); throw e; }
    }
    return this.session.accessToken;
  }
  accessToken() { return this.token(); }
  async rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const res = await check(await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: base({ authorization: `Bearer ${await this.token()}` }), body: JSON.stringify(args) }));
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  workspaces() { return this.rpc<Workspace[]>("my_workspaces"); }
  createWorkspace(name: string) { return this.rpc<string>("create_workspace", { p_name: name, p_industry: "alimentacao" }); }
  addMember(ws: string, email: string, role: Workspace["role"]) { return this.rpc<void>("add_member", { p_ws: ws, p_email: email, p_role: role }); }
  isStaff() { return this.rpc<boolean>("is_agency_staff"); }

  /** All customers of a workspace, 1000 per request. RLS guarantees only this tenant's rows come back. */
  async customers(ws: string, onProgress?: (n: number) => void): Promise<Customer[]> {
    const out: Customer[] = [];
    for (let from = 0; ; from += 1000) {
      const res = await check(await fetch(
        `${SUPABASE_URL}/rest/v1/customers?workspace_id=eq.${encodeURIComponent(ws)}&select=id,name,phone_e164,consent,consent_source,consent_at,opt_out_at,tags,imported_stats,created_at&order=created_at.asc,id.asc`,
        { headers: base({ authorization: `Bearer ${await this.token()}`, range: `${from}-${from + 999}` }) },
      ));
      const rows = (await res.json()) as DbCustomer[];
      out.push(...rows.map(fromDb));
      onProgress?.(out.length);
      if (rows.length < 1000) return out;
    }
  }

  /** All orders of a workspace (no line items), 1000 per request. */
  async orders(ws: string): Promise<Order[]> {
    const out: Order[] = [];
    for (let from = 0; ; from += 1000) {
      const res = await check(await fetch(
        `${SUPABASE_URL}/rest/v1/orders?workspace_id=eq.${encodeURIComponent(ws)}&select=id,customer_id,ordered_at,total&order=ordered_at.asc,id.asc`,
        { headers: base({ authorization: `Bearer ${await this.token()}`, range: `${from}-${from + 999}` }) },
      ));
      const rows = (await res.json()) as { id: string; customer_id: string; ordered_at: string; total: number | string }[];
      out.push(...rows.map((r) => ({ id: r.id, customerId: r.customer_id, date: r.ordered_at.slice(0, 10), total: Number(r.total), items: [] })));
      if (rows.length < 1000) return out;
    }
  }

  /** Sends orders in chunks of 500; cancelled codes go with the first chunk. */
  async importOrders(ws: string, rows: OrderRow[], cancelled: string[], onProgress?: (done: number) => void): Promise<ImportResult> {
    const total: ImportResult = { inserted: 0, updated: 0, skipped: 0, removed: 0 };
    const chunks = Math.max(1, Math.ceil(rows.length / 500));
    for (let k = 0; k < chunks; k++) {
      const part = rows.slice(k * 500, k * 500 + 500).map((o) => ({ external_id: o.externalId, customer_id: o.customerId, ordered_at: o.orderedAt, total: o.total, channel: o.channel ?? null, kind: o.kind ?? null }));
      const r = await this.rpc<ImportResult>("import_orders", { p_ws: ws, p_rows: part, p_cancelled: k === 0 ? cancelled.slice(0, 5000) : [] });
      total.inserted += r.inserted; total.updated += r.updated; total.skipped += r.skipped; total.removed! += r.removed ?? 0;
      onProgress?.(Math.min((k + 1) * 500, rows.length));
    }
    return total;
  }

  /** Sends the validated import in chunks; the database applies the consent rules again. */
  async importCustomers(ws: string, customers: Customer[], onProgress?: (done: number) => void): Promise<ImportResult> {
    const total: ImportResult = { inserted: 0, updated: 0, skipped: 0 };
    for (let i = 0; i < customers.length; i += 500) {
      const r = await this.rpc<ImportResult>("import_customers", { p_ws: ws, p_rows: customers.slice(i, i + 500).map(toImportRow) });
      total.inserted += r.inserted; total.updated += r.updated; total.skipped += r.skipped;
      onProgress?.(Math.min(i + 500, customers.length));
    }
    return total;
  }
}

interface DbCustomer {
  id: string; name: string; phone_e164: string; consent: ConsentStatus; consent_source: string | null; consent_at: string | null;
  opt_out_at: string | null; tags: string[]; imported_stats: Customer["importedStats"] | null; created_at: string;
}

const SOURCES: ConsentSource[] = ["checkout_site", "whatsapp", "balcao", "importacao", "formulario", "desconhecida"];

export function fromDb(r: DbCustomer): Customer {
  return {
    id: r.id, name: r.name, phone: r.phone_e164, consent: r.consent,
    consentSource: (SOURCES as string[]).includes(r.consent_source ?? "") ? (r.consent_source as ConsentSource) : "desconhecida",
    consentAt: r.consent_at ?? undefined, optOutAt: r.opt_out_at ?? undefined, tags: r.tags ?? [],
    createdAt: r.created_at, importedStats: r.imported_stats ?? undefined,
  };
}

export function toImportRow(c: Customer) {
  return {
    name: c.name, phone: c.phone, consent: c.consent, consent_source: c.consentSource, tags: c.tags,
    stats: c.importedStats ? { lastPurchase: c.importedStats.lastPurchase, totalPurchases: c.importedStats.totalPurchases, lifetimeSpend: c.importedStats.lifetimeSpend } : null,
  };
}
