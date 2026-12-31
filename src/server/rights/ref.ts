// The picture a one-off search was made with ("my image is always my image"). New searches keep it when they run
// (scan.ts). A search by image address made before that only kept the address: here the picture is fetched once, stored
// and written on the run, so old results show their reference too.
import { createHash } from "node:crypto";
import { assertPath, HttpError, type Db } from "../agents/http";
import { fetchRemoteImage } from "../agents/providers";

export interface RefRun { id: string; source_kind: string | null; query: string | null; summary: Record<string, unknown> | null }
type Fetcher = (url: string) => Promise<{ bytes: Uint8Array; type: string }>;

/** True when the run was a search by image address and only the address was kept. */
export const refFromAddress = (r: Pick<RefRun, "source_kind" | "query" | "summary">): boolean =>
  r.source_kind === "image_url" && typeof r.summary?.upload_path !== "string" && /^https:\/\/\S+$/i.test(r.query ?? "");

export async function runReference(db: Db, ws: string, run: RefRun, get: Fetcher = fetchRemoteImage): Promise<{ bytes: Uint8Array; type: string } | null> {
  const kept = typeof run.summary?.upload_path === "string" ? run.summary.upload_path : null;
  if (kept) { assertPath(kept, ws, "rights"); return db.download(kept); }
  if (!refFromAddress(run)) return null;
  let got: { bytes: Uint8Array; type: string };
  try { got = await get(run.query!); } catch (e) { if (e instanceof HttpError && e.status === 400) return null; throw new HttpError(502, "the searched image is no longer available at its address"); }
  const ext = got.type === "image/png" ? "png" : got.type === "image/webp" ? "webp" : got.type === "image/gif" ? "gif" : "jpg";
  const path = `${ws}/rights/ref-${createHash("sha256").update(got.bytes).digest("hex").slice(0, 32)}.${ext}`;
  try { await db.upload(path, got.bytes, got.type); } catch { await db.download(path); /* same bytes already stored; otherwise this throws */ }
  // Every search of the same address in this workspace that kept nothing gets the same reference.
  const same = await db.select<RefRun>(`rights_discovery_runs?workspace_id=eq.${ws}&source_kind=eq.image_url&query=eq.${encodeURIComponent(run.query!)}&select=id,source_kind,query,summary`);
  for (const r of same.length ? same : [run]) if (typeof r.summary?.upload_path !== "string") await db.update("rights_discovery_runs", `id=eq.${r.id}&workspace_id=eq.${ws}`, { summary: { ...(r.summary ?? {}), upload_path: path } });
  return got;
}
