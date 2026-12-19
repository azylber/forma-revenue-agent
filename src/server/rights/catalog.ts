// Catalog import: reads the brand's own public store and lists its products (name, SKU, description, price,
// images, page URL) plus the brand logo. Tries, in order: Shopify products.json, WooCommerce Store API,
// the sitemap's product pages (JSON-LD / Open Graph), and the page itself. robots.txt is respected.
// Step 2 ("image"): downloads one product image into the workspace's private folder for the browser to index.
import { createHash, randomUUID } from "node:crypto";
import { authorize, body, handle, HttpError, json } from "../agents/http";
import { fetchRemoteImage } from "../agents/providers";
import { allowedByRobots, fetchText, jsonLd, pageMeta, safeUrl } from "./web";

type FetchFn = typeof fetch;
export interface CatalogItem { name: string; sku?: string; description?: string; price?: number; currency?: string; url?: string; images: string[]; category?: string; brand?: string }
export interface CatalogResult { method: string; items: CatalogItem[]; logo?: string; brand?: string; notes: string[] }
const MAX_ITEMS = 300, MAX_PAGES = 60;
const strip = (h?: string) => (h ? h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 1500) : undefined);
const https = (x?: string) => (x ? x.replace(/^\/\//, "https://").replace(/^http:\/\//, "https://") : undefined);
const dedupe = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x && /^https:\/\//.test(x)))].slice(0, 6);

async function shopify(origin: string, f: FetchFn): Promise<CatalogItem[] | null> {
  const items: CatalogItem[] = [];
  for (let page = 1; page <= 4 && items.length < MAX_ITEMS; page++) {
    const r = await fetchText(`${origin}/products.json?limit=250&page=${page}`, f, { accept: "application/json" }).catch(() => null);
    if (!r || r.status !== 200 || !/json/.test(r.type)) return page === 1 ? null : items;
    let d: { products?: { title: string; handle: string; body_html?: string; product_type?: string; vendor?: string; variants?: { sku?: string; price?: string }[]; images?: { src: string }[] }[] };
    try { d = JSON.parse(r.text); } catch { return page === 1 ? null : items; }
    if (!d.products?.length) break;
    for (const p of d.products) items.push({
      name: p.title.slice(0, 160), sku: p.variants?.find((v) => v.sku)?.sku?.slice(0, 80), description: strip(p.body_html), category: p.product_type?.slice(0, 80) || undefined, brand: p.vendor?.slice(0, 80) || undefined,
      price: p.variants?.[0]?.price ? Number(p.variants[0].price) : undefined, url: `${origin}/products/${p.handle}`, images: dedupe((p.images ?? []).map((i) => https(i.src))),
    });
  }
  return items;
}

async function woo(origin: string, f: FetchFn): Promise<CatalogItem[] | null> {
  const items: CatalogItem[] = [];
  for (let page = 1; page <= 3 && items.length < MAX_ITEMS; page++) {
    const r = await fetchText(`${origin}/wp-json/wc/store/v1/products?per_page=100&page=${page}`, f, { accept: "application/json" }).catch(() => null);
    if (!r || r.status !== 200 || !/json/.test(r.type)) return page === 1 ? null : items;
    let d: { name: string; sku?: string; short_description?: string; description?: string; permalink?: string; prices?: { price?: string; currency_code?: string; currency_minor_unit?: number }; images?: { src: string }[]; categories?: { name: string }[] }[];
    try { d = JSON.parse(r.text); } catch { return page === 1 ? null : items; }
    if (!Array.isArray(d) || !d.length) break;
    for (const p of d) items.push({
      name: strip(p.name)!.slice(0, 160), sku: p.sku || undefined, description: strip(p.short_description || p.description), url: p.permalink, category: p.categories?.[0]?.name,
      price: p.prices?.price ? Number(p.prices.price) / 10 ** (p.prices.currency_minor_unit ?? 2) : undefined, currency: p.prices?.currency_code, images: dedupe((p.images ?? []).map((i) => https(i.src))),
    });
  }
  return items;
}

const PRODUCT_PATH = /\/(produto|produtos|product|products|p|item|loja|shop)\/|-p\d|\/p$|\.html$/i;
async function sitemapUrls(origin: string, f: FetchFn, notes: string[]): Promise<string[]> {
  const seen = new Set<string>(); const pages: string[] = [];
  const queue = [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`, `${origin}/sitemap-produtos.xml`];
  try { const rb = await fetchText(`${origin}/robots.txt`, f, { accept: "text/plain", maxBytes: 200_000 }); for (const m of rb.text.matchAll(/^sitemap:\s*(\S+)/gim)) queue.unshift(m[1]); } catch { /* no robots */ }
  let fetched = 0;
  while (queue.length && fetched < 8 && pages.length < 2000) {
    const sm = queue.shift()!; if (seen.has(sm)) continue; seen.add(sm); fetched++;
    const r = await fetchText(sm, f, { accept: "application/xml,text/xml" }).catch(() => null);
    if (!r || r.status !== 200) continue;
    const locs = [...r.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex/i.test(r.text)) queue.push(...locs.sort((a, b) => Number(/prod/i.test(b)) - Number(/prod/i.test(a))));
    else pages.push(...locs);
  }
  const host = new URL(origin).hostname;
  const same = pages.filter((p) => { try { return new URL(p).hostname === host; } catch { return false; } });
  const prod = same.filter((p) => PRODUCT_PATH.test(new URL(p).pathname));
  if (!same.length) notes.push("sitemap_not_found");
  return (prod.length ? prod : same).slice(0, MAX_PAGES);
}

async function fromPages(urls: string[], f: FetchFn, notes: string[]): Promise<CatalogItem[]> {
  const items: CatalogItem[] = []; let blocked = 0;
  const one = async (u: string) => {
    if (!(await allowedByRobots(u, f))) { blocked++; return; }
    const r = await fetchText(u, f).catch(() => null);
    if (!r || r.status !== 200) return;
    const products = jsonLd(r.text).filter((o) => o["@type"] === "Product" || (Array.isArray(o["@type"]) && (o["@type"] as string[]).includes("Product")));
    if (products.length > 1) {
      for (const p of products.slice(0, 50)) { const m = pageMeta(`<script type="application/ld+json">${JSON.stringify(p)}</script>`, r.url); if (m.title) items.push({ name: m.title.slice(0, 160), sku: m.sku, description: m.description, price: m.price, currency: m.currency, url: typeof p.url === "string" ? p.url : r.url, images: dedupe([m.image]), brand: m.brand }); }
      return;
    }
    const m = pageMeta(r.text, r.url);
    if (m.title && (products.length || m.price != null || m.image)) items.push({ name: m.title.slice(0, 160), sku: m.sku, description: m.description, price: m.price, currency: m.currency, url: r.url, images: dedupe([m.image]), brand: m.brand });
  };
  for (let i = 0; i < urls.length; i += 6) await Promise.all(urls.slice(i, i + 6).map(one));
  if (blocked) notes.push(`robots_blocked:${blocked}`);
  return items;
}

export async function readCatalog(raw: string, f: FetchFn = fetch): Promise<CatalogResult> {
  const start = safeUrl(raw); const origin = start.origin.replace(/^http:/, "https:"); const notes: string[] = [];
  if (!(await allowedByRobots(origin + "/", f))) throw new HttpError(403, "this site's robots.txt does not allow automated reading");
  const home = await fetchText(start.toString(), f).catch(() => null);
  const hm = home && home.status === 200 ? pageMeta(home.text, home.url) : {};
  // Why nothing could be read matters to the person: a site that refuses robots is not a site with no products.
  if (!home) notes.push("home_unreachable"); else if (home.status !== 200) notes.push(`home_status:${home.status}`);
  const brand = hm.brand || (home ? (home.text.match(/<meta[^>]+property=["']og:site_name["'][^>]*content=["']([^"']+)/i)?.[1]) : undefined);
  let method = "", items: CatalogItem[] | null = null;
  items = await shopify(origin, f); if (items?.length) method = "shopify";
  if (!items?.length) { items = await woo(origin, f); if (items?.length) method = "woocommerce"; }
  if (!items?.length) { const urls = await sitemapUrls(origin, f, notes); items = await fromPages(urls, f, notes); if (items.length) method = "sitemap"; }
  if (!items?.length && home && home.status === 200) { items = await fromPages([start.toString()], f, notes); if (items.length) method = "page"; }
  const seen = new Set<string>();
  const out = (items ?? []).filter((x) => x.images.length && !seen.has(x.url ?? x.name) && seen.add(x.url ?? x.name)).slice(0, MAX_ITEMS);
  const noImg = (items ?? []).length - out.length; if (noImg > 0) notes.push(`skipped_without_image:${noImg}`);
  return { method: method || "none", items: out, logo: hm.logo, brand: brand?.slice(0, 80), notes };
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; url?: string; imageUrl?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    if (b.imageUrl) {
      const img = await fetchRemoteImage(String(b.imageUrl).replace(/^http:\/\//, "https://"));
      if (!EXT[img.type]) throw new HttpError(415, "unsupported image format");
      const path = `${ctx.ws}/rights/catalog-${randomUUID()}.${EXT[img.type]}`;
      await ctx.db.upload(path, img.bytes, img.type);
      return json({ path, sha256: createHash("sha256").update(img.bytes).digest("hex"), type: img.type });
    }
    if (!b.url) throw new HttpError(400, "store address is required");
    return json(await readCatalog(String(b.url)));
  });
}
