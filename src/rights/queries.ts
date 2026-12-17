// Text searches that look for a brand being used elsewhere on the web, built from the brand profile and its
// catalog. Pure: shared by the server (scheduled scans), the Discover screen (suggestions) and the tests.
export interface BrandProfile { name?: string; website?: string; description?: string; alt_names?: string[]; keywords?: string[]; socials?: string[]; marketplaces?: string[]; resellers?: string[]; countries?: string[]; auto_sync?: boolean }
const clean = (s: string) => s.replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
const INTENTS_PT = ["outlet", "promoção", "desconto", "loja oficial", "comprar"];
const INTENTS_EN = ["outlet", "sale", "discount", "official store"];

/** Ordered list of searches: brand + buying intent first, then brand + product names, then protected keywords.
 *  Queries exclude the brand's own site, and never contain more than the brand's public names and product names. */
export function brandQueries(b: BrandProfile, products: string[] = [], max = 12): string[] {
  const name = clean(b.name ?? ""); if (name.length < 2) return [];
  const pt = !(b.countries?.length) || b.countries.some((c) => /^(br|pt|brasil|brazil|portugal)$/i.test(c.trim()));
  let host = ""; try { host = b.website ? new URL(/^https?:\/\//i.test(b.website) ? b.website : `https://${b.website}`).hostname.replace(/^www\./, "") : ""; } catch { /* no site */ }
  const minus = host ? ` -site:${host}` : "";
  const out: string[] = [];
  const add = (q: string) => { const v = `${clean(q)}${minus}`.slice(0, 120); if (!out.some((x) => x.toLowerCase() === v.toLowerCase())) out.push(v); };
  for (const i of pt ? INTENTS_PT : INTENTS_EN) add(`${name} ${i}`);
  for (const alt of (b.alt_names ?? []).map(clean).filter((x) => x.length >= 3).slice(0, 2)) add(`${alt} ${pt ? "loja" : "store"}`);
  for (const p of products.map(clean).filter((x) => x.length >= 3).slice(0, 6)) add(p.toLowerCase().includes(name.toLowerCase()) ? p : `${name} ${p}`);
  for (const k of (b.keywords ?? []).map(clean).filter((x) => x.length >= 3).slice(0, 4)) add(k.toLowerCase().includes(name.toLowerCase()) ? k : `${name} ${k}`);
  return out.slice(0, max);
}
/** Brand profile as stored (jsonb): only known fields, trimmed and size-limited. */
export function cleanProfile(raw: unknown): BrandProfile {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const list = (v: unknown, n = 20) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, 160)).filter(Boolean))].slice(0, n) : []);
  return { name: str(r.name, 80), website: str(r.website, 200), description: str(r.description, 1000), alt_names: list(r.alt_names), keywords: list(r.keywords), socials: list(r.socials), marketplaces: list(r.marketplaces), resellers: list(r.resellers), countries: list(r.countries), auto_sync: r.auto_sync !== false };
}
