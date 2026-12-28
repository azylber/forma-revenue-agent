// Text web search for Rights. It is the discovery side for pages that reverse image search does not reach: stores
// and listings that use the brand's name. Two providers, in this order:
//   1. treg (TREG_TOKEN): Google organic results routed by treg, paid per successful call (Adriano, 28/12/2026).
//   2. Brave Search API (BRAVE_SEARCH_API_KEY), kept as a fallback.
// Without either the provider reports "not configured": a search that cannot run is an error, never "zero
// results". Results are external data: only the address, title, snippet and thumbnail are kept.
import { HttpError } from "../agents/http";
import type { Found } from "../agents/providers";

type FetchFn = typeof fetch;
export const webSearchVia = (): "treg" | "brave" | null => (process.env.TREG_TOKEN ? "treg" : process.env.BRAVE_SEARCH_API_KEY ? "brave" : null);
export const webSearchReady = () => webSearchVia() !== null;
/** Estimate used for the budget check before the call: treg charged US$ 0.001 for a 20-result search (measured 28/12/2026), Brave US$ 0.005.
 *  With treg the real cost of each call comes back in a header and replaces the estimate. */
export const webSearchUnitUsd = () => { const v = Number(process.env.WEB_SEARCH_USD_PER_QUERY); return Number.isFinite(v) && v >= 0 ? v : webSearchVia() === "treg" ? 0.001 : 0.005; };

export interface WebSearchRun { found: Found[]; via: "treg" | "brave"; costUsd: number | null; shape?: string }
const clean = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/<[^>]+>/g, "").slice(0, n) : undefined);

/** Result rows of a treg answer. The body is the provider's own answer, sometimes wrapped in {output, raw}: the rows
 *  are the largest list of objects that carry an address, wherever it sits (up to three levels down). */
const hasAddress = (x: Record<string, unknown>) => typeof x.url === "string" || typeof x.link === "string";
export function tregRows(body: unknown, has: (x: Record<string, unknown>) => boolean = hasAddress, maxDepth = 3): { rows: Record<string, unknown>[]; shape: string } {
  let best: Record<string, unknown>[] = []; let shape = "";
  const walk = (v: unknown, path: string, depth: number) => {
    if (Array.isArray(v)) {
      const rows = v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x) && has(x as Record<string, unknown>));
      if (rows.length > best.length) { best = rows; shape = path; }
      return;
    }
    if (v && typeof v === "object" && depth < maxDepth) for (const [k, x] of Object.entries(v as Record<string, unknown>)) walk(x, path ? `${path}.${k}` : k, depth + 1);
  };
  walk(body, "", 0);
  return { rows: best, shape };
}

/** Google organic results through treg. `tag` (the workspace id) lets treg report spend per customer. */
export async function tregSearch(query: string, f: FetchFn = fetch, opts: { country?: string; count?: number; tag?: string } = {}): Promise<WebSearchRun> {
  const key = process.env.TREG_TOKEN;
  if (!key) throw new HttpError(503, "web search is not configured (TREG_TOKEN)");
  const q = query.trim().slice(0, 200);
  if (q.length < 2) throw new HttpError(400, "empty search");
  const headers: Record<string, string> = { "content-type": "application/json", "X-Treg-Token": key, "X-Treg-Route-Max-Cost": "0.02" };
  if (opts.tag && /^[A-Za-z0-9._:-]{1,128}$/.test(opts.tag)) headers["X-Treg-Meta"] = `workspace=${opts.tag}`;
  let r: Response;
  try { r = await f("https://treg.to/call/treg.google.serp.organic", { method: "POST", headers, body: JSON.stringify({ q, country: (opts.country ?? "BR").toLowerCase(), language: "pt", limit: Math.min(20, Math.max(1, opts.count ?? 20)) }), signal: AbortSignal.timeout(25000) }); }
  catch (e) { throw new HttpError(502, `web search failed: ${e instanceof Error ? e.message.slice(0, 120) : "network error"}`); }
  const code = r.headers.get("x-treg-error-code") ?? "";
  if (r.status === 401 || (r.status === 403 && !code)) throw new HttpError(503, "web search key was refused by the provider");
  if (r.status === 402 || code === "funds_required") throw new HttpError(503, `web search provider has no balance or the call is above the cost cap (${code || "402"})`);
  if (r.status === 429) throw new HttpError(429, `web search provider limit reached (${code || "429"})`);
  if (!r.ok) throw new HttpError(502, `web search failed: HTTP ${r.status}${code ? ` ${code}` : ""}`);
  const data = await r.json().catch(() => null);
  if (!data || typeof data !== "object") throw new HttpError(502, "web search returned an unreadable answer");
  const { rows, shape } = tregRows(data);
  const micro = Number(r.headers.get("x-treg-cost-micro"));
  const found: Found[] = [];
  for (const x of rows) {
    const url = typeof x.url === "string" ? x.url : typeof x.link === "string" ? x.link : "";
    if (!/^https?:\/\//i.test(url)) continue;
    const img = [x.imageUrl, x.thumbnail, x.thumbnailUrl, x.image].find((v) => typeof v === "string" && /^https:\/\//.test(v)) as string | undefined;
    found.push({ url: url.slice(0, 600), title: clean(x.title, 300), imageUrl: img?.slice(0, 600),
      raw: { match: "page", kind: "web_search", query: q, snippet: clean(x.snippet ?? x.description ?? x.excerpt, 400) } });
  }
  // An answer we could read but found no list in is said as such: it must not look like "zero results".
  if (!rows.length && !shape && !Object.keys(data as object).some((k) => /result|organic|output/i.test(k))) throw new HttpError(502, "web search answered in a format we could not read");
  return { found, via: "treg", costUsd: r.headers.has("x-treg-cost-micro") && Number.isFinite(micro) ? micro / 1e6 : null, shape: shape || Object.keys(data as object).slice(0, 6).join(",") };
}

/** One web search through whichever provider is configured (treg first). */
export async function webSearchRun(query: string, f: FetchFn = fetch, opts: { country?: string; count?: number; tag?: string } = {}): Promise<WebSearchRun> {
  if (webSearchVia() === "treg") return tregSearch(query, f, opts);
  return { found: await webSearch(query, f, opts), via: "brave", costUsd: null };
}

export async function webSearch(query: string, f: FetchFn = fetch, opts: { country?: string; count?: number } = {}): Promise<Found[]> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) throw new HttpError(503, "web search is not configured (BRAVE_SEARCH_API_KEY)");
  const q = query.trim().slice(0, 200);
  if (q.length < 2) throw new HttpError(400, "empty search");
  const u = new URL("https://api.search.brave.com/res/v1/web/search");
  u.searchParams.set("q", q); u.searchParams.set("count", String(Math.min(20, Math.max(1, opts.count ?? 20)))); u.searchParams.set("country", opts.country ?? "BR"); u.searchParams.set("safesearch", "moderate");
  let r: Response;
  try { r = await f(u, { headers: { Accept: "application/json", "X-Subscription-Token": key }, signal: AbortSignal.timeout(20000) }); }
  catch (e) { throw new HttpError(502, `web search failed: ${e instanceof Error ? e.message.slice(0, 120) : "network error"}`); }
  if (r.status === 401 || r.status === 403) throw new HttpError(503, "web search key was refused by the provider");
  if (r.status === 429) throw new HttpError(429, "web search provider rate limit or credit reached");
  if (!r.ok) throw new HttpError(502, `web search failed: HTTP ${r.status}`);
  const data = await r.json().catch(() => null) as { web?: { results?: Record<string, unknown>[] } } | null;
  if (!data || typeof data !== "object") throw new HttpError(502, "web search returned an unreadable answer");
  const out: Found[] = [];
  for (const x of data.web?.results ?? []) {
    const url = typeof x.url === "string" ? x.url : "";
    if (!/^https?:\/\//i.test(url)) continue;
    const thumb = (x.thumbnail as { original?: unknown; src?: unknown } | undefined);
    const img = typeof thumb?.original === "string" ? thumb.original : typeof thumb?.src === "string" ? thumb.src : undefined;
    out.push({ url: url.slice(0, 600), title: typeof x.title === "string" ? x.title.replace(/<[^>]+>/g, "").slice(0, 300) : undefined, imageUrl: img && /^https:\/\//.test(img) ? img.slice(0, 600) : undefined,
      raw: { match: "page", kind: "web_search", query: q, snippet: typeof x.description === "string" ? x.description.replace(/<[^>]+>/g, "").slice(0, 400) : undefined } });
  }
  return out;
}
