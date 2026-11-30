// Optional marketplace search through Apify actors (starts on the free monthly credit). Off unless APIFY_TOKEN
// and APIFY_ACTORS are configured. APIFY_ACTORS is JSON: { "<marketplace>": { "actor": "user~actor-name",
// "input": { ...actor input, where the string "{query}" is replaced by the search terms and "{max}" by the limit } } }.
// The real cost of each run is read back from Apify (usageTotalUsd) and recorded as measured.
import { HttpError } from "../agents/http";
import type { Found } from "../agents/providers";

type FetchFn = typeof fetch;
export interface ActorConf { actor: string; input: Record<string, unknown> }
export function apifyActors(): Record<string, ActorConf> {
  try { const v = JSON.parse(process.env.APIFY_ACTORS || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
export const apifyReady = () => Boolean(process.env.APIFY_TOKEN) && Object.keys(apifyActors()).length > 0;

const fill = (v: unknown, q: string, max: number): unknown =>
  typeof v === "string" ? (v === "{max}" ? max : v.replaceAll("{query}", q)) : Array.isArray(v) ? v.map((x) => fill(x, q, max)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x, q, max)])) : v;

const pick = (o: Record<string, unknown>, keys: string[]): unknown => {
  for (const k of keys) {
    let v: unknown = o;
    for (const p of k.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[p] : undefined;
    if (v != null && v !== "") return v;
  }
  return undefined;
};
const toNum = (v: unknown) => { if (typeof v === "number") return v; if (typeof v !== "string") return undefined; const n = Number(v.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : undefined; };

export function mapApifyItem(x: Record<string, unknown>, marketplace: string): Found | null {
  const url = pick(x, ["url", "link", "productUrl", "itemUrl", "permalink", "product_url"]);
  if (typeof url !== "string" || !/^https?:\/\//.test(url)) return null;
  let img = pick(x, ["image", "imageUrl", "thumbnail", "mainImage", "images.0", "image_url", "pictures.0.url", "thumbnailUrl"]);
  if (img && typeof img === "object") img = (img as { url?: unknown; src?: unknown }).url ?? (img as { src?: unknown }).src;
  const seller = pick(x, ["seller", "sellerName", "seller.name", "shopName", "shop.name", "store", "storeName", "seller_nickname", "brand"]);
  return {
    url: url.replace(/^http:\/\//, "https://"),
    title: String(pick(x, ["title", "name", "productName", "itemName"]) ?? "").slice(0, 300) || undefined,
    price: toNum(pick(x, ["price", "price.value", "currentPrice", "salePrice", "priceValue", "price_amount"])),
    currency: (() => { const c = pick(x, ["currency", "price.currency", "currencyCode"]); return typeof c === "string" ? c.slice(0, 3).toUpperCase() : undefined; })(),
    seller: typeof seller === "string" ? seller.slice(0, 160) : typeof seller === "object" && seller ? String((seller as { name?: unknown }).name ?? "").slice(0, 160) || undefined : undefined,
    imageUrl: typeof img === "string" && /^(https?:)?\/\//.test(img) ? img.replace(/^\/\//, "https://").replace(/^http:\/\//, "https://") : undefined,
    raw: { marketplace, match: "listing" },
  };
}

export async function apifySearch(marketplace: string, query: string, max = 30, f: FetchFn = fetch): Promise<{ findings: Found[]; costUsd: number | null; runId: string }> {
  const token = process.env.APIFY_TOKEN; const conf = apifyActors()[marketplace];
  if (!token || !conf?.actor) throw new HttpError(503, "Apify is not configured for this marketplace");
  const q = query.trim().slice(0, 120);
  if (q.length < 2) throw new HttpError(400, "search query is too short");
  const input = fill(conf.input ?? {}, q, max);
  const act = encodeURIComponent(conf.actor.replace("/", "~"));
  const start = await f(`https://api.apify.com/v2/acts/${act}/runs?waitForFinish=50&maxItems=${max}`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(input),
  });
  if (!start.ok) throw new HttpError(502, `Apify run failed to start (${start.status})`);
  let run = ((await start.json()) as { data: { id: string; status: string; defaultDatasetId: string; usageTotalUsd?: number } }).data;
  if (run.status === "RUNNING" || run.status === "READY") {
    const r = await f(`https://api.apify.com/v2/actor-runs/${run.id}?waitForFinish=5`, { headers: { authorization: `Bearer ${token}` } });
    if (r.ok) run = ((await r.json()) as { data: typeof run }).data;
  }
  if (run.status !== "SUCCEEDED") throw new HttpError(502, `Apify run did not finish in time (${run.status}); it may still finish on Apify's side`);
  const items = await f(`https://api.apify.com/v2/datasets/${run.defaultDatasetId}/items?clean=true&limit=${max}`, { headers: { authorization: `Bearer ${token}` } });
  if (!items.ok) throw new HttpError(502, `Apify results could not be read (${items.status})`);
  const rows = (await items.json()) as Record<string, unknown>[];
  return { findings: rows.map((x) => mapApifyItem(x, marketplace)).filter((x): x is Found => !!x), costUsd: typeof run.usageTotalUsd === "number" ? run.usageTotalUsd : null, runId: run.id };
}
