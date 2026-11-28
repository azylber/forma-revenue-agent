// Same-origin proxy for a discovered candidate's image, so the browser can compute its PDQ hash.
// Only images already recorded on a candidate of this workspace can be fetched (no open proxy).
import { authorize, handle, HttpError, isUuid } from "../../server/agents/http";
import { fetchRemoteImage } from "../../server/agents/providers";

export async function GET(req: Request): Promise<Response> {
  return handle(async () => {
    const u = new URL(req.url);
    const ctx = await authorize(req, u.searchParams.get("ws"), "rights", false);
    const id = u.searchParams.get("id");
    if (!isUuid(id)) throw new HttpError(400, "invalid candidate");
    const c = await ctx.db.one<{ image_url: string | null; storage_path: string | null }>(`rights_candidates?id=eq.${id}&workspace_id=eq.${ctx.ws}&select=image_url,storage_path`);
    if (!c.image_url) throw new HttpError(404, "candidate has no remote image");
    const img = await fetchRemoteImage(c.image_url);
    return new Response(img.bytes, { headers: { "content-type": img.type, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
  });
}
