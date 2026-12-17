// Server side of the violation-type suggestion: gathers the signals the server can see (provider match, page
// metadata, logo detection, price vs official price, repeat domains, authorized list) and stores the suggestion.
// The authorized list is applied here: a finding on an authorized domain/seller is marked "authorized" with the
// reason recorded, and can be reopened by a person.
import type { Db } from "../agents/http";
import { classify } from "../../rights/classify";
import { allowedBy } from "../../rights/allow";

interface Cand { url?: string | null; id: string; source: string; match_type: string | null; domain: string | null; title: string | null; seller: string | null; price: number | null; status: string; asset_id: string | null; logo: { logos?: { description: string }[] } | null; last_seen_at: string | null; created_at: string; page_meta: { title?: string; price?: number; seller?: string } | null }
interface Ctx { brand: string | null; assets: Map<string, { brand: string | null; official_price: number | null }>; official: string[]; authorized: { kind: string; value: string }[]; repeat: Set<string> }

const host = (u: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, "").toLowerCase() : null; } catch { return null; } };

export async function suggestionContext(db: Db, ws: string): Promise<Ctx> {
  const [w, assets, authorized, confirmed] = await Promise.all([
    db.one<{ name: string }>(`workspaces?id=eq.${ws}&select=name`),
    db.select<{ id: string; brand: string | null; official_price: number | null; official_url: string | null; source_url: string | null }>(`rights_assets?workspace_id=eq.${ws}&select=id,brand,official_price,official_url,source_url`),
    db.select<{ kind: string; value: string }>(`rights_authorized?workspace_id=eq.${ws}&select=kind,value`),
    db.select<{ domain: string | null }>(`rights_candidates?workspace_id=eq.${ws}&status=in.(confirmed,investigating)&select=domain&limit=5000`),
  ]);
  const official = [...new Set(assets.flatMap((a) => [host(a.official_url), host(a.source_url)]).filter((x): x is string => !!x))];
  const brand = assets.find((a) => a.brand)?.brand ?? w.name;
  return { brand, official, authorized, assets: new Map(assets.map((a) => [a.id, a])), repeat: new Set(confirmed.map((c) => c.domain).filter((x): x is string => !!x)) };
}

/** Authorized entities are filtered before the review queue. Scopes are narrow: see src/rights/allow.ts. */
export function isAuthorized(ctx: Ctx, domain: string | null, seller: string | null, url: string | null = null) {
  return allowedBy(ctx.authorized, { domain, seller, url }) !== null;
}

export async function applySuggestions(db: Db, ws: string, ids: string[], ctx?: Ctx) {
  if (!ids.length) return;
  const c = ctx ?? await suggestionContext(db, ws);
  const rows = await db.select<Cand>(`rights_candidates?workspace_id=eq.${ws}&id=in.(${ids.join(",")})&select=id,source,match_type,domain,title,seller,price,status,asset_id,logo,last_seen_at,created_at,page_meta,url`);
  for (const r of rows) {
    const a = r.asset_id ? c.assets.get(r.asset_id) : undefined;
    const brand = a?.brand ?? c.brand;
    const seller = r.seller ?? r.page_meta?.seller ?? null;
    const res = classify({
      source: r.source, match: r.match_type, domain: r.domain, title: r.title ?? r.page_meta?.title ?? null, seller, price: r.price ?? r.page_meta?.price ?? null,
      officialPrice: a?.official_price ?? null, brand, officialDomains: c.official, repeatDomain: !!r.domain && c.repeat.has(r.domain),
      logoMatch: !!brand && !!r.logo?.logos?.some((l) => l.description.toLowerCase().includes(brand.toLowerCase())),
      seenAgain: !!r.last_seen_at && new Date(r.last_seen_at).getTime() - new Date(r.created_at).getTime() > 3600_000,
    });
    const patch: Record<string, unknown> = { suggested_type: res.type, confidence: res.score, signals: { reasons: res.reasons, level: res.level, at: new Date().toISOString() } };
    if (r.status === "new" && isAuthorized(c, r.domain, seller, r.url ?? null)) { patch.status = "authorized"; patch.review_reason = "Lista de vendedores/domínios autorizados · Authorized list"; }
    if (r.status === "new" && res.reasons.includes("official_domain")) { patch.status = "authorized"; patch.review_reason = "Domínio oficial da marca · Brand's own domain"; }
    await db.update("rights_candidates", `id=eq.${r.id}&workspace_id=eq.${ws}`, patch);
  }
}
