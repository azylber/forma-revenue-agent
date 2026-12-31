// Same-origin proxy for a discovered candidate's image (thumbnail + PDQ hashing). Finds a preview for posts that came
// without one and keeps a private copy (see server/rights/thumb.ts).
// Only images already recorded on a candidate or on a search of this workspace can be fetched (no open proxy).
import { assertPath, authorize, handle, HttpError, isUuid } from "../../server/agents/http";
import { ensureThumb, type ThumbRow } from "../../server/rights/thumb";
import { runReference, type RefRun } from "../../server/rights/ref";

export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    const u = new URL(req.url);
    const ctx = await authorize(req, u.searchParams.get("ws"), "rights", false);
    // The picture a one-off search was made with (old searches by address only kept the address: see rights/ref.ts).
    const runId = u.searchParams.get("run");
    if (runId) {
      if (!isUuid(runId)) throw new HttpError(400, "invalid run");
      const run = await ctx.db.one<RefRun>(`rights_discovery_runs?id=eq.${runId}&workspace_id=eq.${ctx.ws}&select=id,source_kind,query,summary`);
      const ref = await runReference(ctx.db, ctx.ws, run);
      if (!ref) throw new HttpError(404, "no reference image");
      return new Response(ref.bytes as unknown as BodyInit, { headers: { "content-type": ref.type, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
    }
    const id = u.searchParams.get("id");
    if (!isUuid(id)) throw new HttpError(400, "invalid candidate");
    const c = await ctx.db.one<ThumbRow>(`rights_candidates?id=eq.${id}&workspace_id=eq.${ctx.ws}&select=id,url,image_url,storage_path,raw`);
    if (c.storage_path) assertPath(c.storage_path, ctx.ws, "rights");
    const img = await ensureThumb(ctx.db, ctx.ws, c);
    if (!img) throw new HttpError(404, "no preview");
    return new Response(img.bytes as unknown as BodyInit, { headers: { "content-type": img.type, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
  });
}
