// Discovery through authorized APIs only (Google Cloud Vision Web + Logo Detection, Mercado Livre official API).
// Results are stored as findings with their provider metadata for a person to review; nothing is contacted or reported.
import { assertPath, authorize, body, checkDiscoveryBudget, handle, HttpError, isUuid, json, recordProviderUsage } from "../../server/agents/http";
import { fetchRemoteImage, searchMercadoLivre, visionWebDetection, type Found } from "../../server/agents/providers";

type Body = { workspaceId?: string; provider?: string; query?: string; assetImageId?: string; uploadPath?: string; imageUrl?: string };
const MATCH = new Set(["full", "partial", "similar", "page"]);

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<Body>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (b.provider !== "mercadolivre" && b.provider !== "google_vision") throw new HttpError(400, "unknown provider");

    // Resolve what is being searched before spending a provider request.
    let kind: "asset_image" | "upload" | "image_url" | "keywords";
    let asset: { id: string; asset_id: string; storage_path: string } | null = null;
    let loadImage: (() => Promise<Uint8Array>) | null = null;
    if (b.provider === "mercadolivre") {
      if (String(b.query ?? "").trim().length < 2) throw new HttpError(400, "search query is too short");
      kind = "keywords";
    } else if (b.assetImageId) {
      if (!isUuid(b.assetImageId)) throw new HttpError(400, "invalid asset image");
      asset = await ctx.db.one<{ id: string; asset_id: string; storage_path: string }>(`rights_asset_images?id=eq.${b.assetImageId}&workspace_id=eq.${ctx.ws}&select=id,asset_id,storage_path`);
      assertPath(asset.storage_path, ctx.ws, "rights");
      const path = asset.storage_path; kind = "asset_image";
      loadImage = async () => (await ctx.db.download(path)).bytes;
    } else if (b.uploadPath) {
      assertPath(b.uploadPath, ctx.ws, "rights");
      const path = b.uploadPath; kind = "upload";
      loadImage = async () => (await ctx.db.download(path)).bytes;
    } else if (b.imageUrl) {
      const url = String(b.imageUrl); kind = "image_url";
      loadImage = async () => (await fetchRemoteImage(url)).bytes;
    } else throw new HttpError(400, "choose an image to search");

    await checkDiscoveryBudget(ctx.db, ctx.ws);
    const query = kind === "keywords" ? String(b.query).trim().slice(0, 120) : kind === "image_url" ? String(b.imageUrl).slice(0, 300) : null;
    const [run] = await ctx.db.insert<{ id: string }>("rights_discovery_runs", {
      workspace_id: ctx.ws, provider: b.provider, query, asset_image_id: asset?.id ?? null, asset_id: asset?.asset_id ?? null,
      source_kind: kind, started_by: ctx.userId, units: 0,
    });
    const fail = async (e: unknown) => {
      await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "error", error: e instanceof Error ? e.message.slice(0, 300) : "error", finished_at: new Date().toISOString() });
      return e;
    };

    let found: Found[]; let summary: Record<string, unknown> = {}; let units = 1;
    let image: Uint8Array | null = null;
    try { if (loadImage) image = await loadImage(); } catch (e) { throw await fail(e); }
    try {
      if (b.provider === "mercadolivre") found = await searchMercadoLivre(String(b.query));
      else { const r = await visionWebDetection(image!); found = r.findings; summary = { ...r.summary }; units = r.units; }
    } catch (e) { throw await fail(e); }
    // The provider call already happened (and may be billed): record it even if storing results fails.
    await recordProviderUsage(ctx.db, ctx.ws, b.provider, units, b.provider === "google_vision" ? Number(process.env.GOOGLE_VISION_USD_PER_REQUEST ?? 0) || null : null);

    let inserted: { id: string }[] = []; let seenAgain = 0;
    try {
      const seen = new Set<string>();
      const fresh = found.filter((x) => x.url && !seen.has(x.url) && seen.add(x.url));
      // The unique index is partial, so no ON CONFLICT: look up what this workspace already has for the source.
      const existing = fresh.length
        ? new Map((await ctx.db.select<{ id: string; url: string }>(`rights_candidates?workspace_id=eq.${ctx.ws}&source=eq.${b.provider}&select=id,url&limit=10000`)).map((r) => [r.url, r.id]))
        : new Map<string, string>();
      const now = new Date().toISOString();
      const again = fresh.filter((x) => existing.has(x.url)).map((x) => existing.get(x.url)!);
      if (again.length) { await ctx.db.update("rights_candidates", `id=in.(${again.join(",")})`, { last_seen_at: now }); seenAgain = again.length; }
      const rows = fresh.filter((x) => !existing.has(x.url)).map((x) => ({
        workspace_id: ctx.ws, source: b.provider, url: x.url, title: x.title ?? null, seller: x.seller ?? null, price: x.price ?? null, currency: x.currency ?? null,
        image_url: x.imageUrl ?? null, raw: x.raw, discovery_run_id: run.id, created_by: ctx.userId, last_seen_at: now,
        match_type: b.provider === "mercadolivre" ? "listing" : MATCH.has(String(x.raw.match)) ? String(x.raw.match) : "page",
        asset_id: asset?.asset_id ?? null, asset_image_id: asset?.id ?? null,
      }));
      inserted = rows.length ? await ctx.db.insert<{ id: string }>("rights_candidates", rows) : [];
    } catch (e) { throw await fail(e); }
    await ctx.db.update("rights_discovery_runs", `id=eq.${run.id}`, {
      status: "done", results: found.length, units, summary: { ...summary, newFindings: inserted.length, seenAgain }, finished_at: new Date().toISOString(),
    });
    return json({ runId: run.id, found: found.length, newCandidates: inserted.length, seenAgain, units, summary });
  });
}
