// Reads the public page of a finding (no browser, no login, robots.txt respected) and stores what it shows:
// title, price, seller, image, availability, HTTP status. With `recheck`, verifies whether a filed case's page
// is gone (404/410): the result is recorded as a server observation; a person still closes the case.
import { authorize, body, handle, HttpError, isUuid, json } from "../agents/http";
import { applySuggestions } from "./suggest";
import { allowedByRobots, fetchText, pageMeta } from "./web";
import { cloneSignals, visibleText } from "../../rights/clone";
import { cleanProfile } from "../../rights/queries";
import type { Db } from "../agents/http";

/** Website-cloning signals for a page that was just read, from the brand profile, the catalog texts and what was
 *  already found on that domain. Stored with the page reading; a person still decides. */
export async function cloneFor(db: Db, ws: string, cand: { id: string; domain: string | null }, html: string, meta: { title?: string } | null) {
  if (!cand.domain) return null;
  const [settings, assets, same, wsRow] = await Promise.all([
    db.select<{ brand: unknown }>(`rights_settings?workspace_id=eq.${ws}&select=brand`),
    db.select<{ name: string; brand: string | null; description: string | null; official_url: string | null; source_url: string | null }>(`rights_assets?workspace_id=eq.${ws}&archived_at=is.null&select=name,brand,description,official_url,source_url&limit=500`),
    db.select<{ asset_image_id: string | null; match_type: string | null; logo: { logos?: { description: string }[] } | null }>(`rights_candidates?workspace_id=eq.${ws}&domain=eq.${encodeURIComponent(cand.domain)}&select=asset_image_id,match_type,logo&limit=500`),
    db.one<{ name: string }>(`workspaces?id=eq.${ws}&select=name`),
  ]);
  const b = cleanProfile(settings[0]?.brand);
  const brand = b.name || assets.find((a) => a.brand)?.brand || wsRow.name;
  const host = (u: string | null | undefined) => { try { return u ? new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase() : null; } catch { return null; } };
  const official = [...new Set([host(b.website), ...assets.flatMap((a) => [host(a.official_url), host(a.source_url)])].filter((x): x is string => !!x))];
  const images = new Set(same.filter((c) => c.asset_image_id && (c.match_type === "full" || c.match_type === "partial")).map((c) => c.asset_image_id)).size;
  const logoMatch = same.some((c) => c.logo?.logos?.some((l) => l.description.toLowerCase().includes(brand.toLowerCase())));
  const site = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']{1,120})["']/i)?.[1] ?? null;
  return cloneSignals({ domain: cand.domain, brand, altNames: b.alt_names, officialDomains: official, title: meta?.title ?? null, siteName: site, text: visibleText(html), brandTexts: [b.description ?? "", ...assets.map((a) => a.description ?? "")].filter(Boolean), catalogImagesOnDomain: images, logoMatch });
}

export async function POST(req: Request): Promise<Response> {
  return handle(async () => {
    const b = await body<{ workspaceId?: string; candidateId?: string; investigationId?: string }>(req);
    const ctx = await authorize(req, b.workspaceId, "rights", true);
    let candId = b.candidateId; let invId: string | null = null;
    if (b.investigationId) {
      if (!isUuid(b.investigationId)) throw new HttpError(400, "invalid case");
      const inv = await ctx.db.one<{ id: string; candidate_id: string }>(`rights_investigations?id=eq.${b.investigationId}&workspace_id=eq.${ctx.ws}&select=id,candidate_id`);
      candId = inv.candidate_id; invId = inv.id;
    }
    if (!isUuid(candId)) throw new HttpError(400, "invalid finding");
    const c = await ctx.db.one<{ id: string; url: string | null; domain: string | null }>(`rights_candidates?id=eq.${candId}&workspace_id=eq.${ctx.ws}&select=id,url,domain`);
    if (!c.url) throw new HttpError(400, "this finding has no page address");
    const at = new Date().toISOString();
    if (!(await allowedByRobots(c.url))) {
      const res = { at, status: null, result: "robots_disallowed" };
      if (invId) await ctx.db.update("rights_investigations", `id=eq.${invId}&workspace_id=eq.${ctx.ws}`, { removal_check: res });
      await ctx.db.update("rights_candidates", `id=eq.${c.id}&workspace_id=eq.${ctx.ws}`, { page_checked_at: at, page_meta: { blocked: "robots" } });
      return json(res);
    }
    let r: { status: number; text: string; url: string } | null = null; let error: string | null = null;
    try { r = await fetchText(c.url); } catch (e) { error = e instanceof Error ? e.message : "error"; }
    const status = r?.status ?? null;
    const gone = status === 404 || status === 410;
    const meta = r && status === 200 ? pageMeta(r.text, r.url) : null;
    const loginWall = !!r && (status === 401 || status === 403 || /captcha|cf-chl|access denied/i.test(r.text.slice(0, 20000)));
    const patch: Record<string, unknown> = { page_checked_at: at, http_status: status };
    const clone = r && meta ? await cloneFor(ctx.db, ctx.ws, c, r.text, meta).catch(() => null) : null;
    if (meta) patch.page_meta = clone ? { ...meta, clone } : meta; else if (loginWall) patch.page_meta = { blocked: "login_or_captcha" }; else if (error) patch.page_meta = { error: error.slice(0, 200) };
    if (invId && gone) patch.removed_verified_at = at;
    await ctx.db.update("rights_candidates", `id=eq.${c.id}&workspace_id=eq.${ctx.ws}`, patch);
    const result = gone ? "gone" : error ? "unreachable" : loginWall ? "blocked" : meta?.availability && /OutOfStock|Discontinued|SoldOut/i.test(meta.availability) ? "unavailable" : "online";
    if (invId) await ctx.db.update("rights_investigations", `id=eq.${invId}&workspace_id=eq.${ctx.ws}`, { removal_check: { at, status, result } });
    if (meta) await applySuggestions(ctx.db, ctx.ws, [c.id]);
    return json({ at, status, result, meta });
  });
}
