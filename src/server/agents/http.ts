// Shared server helpers for the Rights and Contract Intelligence functions.
//
// Security model: every request carries the user's Supabase token. We first ask the database, WITH THAT TOKEN,
// whether the caller may use the agent in that workspace (agent_access → RLS + entitlement). Only then do we
// use the service role, and only for writes the user may not do directly (provider results, AI output,
// usage records). Provider keys and the service role key never leave the server.

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }

export type AgentId = "rights" | "contract-intelligence" | "sales";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export interface Ctx { ws: string; role: string; userId: string; token: string; db: Db }
type FetchFn = typeof fetch;

export function env() {
  const url = process.env.SUPABASE_URL, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anon = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY ?? service;
  if (!url || !service) throw new HttpError(503, "server not configured");
  return { url, service, anon: anon! };
}

/** Authorizes the caller for an agent in a workspace. `write` requires owner/admin/operator. */
export async function authorize(req: Request, ws: unknown, agent: AgentId, write: boolean, f: FetchFn = fetch): Promise<Ctx> {
  if (!isUuid(ws)) throw new HttpError(400, "invalid workspace");
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) throw new HttpError(401, "unauthorized");
  const { url, anon, service } = env();
  const user = await f(`${url}/auth/v1/user`, { headers: { apikey: anon, authorization: `Bearer ${token}` } });
  if (!user.ok) throw new HttpError(401, "unauthorized");
  const { id: userId } = (await user.json()) as { id: string };
  const res = await f(`${url}/rest/v1/rpc/agent_access`, {
    method: "POST", headers: { apikey: anon, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ p_ws: ws, p_agent: agent }),
  });
  if (!res.ok) throw new HttpError(403, "agent not enabled for this workspace");
  const role = String(await res.json());
  if (write && !["owner", "admin", "operator"].includes(role)) throw new HttpError(403, "read-only role");
  return { ws, role, userId, token, db: new Db(url, service, f) };
}

/** Minimal PostgREST / Storage client with the service role. Always filter by workspace explicitly. */
export class Db {
  constructor(private url: string, private key: string, private f: FetchFn = fetch) {}
  private h(extra: Record<string, string> = {}) { return { apikey: this.key, authorization: `Bearer ${this.key}`, ...extra }; }
  async select<T>(path: string): Promise<T[]> {
    const r = await this.f(`${this.url}/rest/v1/${path}`, { headers: this.h() });
    if (!r.ok) throw new HttpError(502, `db select failed (${r.status})`);
    return (await r.json()) as T[];
  }
  async one<T>(path: string): Promise<T> {
    const rows = await this.select<T>(path);
    if (!rows.length) throw new HttpError(404, "not found");
    return rows[0];
  }
  async insert<T>(table: string, rows: unknown, opts: { upsert?: string } = {}): Promise<T[]> {
    const q = opts.upsert ? `?on_conflict=${opts.upsert}` : "";
    const r = await this.f(`${this.url}/rest/v1/${table}${q}`, {
      method: "POST", headers: this.h({ "content-type": "application/json", prefer: `return=representation${opts.upsert ? ",resolution=ignore-duplicates" : ""}` }), body: JSON.stringify(rows),
    });
    if (!r.ok) throw new HttpError(502, `db insert failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as T[];
  }
  async update(table: string, filter: string, patch: unknown): Promise<void> {
    const r = await this.f(`${this.url}/rest/v1/${table}?${filter}`, { method: "PATCH", headers: this.h({ "content-type": "application/json", prefer: "return=minimal" }), body: JSON.stringify(patch) });
    if (!r.ok) throw new HttpError(502, `db update failed (${r.status})`);
  }
  async remove(table: string, filter: string): Promise<void> {
    const r = await this.f(`${this.url}/rest/v1/${table}?${filter}`, { method: "DELETE", headers: this.h({ prefer: "return=minimal" }) });
    if (!r.ok) throw new HttpError(502, `db delete failed (${r.status})`);
  }
  async upload(path: string, bytes: Uint8Array, type: string): Promise<void> {
    const r = await this.f(`${this.url}/storage/v1/object/agent-files/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST", headers: this.h({ "content-type": type, "x-upsert": "false" }), body: bytes as unknown as BodyInit,
    });
    if (!r.ok) throw new HttpError(502, `storage upload failed (${r.status})`);
  }
  /** Temporary link to one private file, for a provider that must open the image itself. */
  async signedUrl(path: string, seconds: number): Promise<string> {
    const r = await this.f(`${this.url}/storage/v1/object/sign/agent-files/${path.split("/").map(encodeURIComponent).join("/")}`, { method: "POST", headers: this.h({ "content-type": "application/json" }), body: JSON.stringify({ expiresIn: seconds }) });
    const j = r.ok ? await r.json().catch(() => null) as { signedURL?: string } | null : null;
    if (!j?.signedURL) throw new HttpError(502, `could not create a temporary link for the image (${r.status})`);
    return `${this.url}/storage/v1${j.signedURL.startsWith("/") ? "" : "/"}${j.signedURL}`;
  }
  async download(path: string): Promise<{ bytes: Uint8Array; type: string }> {
    const r = await this.f(`${this.url}/storage/v1/object/agent-files/${path.split("/").map(encodeURIComponent).join("/")}`, { headers: this.h() });
    if (!r.ok) throw new HttpError(404, "file not found");
    return { bytes: new Uint8Array(await r.arrayBuffer()), type: r.headers.get("content-type") ?? "application/octet-stream" };
  }
}

/** Files must live under <workspace>/<agent folder>/… */
export function assertPath(path: string, ws: string, folder: "rights" | "ci") {
  const [a, b] = path.split("/");
  if (a !== ws || b !== folder || path.includes("..")) throw new HttpError(403, "file outside this workspace");
}

// ───────────── budgets & usage ─────────────
export interface Limits { monthly_ai_usd?: number; monthly_discovery_runs?: number; monthly_ai_calls?: number }
const DEFAULTS = { monthly_ai_usd: 25, monthly_discovery_runs: 100, monthly_ai_calls: 300 };

export async function limitsFor(db: Db, ws: string, agent: AgentId) {
  const rows = await db.select<{ limits: Limits }>(`organization_agents?workspace_id=eq.${ws}&agent_id=eq.${agent}&select=limits`);
  // The WhatsApp attendant makes one call per customer message, so it gets a higher call cap by default.
  const base = agent === "sales" ? { ...DEFAULTS, monthly_ai_usd: 40, monthly_ai_calls: 5000 } : DEFAULTS;
  return { ...base, ...(rows[0]?.limits ?? {}) };
}
const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString(); };

/** Refuses the call when the monthly AI budget or call cap is used up. */
export async function checkAiBudget(db: Db, ws: string, agent: AgentId) {
  const lim = await limitsFor(db, ws, agent);
  const rows = await db.select<{ cost: number }>(`usage_events?workspace_id=eq.${ws}&agent_id=eq.${agent}&kind=eq.llm&at=gte.${monthStart()}&select=cost`);
  const spent = rows.reduce((n, r) => n + Number(r.cost), 0);
  if (rows.length >= lim.monthly_ai_calls) throw new HttpError(429, "monthly AI call limit reached for this workspace");
  if (spent >= lim.monthly_ai_usd) throw new HttpError(429, "monthly AI budget reached for this workspace");
}
export async function checkDiscoveryBudget(db: Db, ws: string) {
  const lim = await limitsFor(db, ws, "rights");
  const runs = await db.select<{ id: string }>(`rights_discovery_runs?workspace_id=eq.${ws}&started_at=gte.${monthStart()}&select=id`);
  if (runs.length >= lim.monthly_discovery_runs) throw new HttpError(429, "monthly discovery limit reached for this workspace");
}

/** Token counts are measured; the cost is an estimate from configured prices (marked measured=false). */
export async function recordLlmUsage(db: Db, ws: string, agent: AgentId, model: string, inTok: number, outTok: number, note: string) {
  const pin = Number(process.env.CLAUDE_USD_PER_MTOK_IN ?? NaN), pout = Number(process.env.CLAUDE_USD_PER_MTOK_OUT ?? NaN);
  const priced = Number.isFinite(pin) && Number.isFinite(pout);
  await db.insert("usage_events", {
    workspace_id: ws, agent_id: agent, kind: "llm", quantity: inTok + outTok, unit: "tokens",
    cost: priced ? (inTok * pin + outTok * pout) / 1e6 : 0, currency: "USD", paid_by: "forma", measured: false,
    note: `${note} · ${model} · in ${inTok} / out ${outTok}${priced ? "" : " · price not configured"}`,
  });
}
export async function recordProviderUsage(db: Db, ws: string, provider: string, units: number, usdPerUnit: number | null) {
  await db.insert("usage_events", {
    workspace_id: ws, agent_id: "rights", kind: "third_party", quantity: units, unit: `${provider} requests`,
    cost: usdPerUnit ? units * usdPerUnit : 0, currency: "USD", paid_by: "forma", measured: false, note: provider,
  });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try { return await fn(); }
  catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "internal error" }, 500);
  }
}

export async function body<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new HttpError(400, "invalid body"); }
}

export const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
