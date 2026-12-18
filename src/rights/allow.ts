// Allowlist: who may use the brand's images. Scopes are narrow on purpose: authorizing one seller on a marketplace
// must never authorize the whole marketplace. Shared by the server (filtering before the review queue), the
// screens and the tests.
export type AllowKind = "domain" | "seller" | "url" | "social";
export interface AllowEntry { kind: AllowKind | string; value: string }

const SHARED = /(^|\.)(mercadolivre|mercadolibre|shopee|amazon|magazineluiza|magalu|americanas|aliexpress|shein|temu|olx|enjoei|casasbahia|submarino|carrefour|ebay|etsy|walmart|instagram|facebook|tiktok|pinterest|youtube|x|twitter|threads|linktr)\.[a-z.]+$/i;
/** Marketplaces and social networks: shared by many sellers, so they cannot be authorized as a whole domain. */
export const isSharedHost = (host: string) => SHARED.test(host.replace(/^www\.|^m\./i, "").toLowerCase());
const host = (u: string) => { try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\.|^m\./i, "").toLowerCase(); } catch { return ""; } };
/** A site the person can be expected to recognise: a large marketplace or social network, or the brand's own
 *  site. Everything else gets a "not verified" caution next to its link. It says nothing about the site being
 *  safe or dangerous: nothing here checks that. */
export function knownSite(domain: string | null | undefined, own: (string | null | undefined)[] = []): boolean {
  const d = (domain ?? "").replace(/^www\.|^m\./i, "").toLowerCase();
  if (!d) return false;
  if (isSharedHost(d)) return true;
  return own.map((o) => (o ? host(o) : "")).filter(Boolean).some((o) => d === o || d.endsWith(`.${o}`));
}
/** A page address without scheme, www, query or trailing slash. */
export const urlKey = (u: string) => { try { const x = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`); return `${x.hostname.replace(/^www\.|^m\./i, "").toLowerCase()}${x.pathname.replace(/\/+$/, "")}`; } catch { return u.trim().toLowerCase(); } };
/** A social account as "network/handle" from a profile address or "@handle" text: "instagram.com/loja.x/" → "instagram.com/loja.x". */
export function socialKey(v: string): string {
  const t = v.trim();
  if (/^@?[\w.]{2,40}$/.test(t)) return t.replace(/^@/, "").toLowerCase();
  try { const x = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); const seg = x.pathname.split("/").filter(Boolean)[0] ?? ""; return `${x.hostname.replace(/^www\.|^m\./i, "").toLowerCase()}/${seg.replace(/^@/, "").toLowerCase()}`; } catch { return t.toLowerCase(); }
}

/** Cleans and checks a new entry. Returns the value to store, or the reason it cannot be accepted. */
export function normalizeEntry(kind: AllowKind, raw: string): { value: string } | { error: "invalid" | "shared_domain" } {
  const v = raw.trim();
  if (kind === "domain") { const h = host(v); if (!h || !h.includes(".")) return { error: "invalid" }; if (isSharedHost(h)) return { error: "shared_domain" }; return { value: h }; }
  if (kind === "url") { const h = host(v); if (!h || !h.includes(".") || !/\//.test(urlKey(v))) return { error: "invalid" }; return { value: urlKey(v).slice(0, 160) }; }
  if (kind === "social") { const k = socialKey(v); if (k.length < 2) return { error: "invalid" }; return { value: k.slice(0, 160) }; }
  if (v.length < 2) return { error: "invalid" };
  return { value: v.toLowerCase().slice(0, 160) };
}

export interface AllowTarget { url: string | null; domain: string | null; seller: string | null }
/** The entry that authorizes this finding, or null. A seller entry never covers other sellers of the same site. */
export function allowedBy(list: AllowEntry[], t: AllowTarget): AllowEntry | null {
  const d = (t.domain ?? (t.url ? host(t.url) : "")).replace(/^www\./, "").toLowerCase();
  const seller = t.seller?.trim().toLowerCase() ?? "";
  const page = t.url ? urlKey(t.url) : "";
  const account = t.url && d && isSharedHost(d) ? socialKey(t.url) : "";
  for (const a of list) {
    const v = a.value.toLowerCase();
    if (a.kind === "domain" && d && !isSharedHost(d) && (d === v || d.endsWith("." + v))) return a;
    if (a.kind === "seller" && seller && seller === v) return a;
    if (a.kind === "url" && page && (page === v || page.startsWith(v + "/"))) return a;
    if (a.kind === "social" && account && (account === v || account.endsWith("/" + v))) return a;
  }
  return null;
}
