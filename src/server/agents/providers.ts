// Authorized discovery and embedding providers for Rights. Server only; each one is off until its
// credentials are configured in the environment. No scraping: only official APIs.
import { HttpError } from "./http";

type FetchFn = typeof fetch;

export const providers = () => ({
  ai: Boolean(process.env.ANTHROPIC_API_KEY),
  embeddings: Boolean(process.env.VOYAGE_API_KEY),
  mercadolivre: Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET),
  googleVision: Boolean(process.env.GOOGLE_VISION_API_KEY),
});

export interface Found { url: string; title?: string; seller?: string; price?: number; currency?: string; imageUrl?: string; raw: Record<string, unknown> }

// ───────────── Mercado Livre (official API, app token via client credentials) ─────────────
let mlToken: { value: string; until: number } | null = null;
async function mlAuth(f: FetchFn) {
  const id = process.env.ML_CLIENT_ID, secret = process.env.ML_CLIENT_SECRET;
  if (!id || !secret) throw new HttpError(503, "Mercado Livre is not configured");
  if (mlToken && mlToken.until > Date.now() + 60_000) return mlToken.value;
  const r = await f("https://api.mercadolibre.com/oauth/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }).toString(),
  });
  if (!r.ok) throw new HttpError(502, `Mercado Livre auth failed (${r.status})`);
  const d = (await r.json()) as { access_token: string; expires_in: number };
  mlToken = { value: d.access_token, until: Date.now() + d.expires_in * 1000 };
  return mlToken.value;
}

export async function searchMercadoLivre(query: string, f: FetchFn = fetch, site = process.env.ML_SITE || "MLB"): Promise<Found[]> {
  const q = query.trim().slice(0, 120);
  if (q.length < 2) throw new HttpError(400, "search query is too short");
  const token = await mlAuth(f);
  const r = await f(`https://api.mercadolibre.com/sites/${site}/search?q=${encodeURIComponent(q)}&limit=30`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw new HttpError(502, `Mercado Livre search failed (${r.status})`);
  const d = (await r.json()) as { results?: { id: string; title: string; price: number; currency_id: string; permalink: string; thumbnail?: string; seller?: { id: number; nickname?: string } }[] };
  return (d.results ?? []).filter((x) => /^https:\/\//.test(x.permalink)).map((x) => ({
    url: x.permalink, title: x.title, price: x.price, currency: x.currency_id,
    seller: x.seller?.nickname ?? (x.seller?.id ? `seller ${x.seller.id}` : undefined),
    imageUrl: x.thumbnail?.replace(/^http:/, "https:").replace(/-I\.jpg$/, "-O.jpg"),
    raw: { ml_id: x.id, seller_id: x.seller?.id ?? null, query: q },
  }));
}

// ───────────── Google Cloud Vision — Web Detection (pages/images matching an asset image) ─────────────
export async function visionWebDetection(image: Uint8Array, f: FetchFn = fetch): Promise<Found[]> {
  const key = process.env.GOOGLE_VISION_API_KEY;
  if (!key) throw new HttpError(503, "Google Vision is not configured");
  const r = await f(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ requests: [{ image: { content: Buffer.from(image).toString("base64") }, features: [{ type: "WEB_DETECTION", maxResults: 30 }] }] }),
  });
  if (!r.ok) throw new HttpError(502, `Google Vision failed (${r.status})`);
  const d = (await r.json()) as { responses?: { error?: { message: string }; webDetection?: {
    pagesWithMatchingImages?: { url: string; pageTitle?: string; fullMatchingImages?: { url: string }[]; partialMatchingImages?: { url: string }[] }[];
    fullMatchingImages?: { url: string }[]; partialMatchingImages?: { url: string }[] } }[] };
  const res = d.responses?.[0];
  if (res?.error) throw new HttpError(502, `Google Vision: ${res.error.message}`);
  const w = res?.webDetection ?? {};
  const out: Found[] = [];
  for (const p of w.pagesWithMatchingImages ?? []) {
    if (!/^https?:\/\//.test(p.url)) continue;
    const img = p.fullMatchingImages?.[0]?.url ?? p.partialMatchingImages?.[0]?.url;
    out.push({ url: p.url, title: p.pageTitle?.replace(/<[^>]+>/g, "").slice(0, 200), imageUrl: img && /^https:\/\//.test(img) ? img : undefined,
      raw: { match: p.fullMatchingImages?.length ? "full" : "partial" } });
  }
  return out.slice(0, 30);
}

// ───────────── Voyage multimodal embeddings (images) ─────────────
export const EMBED_MODEL = () => process.env.VOYAGE_MODEL || "voyage-multimodal-3";
export async function embedImage(image: Uint8Array, mime: string, f: FetchFn = fetch): Promise<number[]> {
  const key = process.env.VOYAGE_API_KEY;
  if (!key) throw new HttpError(503, "image embeddings are not configured");
  const r = await f("https://api.voyageai.com/v1/multimodalembeddings", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: EMBED_MODEL(), inputs: [{ content: [{ type: "image_base64", image_base64: `data:${mime};base64,${Buffer.from(image).toString("base64")}` }] }] }),
  });
  if (!r.ok) throw new HttpError(502, `embedding provider error ${r.status}`);
  const d = (await r.json()) as { data: { embedding: number[] }[] };
  const v = d.data?.[0]?.embedding;
  if (!Array.isArray(v) || !v.length) throw new HttpError(502, "empty embedding");
  return v;
}

// ───────────── fetching a remote image safely (for embeddings and the PDQ proxy) ─────────────
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|\[?f[cd][0-9a-f]{2}:|metadata\.google\.internal)/i;
export async function fetchRemoteImage(url: string, f: FetchFn = fetch, maxBytes = 8 * 1024 * 1024) {
  let u: URL;
  try { u = new URL(url); } catch { throw new HttpError(400, "invalid image url"); }
  if (u.protocol !== "https:" || PRIVATE.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) throw new HttpError(400, "image url not allowed");
  const r = await f(u.toString(), { redirect: "error", headers: { accept: "image/*" } });
  if (!r.ok) throw new HttpError(502, `image fetch failed (${r.status})`);
  const type = r.headers.get("content-type") ?? "";
  if (!/^image\/(jpeg|png|webp|gif)/.test(type)) throw new HttpError(415, "not a supported image");
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "image too large");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > maxBytes) throw new HttpError(413, "image too large");
  return { bytes, type: type.split(";")[0] };
}
