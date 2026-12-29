// Authorized discovery and embedding providers for Rights. Server only; each one is off until its
// credentials are configured in the environment. No scraping: only official APIs.
import { HttpError } from "./http";

type FetchFn = typeof fetch;

export const providers = () => ({
  ai: Boolean(process.env.ANTHROPIC_API_KEY),
  embeddings: Boolean(process.env.VOYAGE_API_KEY),
  mercadolivre: Boolean(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET),
  googleVision: Boolean(process.env.GOOGLE_VISION_API_KEY),
  apify: Boolean(process.env.APIFY_TOKEN),
  webSearch: Boolean(process.env.TREG_TOKEN || process.env.BRAVE_SEARCH_API_KEY),
  googleMaps: Boolean(process.env.GOOGLE_MAPS_API_KEY),
  googleLens: Boolean(process.env.TREG_TOKEN),
  channels: Boolean(process.env.TREG_TOKEN),
  webSearchVia: process.env.TREG_TOKEN ? "treg" : process.env.BRAVE_SEARCH_API_KEY ? "brave" : null,
  apifyMarketplaces: (() => { try { return Object.keys(JSON.parse(process.env.APIFY_ACTORS || "{}")); } catch { return []; } })(),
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

// ───────────── Google Cloud Vision — Web Detection + Logo Detection ─────────────
// Billing: Vision charges per feature per image, so WEB_DETECTION + LOGO_DETECTION on one image = 2 units.
export interface VisionLogo { description: string; score: number }
export interface VisionSummary {
  entities: { description: string; score: number }[];
  bestGuess: string[];
  logos: VisionLogo[];
  counts: { pages: number; full: number; partial: number; similar: number };
}
export interface VisionResult { findings: Found[]; summary: VisionSummary; units: number }
type VImg = { url: string };
type WebDetection = {
  pagesWithMatchingImages?: { url: string; pageTitle?: string; fullMatchingImages?: VImg[]; partialMatchingImages?: VImg[] }[];
  fullMatchingImages?: VImg[]; partialMatchingImages?: VImg[]; visuallySimilarImages?: VImg[];
  webEntities?: { entityId?: string; description?: string; score?: number }[];
  bestGuessLabels?: { label: string }[];
};
type LogoAnnotation = { description?: string; score?: number };

async function visionAnnotate(image: Uint8Array, features: { type: string; maxResults: number }[], f: FetchFn) {
  const key = process.env.GOOGLE_VISION_API_KEY;
  if (!key) throw new HttpError(503, "Google Vision is not configured");
  const r = await f(`https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ requests: [{ image: { content: Buffer.from(image).toString("base64") }, features }] }),
  });
  if (r.status === 429) throw new HttpError(429, "Google Vision quota reached — try again later");
  if (r.status === 403) throw new HttpError(502, "Google Vision refused the request (check the API key restrictions and billing)");
  if (!r.ok) throw new HttpError(502, `Google Vision failed (${r.status})`);
  const d = (await r.json()) as { responses?: { error?: { message: string }; webDetection?: WebDetection; logoAnnotations?: LogoAnnotation[] }[] };
  const res = d.responses?.[0];
  if (res?.error) throw new HttpError(502, `Google Vision: ${res.error.message.slice(0, 200)}`);
  return res ?? {};
}

const clean = (t?: string) => t?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 200) || undefined;
const https = (u?: string) => (u && /^https:\/\//i.test(u) ? u : undefined);
const logosOf = (a?: LogoAnnotation[]): VisionLogo[] =>
  (a ?? []).filter((x) => x.description).map((x) => ({ description: x.description!.slice(0, 80), score: Math.round((x.score ?? 0) * 100) / 100 })).slice(0, 10);

/** Maps a Web Detection response to findings. Pages keep their own match type; images not tied to any page are kept
 *  as image-only findings (full/partial/similar). Nothing here is a verdict: they are leads for a person to review. */
export function mapWebDetection(w: WebDetection): { findings: Found[]; counts: VisionSummary["counts"] } {
  const out: Found[] = [];
  const onPages = new Set<string>();
  for (const p of w.pagesWithMatchingImages ?? []) {
    if (!/^https?:\/\//i.test(p.url)) continue;
    const full = (p.fullMatchingImages ?? []).map((x) => x.url), partial = (p.partialMatchingImages ?? []).map((x) => x.url);
    full.concat(partial).forEach((u) => onPages.add(u));
    out.push({ url: p.url, title: clean(p.pageTitle), imageUrl: https(full[0]) ?? https(partial[0]),
      raw: { match: full.length ? "full" : "partial", kind: "page", fullImages: full.slice(0, 5), partialImages: partial.slice(0, 5) } });
  }
  const loose = (list: VImg[] | undefined, match: "full" | "partial" | "similar", cap: number) => {
    let n = 0;
    for (const x of list ?? []) {
      if (n >= cap) break;
      if (!/^https?:\/\//i.test(x.url) || onPages.has(x.url)) continue;
      out.push({ url: x.url, imageUrl: https(x.url), raw: { match, kind: "image" } }); n++;
    }
    return n;
  };
  const pages = out.length;
  const full = loose(w.fullMatchingImages, "full", 15), partial = loose(w.partialMatchingImages, "partial", 15), similar = loose(w.visuallySimilarImages, "similar", 15);
  return { findings: out, counts: { pages, full, partial, similar } };
}

export async function visionWebDetection(image: Uint8Array, f: FetchFn = fetch, opts: { logos?: boolean } = {}): Promise<VisionResult> {
  const features = [{ type: "WEB_DETECTION", maxResults: 50 }];
  if (opts.logos !== false) features.push({ type: "LOGO_DETECTION", maxResults: 10 });
  const res = await visionAnnotate(image, features, f);
  const w = res.webDetection ?? {};
  const { findings, counts } = mapWebDetection(w);
  return {
    findings, units: features.length,
    summary: {
      counts, logos: logosOf(res.logoAnnotations),
      entities: (w.webEntities ?? []).filter((e) => e.description).map((e) => ({ description: e.description!.slice(0, 80), score: Math.round((e.score ?? 0) * 100) / 100 })).slice(0, 10),
      bestGuess: (w.bestGuessLabels ?? []).map((b) => b.label.slice(0, 80)).slice(0, 3),
    },
  };
}

/** Logo Detection alone, used on a found image as a separate signal from visual similarity. */
export async function visionLogos(image: Uint8Array, f: FetchFn = fetch): Promise<VisionLogo[]> {
  return logosOf((await visionAnnotate(image, [{ type: "LOGO_DETECTION", maxResults: 10 }], f)).logoAnnotations);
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
  let type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const declared = /^image\/(jpeg|png|webp|gif)$/.test(type);
  // Alguns CDNs respondem com um tipo genérico (octet-stream) ou sem tipo: nesse caso o formato vem dos primeiros bytes.
  if (!declared && type !== "" && !/^(application|binary)\/octet-stream$/.test(type) && !/^image\//.test(type)) throw new HttpError(415, `not a supported image (${type.slice(0, 40)})`);
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new HttpError(413, "image too large");
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes.length > maxBytes) throw new HttpError(413, "image too large");
  if (!declared) {
    const sniffed = sniffImageType(bytes);
    if (!sniffed) throw new HttpError(415, `not a supported image (${type || "sem tipo"})`);
    type = sniffed;
  }
  return { bytes, type };
}

/** Formato real da imagem pelos primeiros bytes (não confia no content-type do servidor). */
export function sniffImageType(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | "image/gif" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  if (b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return "image/gif";
  return null;
}
