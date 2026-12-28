// One discovery run (manual or scheduled), shared by POST /api/rights/discover and the weekly cron.
// Cost control: results are cached per image hash / query for `cache_days`; the monthly USD budget is checked
// before every paid call; the cost of each run is recorded (measured when the provider reports it, otherwise an
// estimate from the configured unit price). No provider is called that the workspace has not enabled.
import { createHash } from "node:crypto";
import { checkDiscoveryBudget, HttpError, recordProviderUsage, type Db } from "../agents/http";
import { fetchRemoteImage, searchMercadoLivre, visionWebDetection, type Found } from "../agents/providers";
import { apifyReady, apifySearch } from "./apify";
import { applySuggestions, suggestionContext } from "./suggest";
import { storeThumbs } from "./thumb";
import { channelById, channelsReady } from "./channels";
import { lensReady, lensSearch, lensUnitUsd } from "./lens";
import { webSearchReady, webSearchRun, webSearchUnitUsd } from "./websearch";

export interface Settings { weekly_scan: boolean; scan_weekday: number; images_per_scan: number; monthly_budget_usd: number; use_google_vision: boolean; use_apify: boolean; apify_marketplaces: string[]; cache_days: number; brand?: Record<string, unknown>; risk_weights?: Record<string, unknown>; channels?: string[]; use_google_lens?: boolean; use_web_search?: boolean; web_queries_per_scan?: number; scan_frequency?: "weekly" | "daily"; match_scope?: "strict" | "broad" }
export const DEFAULT_SETTINGS: Settings = { weekly_scan: false, scan_weekday: 1, images_per_scan: 20, monthly_budget_usd: 30, use_google_vision: true, use_apify: false, apify_marketplaces: [], cache_days: 7, brand: {}, risk_weights: {}, use_web_search: false, web_queries_per_scan: 5, scan_frequency: "weekly", match_scope: "broad" };
export async function settingsFor(db: Db, ws: string): Promise<Settings> {
  const [row] = await db.select<Settings>(`rights_settings?workspace_id=eq.${ws}&select=*`);
  return { ...DEFAULT_SETTINGS, ...(row ?? {}), monthly_budget_usd: Number(row?.monthly_budget_usd ?? DEFAULT_SETTINGS.monthly_budget_usd) };
}
const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString(); };
export async function spentThisMonth(db: Db, ws: string) {
  const rows = await db.select<{ cost_usd: number | null }>(`rights_discovery_runs?workspace_id=eq.${ws}&started_at=gte.${monthStart()}&select=cost_usd`);
  return rows.reduce((n, r) => n + Number(r.cost_usd ?? 0), 0);
}
// List price after Google's free tier: Web Detection US$3.50 / 1,000 images. An estimate, recorded as such.
export const visionUnitUsd = () => Number(process.env.GOOGLE_VISION_USD_PER_UNIT ?? process.env.GOOGLE_VISION_USD_PER_REQUEST ?? 0.0035) || 0.0035;
const apifyEstimate = () => Number(process.env.APIFY_EST_USD_PER_RUN ?? 0.1) || 0.1;
const MATCH = new Set(["full", "partial", "similar", "page"]);

export interface ScanInput {
  /** A fixed provider or the id of a marketplace/ad channel (see channels.ts). */
  provider: "google_vision" | "google_lens" | "mercadolivre" | "apify" | "web_search" | (string & {});
  trigger: "manual" | "scheduled";
  userId: string | null;
  assetImage?: { id: string; asset_id: string; storage_path: string };
  uploadPath?: string; imageUrl?: string; query?: string; marketplace?: string;
  /** The image this search is about, when the search itself is by words or by address (full search): results are
   *  shown and compared against it. It does not claim the findings are copies of it. */
  refPath?: string; refAssetImage?: { id: string; asset_id: string };
  /** Overrides the brand setting for this one scan. */
  scope?: "strict" | "broad";
}
export interface ScanResult { /** Where the searched image is kept, so the other searches of the same click can point at it. */ refPath?: string; runId: string; found: number; newCandidates: number; seenAgain: number; units: number; cached: boolean; costUsd: number; summary: Record<string, unknown> }

export async function runScan(db: Db, ws: string, s: Settings, inp: ScanInput): Promise<ScanResult> {
  if (inp.provider === "google_vision" && !s.use_google_vision) throw new HttpError(409, "Google Vision is turned off in scan settings");
  if (inp.provider === "apify" && (!s.use_apify || !apifyReady())) throw new HttpError(409, "Apify is not enabled or not configured");
  if (inp.provider === "web_search" && !webSearchReady()) throw new HttpError(503, "web search is not configured (TREG_TOKEN or BRAVE_SEARCH_API_KEY)");
  if (inp.provider === "google_lens" && (!s.use_google_lens || !lensReady())) throw new HttpError(409, "Google Lens is turned off in scan settings or not configured");
  const channel = channelById(inp.provider);
  if (!channel && !["google_vision", "google_lens", "mercadolivre", "apify", "web_search"].includes(inp.provider)) throw new HttpError(400, "unknown provider");
  if (channel && (!channelsReady() || !(s.channels ?? []).includes(channel.id))) throw new HttpError(409, `${channel.label} is turned off in scan settings or not configured`);
  await checkDiscoveryBudget(db, ws);
  const byImage = inp.provider === "google_vision" || inp.provider === "google_lens";
  if (byImage && !inp.assetImage && !inp.uploadPath && !inp.imageUrl) throw new HttpError(400, "choose an image to search");
  const kind = !byImage ? "keywords" : inp.assetImage ? "asset_image" : inp.uploadPath ? "upload" : "image_url";
  let image: Uint8Array | null = null; let refPath: string | undefined = inp.uploadPath ?? inp.refPath;
  if (inp.provider === "google_vision") {
    if (inp.assetImage) image = (await db.download(inp.assetImage.storage_path)).bytes;
    else if (inp.uploadPath) image = (await db.download(inp.uploadPath)).bytes;
    else if (inp.imageUrl) {
      const got = await fetchRemoteImage(inp.imageUrl); image = got.bytes;
      // Keep the searched picture, so results can be shown and measured against it ("my image is always my image").
      const ext = got.type === "image/png" ? "png" : got.type === "image/webp" ? "webp" : got.type === "image/gif" ? "gif" : "jpg";
      const path = `${ws}/rights/ref-${createHash("sha256").update(image).digest("hex").slice(0, 32)}.${ext}`;
      // Best effort: an image that is already stored (same bytes) is reused; a storage failure never stops the search.
      try { await db.upload(path, image, got.type); refPath = path; }
      catch { try { await db.download(path); refPath = path; } catch { /* no stored reference */ } }
    }
    else throw new HttpError(400, "choose an image to search");
  }
  const q = (inp.query ?? "").trim().slice(0, 120);
  // Lens opens the image by its address, so its cache is keyed by which image it is, not by the file's bytes.
  const lensRef = inp.provider === "google_lens" ? (inp.assetImage ? `asset:${inp.assetImage.id}` : inp.uploadPath ? `upload:${inp.uploadPath}` : `url:${inp.imageUrl}`) : "";
  const cacheKey = image ? createHash("sha256").update(image).digest("hex") : lensRef ? createHash("sha256").update(lensRef).digest("hex") : `${inp.marketplace ?? ""}:${q.toLowerCase()}`;
  // ":images" since 28/12/2026: answers cached before the marketplaces searched through Google brought pictures are not reused.
  const cacheProvider = inp.provider === "apify" ? `apify:${inp.marketplace}` : channelById(inp.provider)?.viaGoogle ? `${inp.provider}:images` : inp.provider;
  const [hit] = await db.select<{ result: { findings: Found[]; summary: Record<string, unknown> }; fetched_at: string }>(
    `rights_cache?workspace_id=eq.${ws}&provider=eq.${encodeURIComponent(cacheProvider)}&key=eq.${encodeURIComponent(cacheKey)}&fetched_at=gte.${new Date(Date.now() - s.cache_days * 864e5).toISOString()}&select=result,fetched_at`);

  const estimate = hit ? 0 : inp.provider === "google_vision" ? visionUnitUsd() : inp.provider === "google_lens" ? lensUnitUsd() : inp.provider === "apify" ? apifyEstimate() : inp.provider === "web_search" ? webSearchUnitUsd() : channel ? channel.estUsd : 0;
  if (estimate > 0) {
    const spent = await spentThisMonth(db, ws);
    if (spent + estimate > s.monthly_budget_usd) throw new HttpError(429, `monthly scan budget reached (US$ ${spent.toFixed(2)} of US$ ${s.monthly_budget_usd.toFixed(2)})`);
  }
  const [run] = await db.insert<{ id: string }>("rights_discovery_runs", {
    workspace_id: ws, provider: inp.provider, query: kind === "keywords" ? q : kind === "image_url" ? String(inp.imageUrl).slice(0, 300) : null,
    asset_image_id: inp.assetImage?.id ?? inp.refAssetImage?.id ?? null, asset_id: inp.assetImage?.asset_id ?? inp.refAssetImage?.asset_id ?? null, source_kind: kind, started_by: inp.userId, units: 0,
    trigger_kind: inp.trigger, cached: !!hit,
  });
  const fail = async (e: unknown) => { await db.update("rights_discovery_runs", `id=eq.${run.id}`, { status: "error", error: e instanceof Error ? e.message.slice(0, 300) : "error", finished_at: new Date().toISOString() }); return e; };

  let found: Found[]; let summary: Record<string, unknown> = {}; let units = 0; let cost = 0; let measured = false;
  if (hit) { found = hit.result.findings; summary = { ...hit.result.summary, cachedFrom: hit.fetched_at }; }
  else {
    try {
      if (inp.provider === "mercadolivre") { found = await searchMercadoLivre(q); units = 1; }
      else if (inp.provider === "web_search") { if (q.length < 2) throw new HttpError(400, "type what to search for"); const r = await webSearchRun(q, fetch, { tag: ws }); found = r.found; units = 1; if (r.costUsd != null) { cost = r.costUsd; measured = true; } else cost = webSearchUnitUsd(); summary = { query: q, via: r.via, ...(r.shape ? { shape: r.shape } : {}) }; }
      else if (inp.provider === "apify") { const r = await apifySearch(inp.marketplace!, q); found = r.findings; units = 1; if (r.costUsd != null) { cost = r.costUsd; measured = true; } else cost = apifyEstimate(); summary = { marketplace: inp.marketplace, apifyRun: r.runId }; }
      else if (channel) {
        if (q.length < 2) throw new HttpError(400, "type what to search for");
        const r = await channel.run(q, fetch, ws);
        found = r.found; units = 1; if (r.costUsd != null) { cost = r.costUsd; measured = true; } else cost = channel.estUsd; summary = { query: q, via: "treg", shape: r.shape, ...(r.sketch ? { sketch: r.sketch } : {}), ...(channel.viaGoogle ? { viaGoogle: channel.viaGoogle } : {}) };
      }
      else if (inp.provider === "google_lens") {
        const path = inp.assetImage?.storage_path ?? inp.uploadPath;
        const r = await lensSearch(path ? await db.signedUrl(path, 900) : String(inp.imageUrl), fetch, { tag: ws });
        found = r.found; units = 1; if (r.costUsd != null) { cost = r.costUsd; measured = true; } else cost = lensUnitUsd(); summary = { via: "treg", shape: r.shape };
      }
      else {
        // Logo detection on our OWN catalog image tells us nothing about infringements: only Web Detection there.
        const r = await visionWebDetection(image!, fetch, { logos: kind !== "asset_image" });
        found = r.findings; summary = { ...r.summary }; units = r.units; cost = units * visionUnitUsd();
      }
    } catch (e) { throw await fail(e); }
    await recordProviderUsage(db, ws, inp.provider, units, units ? cost / units : null).catch(() => undefined);
    await db.insert("rights_cache", { workspace_id: ws, provider: cacheProvider, key: cacheKey, result: { findings: found, summary }, units }, { upsert: "workspace_id,provider,key" }).catch(() => undefined);
    // upsert with ignore-duplicates keeps an old row: refresh it explicitly.
    await db.update("rights_cache", `workspace_id=eq.${ws}&provider=eq.${encodeURIComponent(cacheProvider)}&key=eq.${encodeURIComponent(cacheKey)}`, { result: { findings: found, summary }, units, fetched_at: new Date().toISOString() }).catch(() => undefined);
  }

  // Strict: an image that only "looks similar" is not saved for review. The count of what was left out is kept
  // with the run, so a strict scan never reads as "nothing found" when the provider did return something.
  // Everything the provider returns is saved; what shows in the queue is decided by the brand's similarity cut.
  const scope = inp.scope ?? "broad";
  const kept = inp.provider === "google_vision" && scope === "strict" ? found.filter((x) => x.raw?.match !== "similar") : found;
  const leftOut = found.length - kept.length;
  let inserted: { id: string }[] = []; let seenAgain = 0;
  try {
    const seen = new Set<string>();
    const fresh = kept.filter((x) => x.url && !seen.has(x.url) && seen.add(x.url));
    const existing = fresh.length ? new Map((await db.select<{ id: string; url: string }>(`rights_candidates?workspace_id=eq.${ws}&source=eq.${inp.provider}&select=id,url&limit=20000`)).map((r) => [r.url, r.id])) : new Map<string, string>();
    const now = new Date().toISOString();
    const again = fresh.filter((x) => existing.has(x.url)).map((x) => existing.get(x.url)!);
    if (again.length && !hit) { await db.update("rights_candidates", `id=in.(${again.join(",")})`, { last_seen_at: now }); seenAgain = again.length; }
    // Findings recorded without their catalog image (older versions): this scan searched with a known image,
    // so the association is certain. Only empty fields are filled; an existing association is never replaced.
    if (again.length && inp.assetImage) await db.update("rights_candidates", `id=in.(${again.join(",")})&workspace_id=eq.${ws}&asset_image_id=is.null`, { asset_image_id: inp.assetImage.id, asset_id: inp.assetImage.asset_id }).catch(() => undefined);
    // A listing already known without a picture gets the picture this search brought: only the empty field is filled.
    if (channel) for (const x of fresh.filter((y) => existing.has(y.url) && y.imageUrl && /^https:\/\//.test(y.imageUrl)).slice(0, 100))
      await db.update("rights_candidates", `id=eq.${existing.get(x.url)}&workspace_id=eq.${ws}&image_url=is.null`, { image_url: x.imageUrl }).catch(() => undefined);
    const rows = fresh.filter((x) => !existing.has(x.url)).map((x) => ({
      workspace_id: ws, source: inp.provider, url: x.url, title: x.title ?? null, seller: x.seller ?? null, price: x.price ?? null, currency: x.currency ?? null,
      image_url: x.imageUrl && /^https:\/\//.test(x.imageUrl) ? x.imageUrl : null, raw: x.raw, discovery_run_id: run.id, created_by: inp.userId, last_seen_at: now,
      match_type: inp.provider === "google_vision" ? (MATCH.has(String(x.raw.match)) ? String(x.raw.match) : "page") : inp.provider === "google_lens" ? "similar" : inp.provider === "web_search" ? "page" : "listing",
      asset_id: inp.assetImage?.asset_id ?? null, asset_image_id: inp.assetImage?.id ?? null,
    }));
    for (let i = 0; i < rows.length; i += 100) inserted.push(...await db.insert<{ id: string }>("rights_candidates", rows.slice(i, i + 100)));
    const ids = [...inserted.map((x) => x.id), ...again];
    if (ids.length) await applySuggestions(db, ws, ids, await suggestionContext(db, ws));
  } catch (e) { throw await fail(e); }
  // Keep a copy of the new findings' images now: social-network image links expire within days.
  await storeThumbs(db, ws, inserted.map((x) => x.id)).catch(() => 0);
  await db.update("rights_discovery_runs", `id=eq.${run.id}`, {
    status: "done", results: found.length, units, cost_usd: Math.round(cost * 10000) / 10000, cost_measured: measured,
    // A one-off upload is not in the catalog: keep where it is, so results are shown beside the image searched for.
    summary: { ...summary, ...(refPath ? { upload_path: refPath } : {}), ...(inp.provider === "google_vision" ? { scope, leftOutSimilar: leftOut } : {}), newFindings: inserted.length, seenAgain }, finished_at: new Date().toISOString(),
  });
  if (inp.assetImage) await db.update("rights_assets", `id=eq.${inp.assetImage.asset_id}&workspace_id=eq.${ws}`, { last_scanned_at: new Date().toISOString() }).catch(() => undefined);
  return { refPath, runId: run.id, found: found.length, newCandidates: inserted.length, seenAgain, units, cached: !!hit, costUsd: cost, summary: { ...summary, ...(inp.provider === "google_vision" ? { scope, leftOutSimilar: leftOut } : {}) } };
}

/** Weekly plan: high-priority products first, then products with confirmed violations, then least recently scanned. */
export async function scheduledImages(db: Db, ws: string, n: number) {
  const [assets, imgs, conf] = await Promise.all([
    db.select<{ id: string; priority: string; last_scanned_at: string | null; archived_at: string | null }>(`rights_assets?workspace_id=eq.${ws}&archived_at=is.null&select=id,priority,last_scanned_at,archived_at`),
    db.select<{ id: string; asset_id: string; storage_path: string }>(`rights_asset_images?workspace_id=eq.${ws}&select=id,asset_id,storage_path&order=created_at.asc`),
    db.select<{ asset_id: string | null }>(`rights_candidates?workspace_id=eq.${ws}&status=in.(confirmed,investigating)&select=asset_id&limit=5000`),
  ]);
  const hits = new Map<string, number>(); for (const c of conf) if (c.asset_id) hits.set(c.asset_id, (hits.get(c.asset_id) ?? 0) + 1);
  const pr = (p: string) => (p === "high" ? 0 : p === "normal" ? 1 : 2);
  const order = [...assets].sort((a, b) => pr(a.priority) - pr(b.priority) || (hits.get(b.id) ?? 0) - (hits.get(a.id) ?? 0) || (a.last_scanned_at ?? "").localeCompare(b.last_scanned_at ?? ""));
  const firstImg = new Map<string, { id: string; asset_id: string; storage_path: string }>(); for (const i of imgs) if (!firstImg.has(i.asset_id)) firstImg.set(i.asset_id, i);
  return order.map((a) => firstImg.get(a.id)).filter((x): x is { id: string; asset_id: string; storage_path: string } => !!x).slice(0, n);
}
