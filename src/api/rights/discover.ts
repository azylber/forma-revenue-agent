// Discovery through Google Cloud Vision Web Detection, the official Mercado Livre API and (optional) Apify actors.
// Results are stored as findings with their provider metadata for a person to review; nothing is contacted or reported.
import { assertPath, authorize, body, handle, HttpError, isUuid, json } from "../../server/agents/http";
import { channelById } from "../../server/rights/channels";
import { runScan, settingsFor } from "../../server/rights/scan";

type Body = { workspaceId?: string; provider?: string; query?: string; assetImageId?: string; uploadPath?: string; refUploadPath?: string; imageUrl?: string; marketplace?: string; scope?: string };

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<Body>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (b.provider !== "mercadolivre" && b.provider !== "google_vision" && b.provider !== "google_lens" && b.provider !== "apify" && b.provider !== "web_search" && !channelById(String(b.provider ?? ""))) throw new HttpError(400, "unknown provider");
    let assetImage: { id: string; asset_id: string; storage_path: string } | undefined;
    if (b.provider === "google_vision" || b.provider === "google_lens") {
      if (b.assetImageId) {
        if (!isUuid(b.assetImageId)) throw new HttpError(400, "invalid asset image");
        assetImage = await ctx.db.one<{ id: string; asset_id: string; storage_path: string }>(`rights_asset_images?id=eq.${b.assetImageId}&workspace_id=eq.${ctx.ws}&select=id,asset_id,storage_path`);
        assertPath(assetImage.storage_path, ctx.ws, "rights");
      } else if (b.uploadPath) assertPath(b.uploadPath, ctx.ws, "rights");
      else if (!b.imageUrl) throw new HttpError(400, "choose an image to search");
      else if (b.provider === "google_lens" && !/^https:\/\/\S+$/i.test(b.imageUrl)) throw new HttpError(400, "use a public https image address");
    } else if (String(b.query ?? "").trim().length < 2) throw new HttpError(400, "search query is too short");
    // Full search: the other searches of the same click say which image they are about.
    let refAssetImage: { id: string; asset_id: string } | undefined;
    const byImage = b.provider === "google_vision" || b.provider === "google_lens";
    if (!byImage && b.assetImageId) {
      if (!isUuid(b.assetImageId)) throw new HttpError(400, "invalid asset image");
      refAssetImage = await ctx.db.one<{ id: string; asset_id: string }>(`rights_asset_images?id=eq.${b.assetImageId}&workspace_id=eq.${ctx.ws}&select=id,asset_id`);
    }
    if (b.refUploadPath) assertPath(b.refUploadPath, ctx.ws, "rights");
    if (b.provider === "apify" && !/^[a-z0-9_-]{2,30}$/.test(b.marketplace ?? "")) throw new HttpError(400, "choose a marketplace");
    const s = await settingsFor(ctx.db, ctx.ws);
    const r = await runScan(ctx.db, ctx.ws, s, { provider: String(b.provider), trigger: "manual", userId: ctx.userId, assetImage, uploadPath: b.uploadPath, imageUrl: b.imageUrl, query: b.query, marketplace: b.marketplace, refPath: b.refUploadPath, refAssetImage, scope: b.scope === "strict" || b.scope === "broad" ? b.scope : undefined });
    return json(r);
  });
}
