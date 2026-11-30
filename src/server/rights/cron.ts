// Weekly monitoring (daily Vercel cron; each workspace scans on its chosen weekday and, if the time limit cuts a
// scan short, continues on the following days until that week's quota is done). Respects each workspace's
// providers, budget and cache. Never sends or reports anything.
import { Db, env, json } from "../agents/http";
import { apifyReady } from "./apify";
import { runScan, scheduledImages, settingsFor, type Settings } from "./scan";

const weekStart = (weekday: number, now = new Date()) => {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - weekday + 7) % 7));
  return d;
};

export async function GET(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const { url, service } = env();
  const db = new Db(url, service);
  const t0 = Date.now(); const out: Record<string, unknown>[] = [];
  const rows = await db.select<Settings & { workspace_id: string }>("rights_settings?weekly_scan=eq.true&select=*");
  for (const row of rows) {
    if (Date.now() - t0 > 40_000) break;
    const ws = row.workspace_id;
    const enabled = await db.select<{ status: string }>(`organization_agents?workspace_id=eq.${ws}&agent_id=eq.rights&select=status`);
    if (!enabled.length || enabled[0].status !== "active") continue;
    const s = await settingsFor(db, ws);
    const since = weekStart(s.scan_weekday).toISOString();
    const done = await db.select<{ id: string; provider: string }>(`rights_discovery_runs?workspace_id=eq.${ws}&trigger_kind=eq.scheduled&started_at=gte.${since}&select=id,provider`);
    const res: Record<string, unknown> = { ws, errors: [] as string[], runs: 0 };
    if (s.use_google_vision) {
      const left = s.images_per_scan - done.filter((d) => d.provider === "google_vision").length;
      const imgs = left > 0 ? (await scheduledImages(db, ws, s.images_per_scan)).slice(s.images_per_scan - left) : [];
      for (const img of imgs) {
        if (Date.now() - t0 > 45_000) break;
        try { await runScan(db, ws, s, { provider: "google_vision", trigger: "scheduled", userId: null, assetImage: img }); (res.runs as number)++; }
        catch (e) { (res.errors as string[]).push(e instanceof Error ? e.message : String(e)); if (/budget|limit/.test(String(e))) break; }
      }
    }
    if (s.use_apify && apifyReady() && Date.now() - t0 < 40_000) {
      const brand = (await db.select<{ brand: string | null }>(`rights_assets?workspace_id=eq.${ws}&brand=not.is.null&select=brand&limit=1`))[0]?.brand
        ?? (await db.one<{ name: string }>(`workspaces?id=eq.${ws}&select=name`)).name;
      for (const m of s.apify_marketplaces) {
        if (done.some((d) => d.provider === "apify") || Date.now() - t0 > 40_000) break;
        try { await runScan(db, ws, s, { provider: "apify", trigger: "scheduled", userId: null, query: brand, marketplace: m }); (res.runs as number)++; }
        catch (e) { (res.errors as string[]).push(e instanceof Error ? e.message : String(e)); }
      }
    }
    out.push(res);
  }
  return json({ workspaces: out.length, results: out });
}
