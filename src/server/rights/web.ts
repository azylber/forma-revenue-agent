// Public web reading for Rights, without a browser: robots.txt is respected, only public https pages, no login,
// no CAPTCHA solving, SSRF-guarded (no private addresses, redirects re-checked), size and time limited.
import { HttpError } from "../agents/http";

type FetchFn = typeof fetch;
export const UA = "FormaRightsBot/1.0 (+https://agentsbyforma.com; brand protection; respects robots.txt)";
const PRIVATE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|\[?f[cd][0-9a-f]{2}:|metadata\.google\.internal)/i;

export function safeUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw); } catch { throw new HttpError(400, "invalid url"); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new HttpError(400, "url not allowed");
  if (PRIVATE.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) || u.hostname.includes(":") || !u.hostname.includes(".")) throw new HttpError(400, "url not allowed");
  if (u.port && u.port !== "443" && u.port !== "80") throw new HttpError(400, "url not allowed");
  u.hash = "";
  return u;
}

/** GET with manual redirects (each hop re-checked), a timeout and a byte cap. Returns status even for 404/410. */
export async function fetchText(raw: string, f: FetchFn = fetch, opts: { maxBytes?: number; accept?: string; timeoutMs?: number } = {}) {
  let u = safeUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), opts.timeoutMs ?? 10_000);
    let r: Response;
    try { r = await f(u.toString(), { redirect: "manual", signal: ctl.signal, headers: { "user-agent": UA, accept: opts.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5" } }); }
    catch (e) { clearTimeout(t); throw new HttpError(502, `could not reach ${u.hostname}: ${e instanceof Error ? e.message : "error"}`.slice(0, 200)); }
    clearTimeout(t);
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { u = safeUrl(new URL(r.headers.get("location")!, u).toString()); continue; }
    const max = opts.maxBytes ?? 2_500_000;
    const buf = new Uint8Array(await r.arrayBuffer());
    const text = new TextDecoder("utf-8", { fatal: false }).decode(buf.length > max ? buf.slice(0, max) : buf);
    return { status: r.status, url: u.toString(), text, type: r.headers.get("content-type") ?? "" };
  }
  throw new HttpError(502, "too many redirects");
}

// ───────────── robots.txt ─────────────
const robotsCache = new Map<string, { rules: { allow: boolean; path: string }[]; at: number }>();
export function parseRobots(txt: string, agent = "formarightsbot") {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null; let lastWasAgent = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = line.replace(/#.*/, "").trim().match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === "user-agent") { if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (!cur) continue;
    if ((k === "allow" || k === "disallow") && (v || k === "allow")) cur.rules.push({ allow: k === "allow", path: v });
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  return (mine.length ? mine : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
}
export function robotsAllows(rules: { allow: boolean; path: string }[], path: string) {
  let best: { allow: boolean; len: number } | null = null;
  for (const r of rules) {
    const re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
    if (re.test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { allow: r.allow, len: r.path.length };
  }
  return best ? best.allow : true;
}
export async function allowedByRobots(raw: string, f: FetchFn = fetch) {
  const u = safeUrl(raw);
  let entry = robotsCache.get(u.origin);
  if (!entry || Date.now() - entry.at > 3600_000) {
    let rules: { allow: boolean; path: string }[] = [];
    try { const r = await fetchText(`${u.origin}/robots.txt`, f, { maxBytes: 300_000, accept: "text/plain", timeoutMs: 6000 }); if (r.status === 200) rules = parseRobots(r.text); }
    catch { rules = []; }
    entry = { rules, at: Date.now() }; robotsCache.set(u.origin, entry);
  }
  return robotsAllows(entry.rules, u.pathname + u.search);
}

// ───────────── page metadata ─────────────
export interface PageMeta { title?: string; description?: string; image?: string; price?: number; currency?: string; seller?: string; brand?: string; sku?: string; availability?: string; logo?: string }
const ent = (s: string) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).trim();
function metaTag(html: string, key: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${key}["'][^>]*>`, "i");
  const tag = html.match(re)?.[0]; const c = tag?.match(/content=["']([^"']*)["']/i)?.[1];
  return c ? ent(c).slice(0, 500) : undefined;
}
const num = (v: unknown) => { const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^\d.,]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) : NaN; return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined; };
const first = <T,>(v: T | T[] | undefined): T | undefined => (Array.isArray(v) ? v[0] : v);
const str = (v: unknown) => (typeof v === "string" ? ent(v).slice(0, 300) : v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string" ? ent((v as { name: string }).name).slice(0, 300) : undefined);
const imgOf = (v: unknown): string | undefined => { const x = first(v as unknown[]); return typeof x === "string" ? x : x && typeof x === "object" && typeof (x as { url?: unknown }).url === "string" ? (x as { url: string }).url : undefined; };

export function jsonLd(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (x: unknown) => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object") { out.push(x as Record<string, unknown>); const g = (x as { "@graph"?: unknown })["@graph"]; if (g) walk(g); const it = (x as { itemListElement?: unknown }).itemListElement; if (it) walk(it); const i = (x as { item?: unknown }).item; if (i) walk(i); }
      };
      walk(JSON.parse(m[1].trim()));
    } catch { /* invalid JSON-LD is skipped */ }
  }
  return out;
}
const isType = (o: Record<string, unknown>, t: string) => { const v = o["@type"]; return Array.isArray(v) ? v.includes(t) : v === t; };

export function pageMeta(html: string, base: string): PageMeta {
  const abs = (x?: string) => { if (!x) return undefined; try { const u = new URL(x, base); return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 600) : undefined; } catch { return undefined; } };
  const items = jsonLd(html);
  const p = items.find((o) => isType(o, "Product"));
  const org = items.find((o) => isType(o, "Organization") || isType(o, "Store"));
  const offer = p ? first(p.offers as Record<string, unknown> | Record<string, unknown>[] | undefined) : undefined;
  const m: PageMeta = {
    title: (p && str(p.name)) || metaTag(html, "og:title") || ent(html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ?? "") || undefined,
    description: (p && str(p.description)) || metaTag(html, "og:description") || metaTag(html, "description"),
    image: abs((p && imgOf(p.image)) || metaTag(html, "og:image")),
    price: num(offer?.price ?? offer?.lowPrice ?? metaTag(html, "product:price:amount") ?? metaTag(html, "og:price:amount")),
    currency: (str(offer?.priceCurrency) || metaTag(html, "product:price:currency") || metaTag(html, "og:price:currency"))?.slice(0, 3).toUpperCase(),
    seller: str(offer?.seller) || undefined,
    brand: (p && str(p.brand)) || undefined,
    sku: (p && (str(p.sku) || str(p.mpn))) || undefined,
    availability: typeof offer?.availability === "string" ? String(offer.availability).split("/").pop() : undefined,
    logo: abs(org ? imgOf(org.logo) : undefined),
  };
  for (const k of Object.keys(m) as (keyof PageMeta)[]) if (m[k] === undefined || m[k] === "") delete m[k];
  return m;
}
