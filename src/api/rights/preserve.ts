// Preserves the image found on a page as case evidence: the server downloads it (SSRF-guarded), stores a copy in the
// workspace's private folder and records its SHA-256 and the capture time. The page itself is recorded as a link.
import { createHash, randomUUID } from "node:crypto";
import { authorize, body, handle, HttpError, isUuid, json } from "../../server/agents/http";
import { fetchRemoteImage } from "../../server/agents/providers";

// The private bucket accepts JPEG, PNG and WebP; other formats are recorded as links only.
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; investigationId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (!isUuid(b.investigationId)) throw new HttpError(400, "invalid case");
    const inv = await ctx.db.one<{ id: string; candidate_id: string }>(`rights_investigations?id=eq.${b.investigationId}&workspace_id=eq.${ctx.ws}&select=id,candidate_id`);
    const c = await ctx.db.one<{ url: string | null; image_url: string | null }>(`rights_candidates?id=eq.${inv.candidate_id}&workspace_id=eq.${ctx.ws}&select=url,image_url`);
    const at = new Date().toISOString();
    const rows: Record<string, unknown>[] = [];
    const img = c.image_url ? await fetchRemoteImage(c.image_url) : null;
    if (img && !EXT[img.type] && c.image_url) rows.push({ workspace_id: ctx.ws, investigation_id: inv.id, kind: "link", url: c.image_url, note: `Imagem (${img.type}) registrada em ${at} / Image (${img.type}) recorded at ${at}`, created_by: ctx.userId });
    if (img && EXT[img.type]) {
      const sha256 = createHash("sha256").update(img.bytes).digest("hex");
      const path = `${ctx.ws}/rights/evidence-${randomUUID()}.${EXT[img.type]}`;
      await ctx.db.upload(path, img.bytes, img.type);
      rows.push({ workspace_id: ctx.ws, investigation_id: inv.id, kind: "file", storage_path: path, sha256, mime: img.type, bytes: img.bytes.length,
        url: c.image_url && /^https?:\/\//i.test(c.image_url) ? c.image_url : null, note: `Imagem capturada pelo servidor em ${at} / Image captured by the server at ${at}`, created_by: ctx.userId });
    }
    if (c.url) rows.push({ workspace_id: ctx.ws, investigation_id: inv.id, kind: "link", url: c.url, note: `Página registrada em ${at} / Page recorded at ${at}`, created_by: ctx.userId });
    if (!rows.length) throw new HttpError(400, "this finding has nothing to preserve");
    // One insert per row: PostgREST bulk inserts need identical keys on every object.
    const saved: { id: string; sha256: string | null }[] = [];
    for (const row of rows) saved.push(...await ctx.db.insert<{ id: string; sha256: string | null }>("rights_evidence", row));
    return json({ saved: saved.length, sha256: saved.find((x) => x.sha256)?.sha256 ?? null, at });
  });
}
