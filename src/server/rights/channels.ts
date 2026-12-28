// Marketplace and paid-ad sources for Rights, all through treg (Adriano, 28/12/2026). Each channel is a keyword
// search that returns listings or ads for a person to review. Two kinds:
//   - direct: the platform's own search (Google Shopping, Meta ad library, Amazon, TikTok Shop);
//   - through Google: "<words> site:<marketplace>", for marketplaces treg has no search for (Shopee, Mercado Livre,
//     AliExpress, Temu, Shein, Alibaba). This only sees what Google has indexed and is labelled as such.
// A channel runs only when the workspace turned it on. Every call carries a cost cap and the workspace tag; the real
// cost comes back in a header. A failed or unreadable answer is an error, never "zero results". Results are external
// data: only address, title, seller, price and thumbnail are kept.
import { HttpError } from "../agents/http";
import type { Found } from "../agents/providers";
import { tregRows, tregSearch } from "./websearch";

type FetchFn = typeof fetch;
type Row = Record<string, unknown>;
export interface ChannelRun { found: Found[]; costUsd: number | null; shape: string; /** Outline of an answer that brought nothing (key names and list sizes only), to tell "nothing there" from "read wrong". */ sketch?: string }
export interface Channel { id: string; label: string; viaGoogle?: string; estUsd: number; run: (q: string, f: FetchFn, tag?: string) => Promise<ChannelRun> }

const str = (v: unknown, n = 300) => (typeof v === "string" && v.trim() ? v.replace(/<[^>]+>/g, "").trim().slice(0, n) : typeof v === "number" ? String(v) : undefined);
const first = (x: Row, keys: string[]): unknown => { for (const k of keys) { let v: unknown = x; for (const part of k.split(".")) v = v && typeof v === "object" ? (v as Row)[part] : undefined; if (v !== undefined && v !== null && v !== "") return v; } return undefined; };
const https = (v: unknown) => (typeof v === "string" && /^https:\/\//i.test(v) ? v.slice(0, 600) : undefined);

/** "R$ 1.299,90", "$19.99", 19.99, {value: 19.99, currency: "USD"} → amount and currency. Unknown formats give nothing. */
export function readPrice(v: unknown): { price?: number; currency?: string } {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) return { price: v };
  if (v && typeof v === "object") { const o = v as Row; const inner = readPrice(o.value ?? o.amount ?? o.price ?? o.raw ?? o.extracted_value); const cur = str(o.currency ?? o.currency_code, 3); return inner.price ? { price: inner.price, currency: cur ?? inner.currency } : {}; }
  if (typeof v !== "string") return {};
  const m = /(\d[\d.,]*)/.exec(v); if (!m) return {};
  const currency = /R\$/.test(v) ? "BRL" : /US\$|\$/.test(v) ? "USD" : /€/.test(v) ? "EUR" : /£/.test(v) ? "GBP" : undefined;
  let n = m[1].replace(/[.,]$/, "");
  const comma = n.lastIndexOf(","), dot = n.lastIndexOf(".");
  if (comma > dot) n = n.replace(/\./g, "").replace(",", ".");           // 1.299,90
  else if (dot > comma) { n = n.replace(/,/g, ""); if (currency === "BRL" && /^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, ""); } // 1,299.90 · R$ 1.299
  else n = n.replace(/,/g, "");
  const price = Number(n);
  return Number.isFinite(price) && price > 0 ? { price, currency } : {};
}

interface Call { endpoint: string; method?: "GET" | "POST"; input: Record<string, string | number>; }
/** One treg call with the shared headers and the shared reading of refusals. Returns the body and the measured cost. */
export async function tregCall(name: string, c: Call, f: FetchFn, tag?: string): Promise<{ data: unknown; costUsd: number | null }> {
  const key = process.env.TREG_TOKEN;
  if (!key) throw new HttpError(503, `${name} is not configured (TREG_TOKEN)`);
  const headers: Record<string, string> = { "X-Treg-Token": key, "X-Treg-Route-Max-Cost": "0.05" };
  if (tag && /^[A-Za-z0-9._:-]{1,128}$/.test(tag)) headers["X-Treg-Meta"] = `workspace=${tag}`;
  let url = `https://treg.to/call/${c.endpoint}`; let init: RequestInit;
  if (c.method === "GET") { url += `?${new URLSearchParams(Object.entries(c.input).map(([k, v]) => [k, String(v)])).toString()}`; init = { method: "GET", headers }; }
  else init = { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(c.input) };
  let r: Response;
  try { r = await f(url, { ...init, signal: AbortSignal.timeout(40000) }); }
  catch (e) { throw new HttpError(502, `${name} failed: ${e instanceof Error ? e.message.slice(0, 120) : "network error"}`); }
  const code = r.headers.get("x-treg-error-code") ?? "";
  if (r.status === 401 || (r.status === 403 && !code)) throw new HttpError(503, `${name}: the key was refused by the provider`);
  if (r.status === 402 || code === "funds_required") throw new HttpError(503, `${name}: the provider has no balance or the call is above the cost cap (${code || "402"})`);
  if (r.status === 429) throw new HttpError(429, `${name}: provider limit reached (${code || "429"})`);
  if (!r.ok) throw new HttpError(502, `${name} failed: HTTP ${r.status}${code ? ` ${code}` : ""}`);
  const data = await r.json().catch(() => null);
  if (!data || typeof data !== "object") throw new HttpError(502, `${name} returned an unreadable answer`);
  const micro = Number(r.headers.get("x-treg-cost-micro"));
  return { data, costUsd: r.headers.has("x-treg-cost-micro") && Number.isFinite(micro) ? micro / 1e6 : null };
}
/** No rows AND none of the keys an empty answer would carry: the format changed, which must not read as "nothing found". */
const assertReadable = (name: string, data: unknown, rows: Row[], emptyKeys: RegExp) => {
  if (rows.length) return;
  const keys = (v: unknown, d: number): string[] => (v && typeof v === "object" && !Array.isArray(v) && d < 3 ? Object.entries(v as Row).flatMap(([k, x]) => [k, ...keys(x, d + 1)]) : []);
  if (!keys(data, 0).some((k) => emptyKeys.test(k))) throw new HttpError(502, `${name} answered in a format we could not read`);
};
/** Key names and list sizes of an answer, four levels deep, no values. */
export function sketch(v: unknown, depth = 0): string {
  if (Array.isArray(v)) return `[${v.length}${v.length && depth < 4 ? `:${sketch(v[0], depth + 1)}` : ""}]`;
  if (v && typeof v === "object") return depth >= 4 ? "{…}" : `{${Object.entries(v as Row).slice(0, 14).map(([k, x]) => `${k.slice(0, 24)}${x && typeof x === "object" ? sketch(x, depth + 1) : ""}`).join(",")}}`;
  return "";
}
const out = (found: Found[], costUsd: number | null, shape: string, data: unknown): ChannelRun => ({ found, costUsd, shape: shapeOf(shape, data), ...(found.length ? {} : { sketch: sketch(data).slice(0, 700) }) });
const shapeOf = (shape: string, data: unknown) => shape || Object.keys(data as object).slice(0, 6).join(",");

async function shopping(q: string, f: FetchFn, tag?: string): Promise<ChannelRun> {
  const { data, costUsd } = await tregCall("Google Shopping", { endpoint: "serper.google.serp.shopping", input: { q, gl: "br", hl: "pt-br", num: 40 } }, f, tag);
  const { rows, shape } = tregRows(data, (x) => typeof x.link === "string" || typeof x.url === "string" || typeof x.product_link === "string");
  assertReadable("Google Shopping", data, rows, /^(shopping|results|products|searchParameters)$/i);
  const found: Found[] = [];
  for (const x of rows) {
    const url = str(first(x, ["link", "url", "product_link"]), 600);
    if (!url || !/^https?:\/\//i.test(url)) continue;
    found.push({ url, title: str(x.title), seller: str(first(x, ["source", "seller", "merchant", "store"]), 120), ...readPrice(first(x, ["price", "extracted_price"])), imageUrl: https(first(x, ["imageUrl", "thumbnail", "image"])), raw: { match: "listing", kind: "shopping", query: q } });
  }
  return out(found, costUsd, shape, data);
}

async function metaAds(q: string, f: FetchFn, tag?: string): Promise<ChannelRun> {
  const { data, costUsd } = await tregCall("Meta ads", { endpoint: "treg.meta-ads.library.search", input: { q, country: "BR" } }, f, tag);
  const isAd = (x: Row) => ["id", "ad_archive_id", "ad_id", "ad_snapshot_url", "page_name", "page_id", "url"].some((k) => typeof x[k] === "string" || typeof x[k] === "number");
  const { rows, shape } = tregRows(data, isAd);
  assertReadable("Meta ads", data, rows, /^(ads|results|data)$/i);
  const found: Found[] = [];
  for (const x of rows) {
    const id = str(first(x, ["ad_archive_id", "ad_id", "id"]), 40);
    // The ad's public page in the ad library is the evidence. A snapshot link from the Graph API carries an access
    // token, so it is never stored.
    const lib = id && /^\d{5,}$/.test(id) ? `https://www.facebook.com/ads/library/?id=${id}` : undefined;
    const given = str(first(x, ["url", "ad_library_url", "link"]), 600);
    const url = lib ?? (given && /^https?:\/\//i.test(given) && !/access_token=/i.test(given) ? given : undefined);
    if (!url) continue;
    const bodies = first(x, ["ad_creative_bodies", "body.text", "body", "text", "ad_text", "snapshot.body.text"]);
    const text = str(Array.isArray(bodies) ? bodies[0] : bodies, 400);
    const page = str(first(x, ["page_name", "snapshot.page_name", "advertiser", "page.name"]), 120);
    found.push({ url, title: page ? `${page}${text ? `: ${text.slice(0, 160)}` : ""}` : text, seller: page, imageUrl: https(first(x, ["image_url", "snapshot.images.0.original_image_url", "thumbnail", "media.0.url", "images.0"])),
      raw: { match: "listing", kind: "meta_ad", query: q, snippet: text, landing: str(first(x, ["link_url", "snapshot.link_url", "landing_page", "cta_link"]), 300), started: str(first(x, ["ad_delivery_start_time", "start_date", "started_at"]), 40) } });
  }
  return out(found, costUsd, shape, data);
}

async function amazon(q: string, f: FetchFn, tag?: string): Promise<ChannelRun> {
  const { data, costUsd } = await tregCall("Amazon", { endpoint: "treg.amazon.search.products", input: { q, country: "br" } }, f, tag);
  const { rows, shape } = tregRows(data, (x) => typeof x.asin === "string" || typeof x.url === "string" || typeof x.link === "string");
  assertReadable("Amazon", data, rows, /^(products|results|organic_results)$/i);
  const found: Found[] = [];
  for (const x of rows) {
    const asin = str(x.asin, 20);
    let url = str(first(x, ["url", "link", "product_url"]), 600);
    if (url && url.startsWith("/")) url = `https://www.amazon.com.br${url}`;
    if (!url && asin && /^[A-Z0-9]{10}$/.test(asin)) url = `https://www.amazon.com.br/dp/${asin}`;
    if (!url || !/^https?:\/\//i.test(url)) continue;
    found.push({ url: url.split("/ref=")[0], title: str(x.title), seller: str(first(x, ["seller", "brand", "sold_by"]), 120), ...readPrice(first(x, ["price", "extracted_price", "price_string"])), imageUrl: https(first(x, ["image", "thumbnail", "image_url", "imageUrl"])), raw: { match: "listing", kind: "amazon", query: q, asin, sponsored: x.sponsored === true || x.is_sponsored === true } });
  }
  return out(found, costUsd, shape, data);
}

async function tiktokShop(q: string, f: FetchFn, tag?: string): Promise<ChannelRun> {
  const { data, costUsd } = await tregCall("TikTok Shop", { endpoint: "tikhub.tiktok-shop-web-fetch-search-products-list-v2", method: "GET", input: { search_word: q, offset: 0, region: "BR" } }, f, tag);
  const { rows, shape } = tregRows(data, (x) => ["product_id", "productId", "seo_url", "product_url"].some((k) => typeof x[k] === "string" || typeof x[k] === "number") && (typeof x.title === "string" || typeof x.product_name === "string" || typeof x.name === "string"), 5);
  assertReadable("TikTok Shop", data, rows, /^(products|product_list|items|data)$/i);
  const found: Found[] = [];
  for (const x of rows) {
    const id = str(first(x, ["product_id", "productId"]), 40);
    const given = str(first(x, ["product_url", "seo_url", "url"]), 600);
    const url = given && /^https?:\/\//i.test(given) ? given : id && /^\d{6,}$/.test(id) ? `https://www.tiktok.com/view/product/${id}` : undefined;
    if (!url) continue;
    found.push({ url, title: str(first(x, ["title", "product_name", "name"])), seller: str(first(x, ["seller_info.shop_name", "shop_name", "seller.name", "shop.name"]), 120),
      ...readPrice(first(x, ["product_price_info.sale_price_format", "price.sale_price_format", "price_info.price", "format_price", "price"])), imageUrl: https(first(x, ["image.url_list.0", "cover.url_list.0", "image_url", "cover", "images.0"])), raw: { match: "listing", kind: "tiktok_shop", query: q } });
  }
  return out(found, costUsd, shape, data);
}

/** Marketplace sweep through Google Images restricted to the marketplace's site: each hit comes with the listing's
 *  picture, so it can be measured against the searched image (Adriano, 28/12/2026: listings without a picture could
 *  not be compared). Only what Google has indexed on that site. If the image search fails, the plain Google search
 *  of the same site is used, which brings pages without pictures. */
const viaGoogle = (site: string, kind: string) => async (q: string, f: FetchFn, tag?: string): Promise<ChannelRun> => {
  const query = `${q} site:${site}`.slice(0, 200);
  try {
    const { data, costUsd } = await tregCall("Google Images", { endpoint: "serper.google.serp.images", input: { q: query, gl: "br", hl: "pt-br", num: 100 } }, f, tag);
    const { rows, shape } = tregRows(data, (x) => typeof x.link === "string" && (typeof x.imageUrl === "string" || typeof x.thumbnailUrl === "string"));
    assertReadable("Google Images", data, rows, /^(images|results|searchParameters)$/i);
    const found: Found[] = []; const seen = new Set<string>();
    for (const x of rows) {
      const url = str(x.link, 600);
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      found.push({ url, title: str(x.title), imageUrl: https(x.imageUrl) ?? https(x.thumbnailUrl), raw: { match: "listing", kind, query: q, via: "google_images" } });
    }
    return out(found, costUsd, shape, data);
  } catch (e) {
    if (e instanceof HttpError && (e.status === 503 || e.status === 429)) throw e; // no key, no balance, limit: the fallback would fail the same way
    const r = await tregSearch(query, f, { tag, count: 20 });
    return { found: r.found.map((x) => ({ ...x, raw: { ...x.raw, match: "listing", kind, query: q, via: "google_search" } })), costUsd: r.costUsd, shape: `fallback:${r.shape ?? ""}` };
  }
};

export const CHANNELS: Channel[] = [
  { id: "google_shopping", label: "Google Shopping", estUsd: 0.002, run: shopping },
  { id: "meta_ads", label: "Meta ads", estUsd: 0.01, run: metaAds },
  { id: "amazon", label: "Amazon", estUsd: 0.0135, run: amazon },
  { id: "tiktok_shop", label: "TikTok Shop", estUsd: 0.001, run: tiktokShop },
  { id: "shopee", label: "Shopee", viaGoogle: "shopee.com.br", estUsd: 0.002, run: viaGoogle("shopee.com.br", "shopee") },
  { id: "mercadolivre_web", label: "Mercado Livre", viaGoogle: "mercadolivre.com.br", estUsd: 0.002, run: viaGoogle("mercadolivre.com.br", "mercadolivre") },
  { id: "aliexpress", label: "AliExpress", viaGoogle: "aliexpress.com", estUsd: 0.002, run: viaGoogle("aliexpress.com", "aliexpress") },
  { id: "temu", label: "Temu", viaGoogle: "temu.com", estUsd: 0.002, run: viaGoogle("temu.com", "temu") },
  { id: "shein", label: "Shein", viaGoogle: "shein.com", estUsd: 0.002, run: viaGoogle("shein.com", "shein") },
  { id: "alibaba", label: "Alibaba", viaGoogle: "alibaba.com", estUsd: 0.002, run: viaGoogle("alibaba.com", "alibaba") },
];
export const channelById = (id: string) => CHANNELS.find((c) => c.id === id);
export const channelsReady = () => Boolean(process.env.TREG_TOKEN);
