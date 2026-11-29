// Discovery through authorized APIs only (Mercado Livre official API, Google Cloud Vision Web Detection).
// Results are stored as candidates with their provider metadata; nothing is contacted or reported.
import { assertPath, authorize, body, checkDiscoveryBudget, handle, HttpError, isUuid, json, recordProviderUsage } from "../../server/agents/http";
import { searchMercadoLivre, visionWebDetection, type Found } from "../../server/agents/providers";

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; provider?: string; query?: string; assetImageId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (b.provider !== "mercadolivre" && b.provider !== "google_vision") throw new HttpError(400, "unknown provider");
    await checkDiscoveryBudget(ctx.db, ctx.ws);
    let image: { storage_path: string } | null = null;
    if (b.provider === "google_vision") {
      if (!isUuid(b.assetImageId)) throw new HttpError(400, "choose an asset image");
      image = await ctx.db.one<{ storage_path: string }>(`rights_asset_images?id=eq.${b.assetImageId}&workspace_id=eq.${ctx.ws}&select=storage_path`);
      assertPath(image.storage_path, ctx.ws, "rights");
    }
    const [run] = await ctx.db.insert<{ id: string }>("rights_discovery_runs", {
      workspace_id: ctx.ws, provider: b.provider, query: b.query?.slice(0, 120) ?? null, asset_image_id: b.assetImageId ?? null, started_by: ctx.userId,
    });
    let found: Found[];
    try {
      found = b.provider === "mercadolivre"
        ? await searchMercadoLivre(String(b.query ?? ""))
        : await visionWebDetection((await ctx.db.download(image!.storage_path)).bytes);
    } catch (e) {
      await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "error", error: e instanceof Error ? e.message.slice(0, 300) : "error", finished_at: new Date().toISOString() });
      throw e;
    }
    // The provider call already happened (and may be billed): record it even if storing results fails.
    await recordProviderUsage(ctx.db, ctx.ws, b.provider, 1, b.provider === "google_vision" ? Number(process.env.GOOGLE_VISION_USD_PER_REQUEST ?? 0) || null : null);
    let inserted: { id: string }[] = [];
    try {
      // Skip pages already stored for this workspace and source (the unique index is partial, so no ON CONFLICT).
      const seen = new Set<string>();
      const fresh = found.filter((x) => x.url && !seen.has(x.url) && seen.add(x.url));
      const existing = fresh.length
        ? new Set((await ctx.db.select<{ url: string }>(`rights_candidates?workspace_id=eq.${ctx.ws}&source=eq.${b.provider}&select=url&limit=10000`)).map((r) => r.url))
        : new Set<string>();
      const rows = fresh.filter((x) => !existing.has(x.url)).map((x) => ({
        workspace_id: ctx.ws, source: b.provider, url: x.url, title: x.title ?? null, seller: x.seller ?? null, price: x.price ?? null, currency: x.currency ?? null,
        image_url: x.imageUrl ?? null, raw: x.raw, discovery_run_id: run.id, created_by: ctx.userId,
      }));
      inserted = rows.length ? await ctx.db.insert<{ id: string }>("rights_candidates", rows) : [];
    } catch (e) {
      await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "error", error: e instanceof Error ? e.message.slice(0, 300) : "error", finished_at: new Date().toISOString() });
      throw e;
    }
    await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "done", results: found.length, finished_at: new Date().toISOString() });
    return json({ runId: run.id, found: found.length, newCandidates: inserted.length });
  });
}
