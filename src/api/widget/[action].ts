// Site assistant menu: GET /api/widget/catalog (public, read-only, cached) and GET /api/widget/refresh
// (daily Vercel cron). The refresh reads the business's own public pages and publishes the menu only if it
// passes sanity checks; otherwise the last good menu stays live and the problem is recorded.
import { Db, env, HttpError } from "../../server/agents/http";
import { checkCatalog, fetchCatalog, type CatalogProduct } from "../../server/widget/leveamesa";

const CLIENT = "leveamesa";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET", "x-content-type-options": "nosniff" };
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...CORS, ...extra } });
interface Row { client: string; products: CatalogProduct[] | null; fetched_at: string | null; checked_at: string | null; status: string; problems: string[]; changes: string[] }

export const GET = (req: Request) => widgetHandler(req, fetch);
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
export const POST = (req: Request) => trackHandler(req, fetch);

// Anonymous funnel counter from the widget (sendBeacon, text/plain). Only known steps, only from known sites.
const EVENTS = new Set(["chat_open", "first_message", "item_added", "planner_used", "cart_viewed", "order_whatsapp", "question_whatsapp"]);
const ORIGINS = /^https:\/\/(www\.)?leveamesa\.com\.br$|^https:\/\/app\.agentsbyforma\.com$/;
export async function trackHandler(req: Request, f: typeof fetch): Promise<Response> {
  const ok = new Response(null, { status: 204, headers: CORS });
  if (new URL(req.url).pathname.split("/").filter(Boolean).pop() !== "event") return json({ error: "not found" }, 404);
  if (!ORIGINS.test(req.headers.get("origin") ?? "")) return ok;
  let b: { client?: unknown; event?: unknown; value?: unknown };
  try { const t = await req.text(); if (t.length > 300) return ok; b = JSON.parse(t); } catch { return ok; }
  if (b.client !== CLIENT || typeof b.event !== "string" || !EVENTS.has(b.event)) return ok;
  const value = b.event === "order_whatsapp" && typeof b.value === "number" && b.value > 0 && b.value < 100000 ? b.value : 0;
  try {
    const { url, service } = env();
    const r = await f(`${url}/rest/v1/rpc/widget_track`, { method: "POST", headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" },
      body: JSON.stringify({ p_client: CLIENT, p_event: b.event, p_value: value }) });
    if (!r.ok) console.error("widget_track failed", r.status);
  } catch (e) { console.error(e); }
  return ok;
}

export async function widgetHandler(req: Request, f: typeof fetch): Promise<Response> {
  const url = new URL(req.url);
  const action = url.pathname.split("/").filter(Boolean).pop();
  try {
    const { url: sb, service } = env();
    const db = new Db(sb, service, f);
    if (action === "catalog") {
      if ((url.searchParams.get("client") ?? CLIENT) !== CLIENT) return json({ error: "not found" }, 404);
      const [row] = await db.select<Row>(`widget_catalogs?client=eq.${CLIENT}&select=products,fetched_at`);
      if (!row?.products?.length) return json({ error: "not available" }, 404, { "cache-control": "public, max-age=60" });
      return json({ products: row.products, fetchedAt: row.fetched_at }, 200, { "cache-control": "public, max-age=300, s-maxage=600" });
    }
    if (action === "refresh") {
      const secret = process.env.CRON_SECRET;
      if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
      const [prev] = await db.select<Row>(`widget_catalogs?client=eq.${CLIENT}&select=*`);
      if (!secret && prev?.checked_at && Date.now() - new Date(prev.checked_at).getTime() < 30 * 60_000) return json({ skipped: "checked recently" });
      const now = new Date().toISOString();
      let next: CatalogProduct[];
      try { next = await fetchCatalog(f); }
      catch (e) {
        const problems = [`fetch failed: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300)];
        await save(db, prev, { checked_at: now, status: "held", problems, changes: [] });
        console.error("widget catalog refresh failed", problems[0]);
        return json({ published: false, problems });
      }
      const check = checkCatalog(next, prev?.products ?? null);
      if (!check.ok) {
        await save(db, prev, { checked_at: now, status: "held", problems: check.problems, changes: check.changes.slice(0, 100) });
        console.error("widget catalog held", check.problems);
        return json({ published: false, problems: check.problems });
      }
      await save(db, prev, { products: next, fetched_at: now, checked_at: now, status: "ok", problems: [], changes: check.changes.slice(0, 100) });
      return json({ published: true, products: next.length, changes: check.changes.length });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "internal error" }, 500);
  }
}

async function save(db: Db, prev: Row | undefined, patch: Partial<Row>) {
  if (prev) await db.update("widget_catalogs", `client=eq.${CLIENT}`, patch);
  else await db.insert("widget_catalogs", { client: CLIENT, products: null, ...patch });
}
