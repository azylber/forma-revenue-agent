// Stores the PDQ hash the browser computed from the proxied image of a DISCOVERED candidate (set once).
// Uploaded candidates and asset images are hashed and inserted by the user directly under RLS.
import { authorize, body, handle, HttpError, isUuid, json } from "../../server/agents/http";

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; candidateId?: string; pdq?: string; quality?: number; sha256?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (!isUuid(b.candidateId) || !/^[01]{256}$/.test(b.pdq ?? "") || !/^[0-9a-f]{64}$/.test(b.sha256 ?? "")) throw new HttpError(400, "invalid hash");
    const q = Math.max(0, Math.min(100, Math.round(Number(b.quality))));
    const c = await ctx.db.one<{ pdq: string | null; image_url: string | null }>(`rights_candidates?id=eq.${b.candidateId}&workspace_id=eq.${ctx.ws}&select=pdq,image_url`);
    if (!c.image_url) throw new HttpError(400, "only discovered images are hashed this way");
    if (c.pdq) return json({ ok: true, already: true });
    await ctx.db.update("rights_candidates", `id=eq.${b.candidateId}&workspace_id=eq.${ctx.ws}&pdq=is.null`, { pdq: b.pdq, pdq_quality: q, sha256: b.sha256 });
    return json({ ok: true });
  });
}
