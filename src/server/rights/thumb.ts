// Thumbnail of a finding: the image the browser shows in the review queue. Social posts found by Google Vision often
// come with the page link only, so the preview is looked up through the platforms' official public oEmbed endpoints
// (YouTube, TikTok) or, for other sites, the page's own preview image (og:image, robots.txt respected). Instagram and
// Facebook have no public endpoint without a Meta app token, so they stay "no preview". Once found, a copy is kept in
// the workspace's private folder, because image links from social networks expire after a few days.
import { fetchRemoteImage } from "../agents/providers";
import type { Db } from "../agents/http";
import { allowedByRobots, fetchText, pageMeta, safeUrl } from "./web";

type FetchFn = typeof fetch;
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const NO_PUBLIC_PREVIEW = /(^|\.)(instagram\.com|facebook\.com|fb\.com|fb\.watch|threads\.net)$/i;

export interface ThumbRow { id: string; url: string | null; image_url: string | null; storage_path: string | null }

async function oembed(endpoint: string, page: string, f: FetchFn): Promise<string | null> {
  try {
    const r = await fetchText(`${endpoint}?url=${encodeURIComponent(page)}&format=json`, f, { accept: "application/json", maxBytes: 200_000, timeoutMs: 6000 });
    if (r.status !== 200) return null;
    const t = (JSON.parse(r.text) as { thumbnail_url?: unknown }).thumbnail_url;
    return typeof t === "string" && /^https:\/\//i.test(t) ? t : null;
  } catch { return null; }
}

/** Where the preview image of a page can be read from, or null when there is no public one. */
export async function previewUrl(page: string, f: FetchFn = fetch): Promise<string | null> {
  let u: URL;
  try { u = safeUrl(page); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./i, "");
  if (NO_PUBLIC_PREVIEW.test(host)) return null;
  if (/(^|\.)youtube\.com$|^youtu\.be$/i.test(host)) return oembed("https://www.youtube.com/oembed", u.toString(), f);
  if (/(^|\.)tiktok\.com$/i.test(host)) return /\/video\/\d+/.test(u.pathname) ? oembed("https://www.tiktok.com/oembed", u.toString(), f) : null;
  // The link itself is an image (some results point straight at a file, sometimes over http).
  if (/\.(jpe?g|png|webp)$/i.test(u.pathname) || /[?&]fmt=(jpe?g|png|webp)\b/i.test(u.search)) { u.protocol = "https:"; return u.toString(); }
  if (!(await allowedByRobots(u.toString(), f))) return null;
  try {
    const r = await fetchText(u.toString(), f, { timeoutMs: 8000 });
    if (r.status !== 200) return null;
    const img = pageMeta(r.text, r.url).image;
    return img ? img.replace(/^http:\/\//i, "https://") : null;
  } catch { return null; }
}

/** Returns the finding's image (from the private copy when there is one) and keeps a copy when it is new.
 *  null = no image available. Never throws for a missing or broken remote image. */
export async function ensureThumb(db: Db, ws: string, c: ThumbRow, f: FetchFn = fetch): Promise<{ bytes: Uint8Array; type: string } | null> {
  if (c.storage_path) {
    try { return await db.download(c.storage_path); } catch { /* copy missing: fetch again below */ }
  }
  let src = c.image_url;
  const resolved = !src && c.url ? await previewUrl(c.url, f) : null;
  src = src ?? resolved;
  if (!src) return null;
  let img: { bytes: Uint8Array; type: string };
  try { img = await fetchRemoteImage(src, f); } catch { return null; }
  // The post's cover is kept apart ("preview-") from the image Google actually matched ("found-"): it helps to
  // recognise the post, but is not evidence and is never hashed or linked as "the image".
  const patch: Record<string, unknown> = {};
  if (EXT[img.type]) {
    const path = `${ws}/rights/${resolved ? "preview" : "found"}-${c.id}.${EXT[img.type]}`;
    try { await db.upload(path, img.bytes, img.type); patch.storage_path = path; }
    catch { /* already stored by a concurrent request, or storage unavailable: keep serving the bytes */ }
  }
  if (Object.keys(patch).length) await db.update("rights_candidates", `id=eq.${c.id}&workspace_id=eq.${ws}`, patch).catch(() => undefined);
  return img;
}

/** Best effort after a discovery run: stores the new findings' images while their links still work. */
export async function storeThumbs(db: Db, ws: string, ids: string[], f: FetchFn = fetch, budgetMs = 12_000) {
  if (!ids.length) return 0;
  const rows = await db.select<ThumbRow>(`rights_candidates?workspace_id=eq.${ws}&id=in.(${ids.slice(0, 60).join(",")})&storage_path=is.null&select=id,url,image_url,storage_path`);
  const until = Date.now() + budgetMs; let n = 0;
  for (let i = 0; i < rows.length && Date.now() < until; i += 6) {
    const done = await Promise.allSettled(rows.slice(i, i + 6).map((r) => ensureThumb(db, ws, r, f)));
    n += done.filter((d) => d.status === "fulfilled" && d.value).length;
  }
  return n;
}
