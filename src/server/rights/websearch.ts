// Text web search for Rights, through a provider with a public API (Brave Search API). It is the discovery side
// for pages that reverse image search does not reach: stores and listings that use the brand's name.
// Needs BRAVE_SEARCH_API_KEY. Without it the provider reports "not configured": a search that cannot run is an
// error, never "zero results". Results are external data: only the address, title, snippet and thumbnail are kept.
import { HttpError } from "../agents/http";
import type { Found } from "../agents/providers";

type FetchFn = typeof fetch;
export const webSearchReady = () => Boolean(process.env.BRAVE_SEARCH_API_KEY);
/** Published price of the Search plan (US$ 5 per 1,000 requests); override with WEB_SEARCH_USD_PER_QUERY. */
export const webSearchUnitUsd = () => { const v = Number(process.env.WEB_SEARCH_USD_PER_QUERY); return Number.isFinite(v) && v >= 0 ? v : 0.005; };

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
