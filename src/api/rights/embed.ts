// Visual embedding for an asset image or a candidate (Voyage multimodal), stored by the server.
import { assertPath, authorize, body, handle, HttpError, isUuid, json, recordProviderUsage } from "../../server/agents/http";
import { EMBED_MODEL, embedImage, fetchRemoteImage } from "../../server/agents/providers";

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; target?: string; id?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (!isUuid(b.id) || (b.target !== "asset_image" && b.target !== "candidate")) throw new HttpError(400, "invalid target");
    const table = b.target === "asset_image" ? "rights_asset_images" : "rights_candidates";
    const row = await ctx.db.one<{ storage_path: string | null; image_url?: string | null }>(`${table}?id=eq.${b.id}&workspace_id=eq.${ctx.ws}&select=storage_path${b.target === "candidate" ? ",image_url" : ""}`);
    let img: { bytes: Uint8Array; type: string };
    if (row.storage_path) { assertPath(row.storage_path, ctx.ws, "rights"); img = await ctx.db.download(row.storage_path); }
    else if (row.image_url) img = await fetchRemoteImage(row.image_url);
    else throw new HttpError(400, "no image");
    const v = await embedImage(img.bytes, img.type);
    await ctx.db.update(table, `id=eq.${b.id}&workspace_id=eq.${ctx.ws}`, { embedding: v, embedding_model: EMBED_MODEL() });
    await recordProviderUsage(ctx.db, ctx.ws, "voyage", 1, Number(process.env.VOYAGE_USD_PER_IMAGE ?? 0) || null);
    return json({ ok: true, dims: v.length });
  });
}
