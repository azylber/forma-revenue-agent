// Logo Detection on a found image: a separate signal from visual similarity. It reports which logos Google Vision
// recognises; it is not evidence of infringement on its own.
import { assertPath, authorize, body, checkDiscoveryBudget, handle, HttpError, isUuid, json, recordProviderUsage } from "../../server/agents/http";
import { fetchRemoteImage, visionLogos } from "../../server/agents/providers";

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; candidateId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (!isUuid(b.candidateId)) throw new HttpError(400, "invalid finding");
    const c = await ctx.db.one<{ id: string; storage_path: string | null; image_url: string | null }>(`rights_candidates?id=eq.${b.candidateId}&workspace_id=eq.${ctx.ws}&select=id,storage_path,image_url`);
    if (!c.storage_path && !c.image_url) throw new HttpError(400, "this finding has no image");
    if (c.storage_path) assertPath(c.storage_path, ctx.ws, "rights");
    const bytes = c.storage_path ? (await ctx.db.download(c.storage_path)).bytes : (await fetchRemoteImage(c.image_url!)).bytes;
    await checkDiscoveryBudget(ctx.db, ctx.ws);
    const [run] = await ctx.db.insert<{ id: string }>("rights_discovery_runs", { workspace_id: ctx.ws, provider: "google_vision", source_kind: "logo_check", started_by: ctx.userId, units: 1 });
    let logos;
    try { logos = await visionLogos(bytes); }
    catch (e) { await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "error", error: e instanceof Error ? e.message.slice(0, 300) : "error", finished_at: new Date().toISOString() }); throw e; }
    await recordProviderUsage(ctx.db, ctx.ws, "google_vision", 1, Number(process.env.GOOGLE_VISION_USD_PER_REQUEST ?? 0) || null);
    const checkedAt = new Date().toISOString();
    await ctx.db.update("rights_candidates", `id=eq.${c.id}`, { logo: { logos, checked_at: checkedAt } });
    await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "done", results: logos.length, summary: { logos }, finished_at: checkedAt });
    return json({ logos, checkedAt });
  });
}
