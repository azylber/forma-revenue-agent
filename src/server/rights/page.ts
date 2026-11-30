// Reads the public page of a finding (no browser, no login, robots.txt respected) and stores what it shows:
// title, price, seller, image, availability, HTTP status. With `recheck`, verifies whether a filed case's page
// is gone (404/410): the result is recorded as a server observation; a person still closes the case.
import { authorize, body, handle, HttpError, isUuid, json } from "../agents/http";
import { applySuggestions } from "./suggest";
import { allowedByRobots, fetchText, pageMeta } from "./web";

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; candidateId?: string; investigationId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    let candId = b.candidateId; let invId: string | null = null;
    if (b.investigationId) {
      if (!isUuid(b.investigationId)) throw new HttpError(400, "invalid case");
      const inv = await ctx.db.one<{ id: string; candidate_id: string }>(`rights_investigations?id=eq.${b.investigationId}&workspace_id=eq.${ctx.ws}&select=id,candidate_id`);
      candId = inv.candidate_id; invId = inv.id;
    }
    if (!isUuid(candId)) throw new HttpError(400, "invalid finding");
    const c = await ctx.db.one<{ id: string; url: string | null }>(`rights_candidates?id=eq.${candId}&workspace_id=eq.${ctx.ws}&select=id,url`);
    if (!c.url) throw new HttpError(400, "this finding has no page address");
    const at = new Date().toISOString();
    if (!(await allowedByRobots(c.url))) {
      const res = { at, status: null, result: "robots_disallowed" };
      if (invId) await ctx.db.update("rights_investigations", `id=eq.${invId}&workspace_id=eq.${ctx.ws}`, { removal_check: res });
      await ctx.db.update("rights_candidates", `id=eq.${c.id}&workspace_id=eq.${ctx.ws}`, { page_checked_at: at, page_meta: { blocked: "robots" } });
      return json(res);
    }
    let r: { status: number; text: string; url: string } | null = null; let error: string | null = null;
    try { r = await fetchText(c.url); } catch (e) { error = e instanceof Error ? e.message : "error"; }
    const status = r?.status ?? null;
    const gone = status === 404 || status === 410;
    const meta = r && status === 200 ? pageMeta(r.text, r.url) : null;
    const loginWall = !!r && (status === 401 || status === 403 || /captcha|cf-chl|access denied/i.test(r.text.slice(0, 20000)));
    const patch: Record<string, unknown> = { page_checked_at: at, http_status: status };
    if (meta) patch.page_meta = meta; else if (loginWall) patch.page_meta = { blocked: "login_or_captcha" }; else if (error) patch.page_meta = { error: error.slice(0, 200) };
    if (invId && gone) patch.removed_verified_at = at;
    await ctx.db.update("rights_candidates", `id=eq.${c.id}&workspace_id=eq.${ctx.ws}`, patch);
    const result = gone ? "gone" : error ? "unreachable" : loginWall ? "blocked" : meta?.availability && /OutOfStock|Discontinued|SoldOut/i.test(meta.availability) ? "unavailable" : "online";
    if (invId) await ctx.db.update("rights_investigations", `id=eq.${invId}&workspace_id=eq.${ctx.ws}`, { removal_check: { at, status, result } });
    if (meta) await applySuggestions(ctx.db, ctx.ws, [c.id]);
    return json({ at, status, result, meta });
  });
}
