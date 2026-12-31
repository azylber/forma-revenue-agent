// Forma Rights — shared data, rules and dark-forest UI primitives.
// Similarity rules (documented in the Help page and in the README of the agent):
//   • Exact match       — identical file (SHA-256), PDQ distance ≤ 31 on images of quality ≥ 50, or Google Vision "full matching image".
//   • Partial match     — Google Vision "partial matching image", or PDQ distance 32–63.
//   • Visually similar  — Google Vision "visually similar image" only.
//   • Possible brand    — no image match, but Logo Detection on the found image reports a logo matching the asset's brand.
//   • Insufficient      — none of the above (e.g. no image to compare).
// PDQ distance is shown as bits out of 256 in the technical details, and as an image-similarity percentage
// (equal bits out of 256) for the cut of the review queue. That percentage is similarity, never a probability.
import { CHANNEL_INFO } from "../../rights/channels-info";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { hashImage, lang, sha256Hex, tx } from "../../agents/client";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import type { AgentCtx } from "./shell";
import { classify as suggestType, type ViolationType } from "../../rights/classify";
import { evidenceOf, type Evidence } from "../../agents/rights-evidence";
import { similarityPct } from "../../agents/rights-queue";
import { riskScore, weightsFrom, type Risk, type RiskLevel } from "../../rights/risk";
import type { CloneSignals } from "../../rights/clone";
import { isMarketplace } from "../../rights/classify";
import { knownSite } from "../../rights/allow";
import type { BrandProfile } from "../../rights/queries";
export { evidenceOf, type Evidence };

// ───────────── violation types & enforcement ─────────────
export type VType = ViolationType;
export const VT: Record<string, { label: () => string; short: () => string; tone: Tone }> = {
  copyright: { label: () => tx("Violação de direitos autorais (imagem copiada)", "Copyright infringement (copied image)"), short: () => tx("Imagem copiada", "Copied image"), tone: "bad" },
  counterfeit: { label: () => tx("Suspeita de produto falsificado", "Suspected counterfeit product"), short: () => tx("Possível falsificação", "Possible counterfeit"), tone: "bad" },
  copycat: { label: () => tx("Cópia de produto ou design", "Product/design copycat"), short: () => tx("Cópia de design", "Design copy"), tone: "warn" },
  impersonation: { label: () => tx("Uso indevido da marca (se passando pela marca)", "Brand impersonation"), short: () => tx("Uso da marca", "Impersonation"), tone: "bad" },
  unauthorized_seller: { label: () => tx("Possível vendedor não autorizado", "Potentially unauthorized seller"), short: () => tx("Vendedor não autorizado?", "Unauthorized seller?"), tone: "warn" },
  unclear: { label: () => tx("Sinais insuficientes para sugerir um tipo", "Not enough signals to suggest a type"), short: () => tx("Sem sugestão", "No suggestion"), tone: "muted" },
};
export const REASON_TXT: Record<string, () => string> = {
  same_image: () => tx("mesma imagem", "same image"), partial_image: () => tx("imagem parcial", "partial image"), similar_image: () => tx("imagem semelhante", "similar image"),
  clip_similar: () => tx("CLIP: objeto muito parecido", "CLIP: very similar object"), logo_on_found_image: () => tx("logotipo da marca na imagem encontrada", "brand logo on the found image"),
  brand_in_domain: () => tx("nome da marca no domínio", "brand name in the domain"), brand_in_text: () => tx("nome da marca no título/vendedor", "brand name in title/seller"),
  price_far_below_official: () => tx("preço muito abaixo do oficial", "price far below official"), marketplace: () => tx("marketplace", "marketplace"),
  repeat_offender: () => tx("domínio com violações confirmadas", "domain with confirmed violations"), seen_again: () => tx("encontrado de novo", "found again"), official_domain: () => tx("domínio oficial da marca", "brand's own domain"),
};
export const ENF: Record<string, { label: () => string; tone: Tone }> = {
  none: { label: () => tx("Sem ação", "No action"), tone: "muted" }, drafted: { label: () => tx("Rascunho pronto", "Draft ready"), tone: "info" },
  approved: { label: () => tx("Aprovada, aguardando envio por você", "Approved, awaiting your filing"), tone: "warn" }, filed: { label: () => tx("Enviada à plataforma", "Filed with platform"), tone: "accent" },
  removed: { label: () => tx("Removido", "Removed"), tone: "good" }, rejected: { label: () => tx("Recusada pela plataforma", "Rejected by platform"), tone: "bad" }, no_response: { label: () => tx("Sem resposta", "No response"), tone: "muted" },
};
export const PLATFORMS: [string, string][] = [["mercadolivre", "Mercado Livre"], ["shopee", "Shopee"], ["amazon", "Amazon"], ["magalu", "Magalu"], ["instagram", "Instagram"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["google", "Google"], ["website", "Site"], ["other", "Outra"]];
export function guessPlatform(domain: string | null, source: string): string {
  const d = domain ?? "";
  if (source === "mercadolivre" || /mercadoli(v|b)re/.test(d)) return "mercadolivre";
  for (const [k, re] of [["shopee", /shopee/], ["amazon", /amazon/], ["magalu", /magazineluiza|magalu/], ["instagram", /instagram/], ["facebook", /facebook|fb\./], ["tiktok", /tiktok/]] as const) if (re.test(d)) return k;
  return "website";
}

// ───────────── types ─────────────
export interface Asset { id: string; name: string; kind: string; notes: string | null; sku: string | null; category: string | null; brand: string | null; official_url: string | null; archived_at: string | null; created_at: string;
  description: string | null; priority: string; official_price: number | null; currency: string; source_url: string | null; last_scanned_at: string | null }
export interface AssetImage { id: string; asset_id: string; storage_path: string; pdq_quality: number; width: number | null; height: number | null; created_at: string }
export interface Logo { description: string; score: number }
export interface Finding {
  id: string; source: string; url: string | null; domain: string | null; title: string | null; seller: string | null; price: number | null; currency: string | null;
  image_url: string | null; storage_path: string | null; pdq: string | null; pdq_quality: number | null; status: string; match_type: string | null;
  asset_id: string | null; asset_image_id: string | null; review_reason: string | null; reviewed_at: string | null; investigation_id: string | null;
  logo: { logos: Logo[]; checked_at: string } | null; last_seen_at: string | null; discovery_run_id: string | null; raw: Record<string, unknown>; created_at: string;
  suggested_type: string | null; signals: { reasons?: string[]; level?: string } | null; confidence: number | null; violation_type: string | null; clip_similarity: number | null;
  page_meta: PageMeta | null; page_checked_at: string | null; http_status: number | null; removed_verified_at: string | null;
}
export interface PageMeta { title?: string; description?: string; image?: string; price?: number; currency?: string; seller?: string; brand?: string; sku?: string; availability?: string; blocked?: string; error?: string; clone?: CloneSignals }
export interface Best { candidate_id: string; asset_id: string; asset_name: string; asset_image_id: string; pdq_distance: number; verdict: string }
export interface Case { id: string; case_number: number; title: string | null; candidate_id: string; asset_id: string | null; notes: string | null; status: string; priority: string; assigned_to: string | null; created_at: string; updated_at: string;
  platform: string | null; enforcement_status: string; filed_at: string | null; resolved_at: string | null; removal_check: { at: string; status: number | null; result: string } | null }
export interface Run { id: string; provider: string; source_kind: string | null; query: string | null; asset_id: string | null; asset_image_id: string | null; status: string; results: number; units: number; error: string | null; summary: Record<string, unknown>; started_at: string;
  trigger_kind: string; cost_usd: number | null; cost_measured: boolean; cached: boolean }
export interface Settings { weekly_scan: boolean; scan_weekday: number; images_per_scan: number; monthly_budget_usd: number; use_google_vision: boolean; use_google_lens?: boolean; channels?: string[]; use_apify: boolean; apify_marketplaces: string[]; cache_days: number; updated_at?: string; brand: BrandProfile; risk_weights: Record<string, unknown>; use_web_search: boolean; web_queries_per_scan: number; scan_frequency: "weekly" | "daily"; match_scope: "strict" | "broad"; min_similarity: number }
export interface Spend { spent_usd: number; measured_usd: number; estimated_usd: number; budget_usd: number; runs: number; cached_runs: number }
export interface Authorized { id: string; kind: string; value: string; note: string | null; created_at: string }
export const AUTH_KIND: Record<string, () => string> = { domain: () => tx("Domínio", "Domain"), seller: () => tx("Vendedor", "Seller"), url: () => tx("Página", "Page"), social: () => tx("Conta em rede social", "Social account") };
export const DEFAULT_SETTINGS: Settings = { weekly_scan: false, scan_weekday: 1, images_per_scan: 20, monthly_budget_usd: 30, use_google_vision: true, use_google_lens: false, channels: [], use_apify: false, apify_marketplaces: [], cache_days: 7, brand: {}, risk_weights: {}, use_web_search: false, web_queries_per_scan: 5, scan_frequency: "weekly", match_scope: "broad", min_similarity: 60 };
export interface Usage { runs: number; units: number; run_limit: number }

export const FINDING_COLS = "id,source,url,domain,title,seller,price,currency,image_url,storage_path,pdq,pdq_quality,status,match_type,asset_id,asset_image_id,review_reason,reviewed_at,investigation_id,logo,last_seen_at,discovery_run_id,raw,created_at,suggested_type,signals,confidence,violation_type,clip_similarity,page_meta,page_checked_at,http_status,removed_verified_at";
const CASE_COLS = "id,case_number,title,candidate_id,asset_id,notes,status,priority,assigned_to,created_at,updated_at,platform,enforcement_status,filed_at,resolved_at,removal_check";
const RUN_COLS = "id,provider,source_kind,query,asset_id,asset_image_id,status,results,units,error,summary,started_at,trigger_kind,cost_usd,cost_measured,cached";

export const canWrite = (c: AgentCtx) => ["owner", "admin", "operator"].includes(c.role);
export const base = (ws: string) => `#/rights/${ws}`;
export const ACCEPT = "image/jpeg,image/png,image/webp";
export const MAX_IMAGE = 10 * 1024 * 1024;

// ───────────── app-wide store ─────────────
export interface Store {
  c: AgentCtx;
  assets: Asset[]; images: AssetImage[]; findings: Finding[]; cases: Case[]; runs: Run[]; best: Map<string, Best>; usage: Usage | null;
  settings: Settings; spend: Spend | null; authorized: Authorized[];
  loaded: boolean; error: string;
  refresh: () => Promise<void>;
  refreshBest: () => void;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ c, children }: { c: AgentCtx; children: ReactNode }) {
  const [s, set] = useState<Omit<Store, "c" | "refresh" | "refreshBest">>({ assets: [], images: [], findings: [], cases: [], runs: [], best: new Map(), usage: null, settings: DEFAULT_SETTINGS, spend: null, authorized: [], loaded: false, error: "" });
  const loadBest = useCallback(async () => {
    const rows = await c.client.rpc<Best[]>("rights_best_matches", { p_ws: c.ws }).catch(() => [] as Best[]);
    set((x) => ({ ...x, best: new Map(rows.map((r) => [r.candidate_id, r])) }));
  }, [c]);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++seq.current; // a slower, older answer must never overwrite a newer one
    try {
      const [assets, images, findings, cases, runs, usage, settings, spend, authorized] = await Promise.all([
        c.client.select<Asset>("rights_assets", "select=id,name,kind,notes,sku,category,brand,official_url,archived_at,created_at,description,priority,official_price,currency,source_url,last_scanned_at&order=created_at.desc"),
        c.client.select<AssetImage>("rights_asset_images", "select=id,asset_id,storage_path,pdq_quality,width,height,created_at&order=created_at.asc"),
        c.client.select<Finding>("rights_candidates", `select=${FINDING_COLS}&order=created_at.desc&limit=1000`),
        c.client.select<Case>("rights_investigations", `select=${CASE_COLS}&order=case_number.desc`),
        c.client.select<Run>("rights_discovery_runs", `select=${RUN_COLS}&order=started_at.desc&limit=30`),
        c.client.rpc<Usage[]>("rights_usage", { p_ws: c.ws }).then((r) => r[0] ?? null).catch(() => null),
        c.client.select<Settings>("rights_settings", "select=weekly_scan,scan_weekday,images_per_scan,monthly_budget_usd,use_google_vision,use_google_lens,channels,use_apify,apify_marketplaces,cache_days,updated_at,brand,risk_weights,use_web_search,web_queries_per_scan,scan_frequency,match_scope,min_similarity").then((r) => r[0] ? { ...DEFAULT_SETTINGS, ...r[0], brand: r[0].brand ?? {}, risk_weights: r[0].risk_weights ?? {}, monthly_budget_usd: Number(r[0].monthly_budget_usd) } : DEFAULT_SETTINGS).catch(() => DEFAULT_SETTINGS),
        c.client.rpc<Spend[]>("rights_spend", { p_ws: c.ws }).then((r) => r[0] ? { ...r[0], spent_usd: Number(r[0].spent_usd), measured_usd: Number(r[0].measured_usd), estimated_usd: Number(r[0].estimated_usd), budget_usd: Number(r[0].budget_usd) } : null).catch(() => null),
        c.client.select<Authorized>("rights_authorized", "select=id,kind,value,note,created_at&order=created_at.desc").catch(() => [] as Authorized[]),
      ]);
      if (mine !== seq.current) return;
      set((x) => ({ ...x, assets, images, findings, cases, runs, usage, settings, spend, authorized, loaded: true, error: "" }));
      await loadBest();
    } catch (e) {
      set((x) => ({ ...x, loaded: true, error: e instanceof Error ? e.message : String(e) }));
    }
  }, [c, loadBest]);
  useEffect(() => { refresh(); }, [refresh]);
  const t = useRef<number>();
  const refreshBest = useCallback(() => { window.clearTimeout(t.current); t.current = window.setTimeout(loadBest, 900); }, [loadBest]);
  const value = useMemo(() => ({ ...s, c, refresh, refreshBest }), [s, c, refresh, refreshBest]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ───────────── images: shared cache + PDQ hashing of found images ─────────────
const blobs = new Map<string, Promise<Blob>>();
const hashed = new Set<string>();
export function findingImage(c: AgentCtx, f: Finding): (() => Promise<Blob>) | null {
  if (f.storage_path) return () => cached(`s:${f.storage_path}`, () => c.client.file(f.storage_path!));
  if (f.image_url || f.url) return () => cached(`c:${f.id}`, () => c.client.candidateImage(f.id));
  return null;
}
/** Fingerprint verdicts that mean "this is that catalog image" (identical file, same image, or a possible edit of it). */
export const MATCHING = new Set(["exact_copy", "same_image", "possible"]);
/** An image uploaded for a one-off search (not in the catalog). */
export const uploadImage = (c: AgentCtx, path: string) => () => path.startsWith("run:") ? cached(path, () => c.client.runImage(path.slice(4))) : cached(`s:${path}`, () => c.client.file(path));
export const assetImage = (c: AgentCtx, img: AssetImage) => () => cached(`s:${img.storage_path}`, () => c.client.file(img.storage_path));
function cached(k: string, load: () => Promise<Blob>) {
  if (!blobs.has(k)) blobs.set(k, load().catch((e) => { blobs.delete(k); throw e; }));
  return blobs.get(k)!;
}
/** After a found image loads, compute its PDQ once (same-origin proxy) so the database can compare it. */
async function hashFound(s: Store, f: Finding, blob: Blob, quiet = false) {
  if (f.pdq || !f.image_url || hashed.has(f.id) || !canWrite(s.c)) return;
  hashed.add(f.id);
  try {
    const [h, sha] = await Promise.all([hashImage(blob), sha256Hex(blob)]);
    await s.c.client.post("/api/rights/hash", { candidateId: f.id, pdq: h.bitstring, quality: h.pdq.quality, sha256: sha });
    if (!quiet) s.refreshBest();
  } catch { /* image cannot be decoded: stays "insufficient evidence" */ }
}

/** Measures the findings that have an image but no fingerprint yet, a few at a time, without waiting for each
 *  picture to scroll into view: the similarity cut needs the number for the whole list. Returns how many are left. */
let measuring = false;
const refBits = new Map<string, string | null>();
/** Fingerprints of the searched images (one-off or catalog), computed in the browser once each, to measure every
 *  result of a search against the image that was searched. */
export function useRefBits(refs: { key: string; load: () => Promise<Blob> }[]): Map<string, string | null> {
  const [, tick] = useState(0);
  const key = refs.map((r) => r.key).join(",");
  useEffect(() => {
    let live = true;
    for (const r of refs) if (!refBits.has(r.key)) { refBits.set(r.key, null); void r.load().then(hashImage).then((h) => { refBits.set(r.key, h.bitstring); }).catch(() => undefined).finally(() => { if (live) tick((n) => n + 1); }); }
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return refBits;
}
export const bitDistance = (a: string, b: string): number | null => { if (a.length !== 256 || b.length !== 256) return null; let n = 0; for (let i = 0; i < 256; i++) if (a[i] !== b[i]) n++; return n; };

export function useMeasure(list: Finding[]) {
  const s = useStore();
  const todo = list.filter((f) => !f.pdq && f.image_url && !hashed.has(f.id));
  const key = todo.map((f) => f.id).join(",");
  useEffect(() => {
    if (!todo.length || measuring || !canWrite(s.c)) return;
    measuring = true;
    const queue = todo.slice(0, 60);
    const one = async () => { for (let f = queue.shift(); f; f = queue.shift()) { const load = findingImage(s.c, f); try { if (load) await hashFound(s, f, await load(), true); else hashed.add(f.id); } catch { hashed.add(f.id); } } };
    void Promise.all([one(), one(), one()]).finally(() => { measuring = false; void s.refresh(); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return todo.length;
}

function useVisible<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || on) return;
    if (!("IntersectionObserver" in window)) { setOn(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setOn(true); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [on]);
  return [ref, on] as const;
}

export function Img({ load, k, alt = "", className, fit = "cover", onBlob, emptyLabel, emptyTag }: { load: (() => Promise<Blob>) | null; k: string; alt?: string; className?: string; fit?: "cover" | "contain"; onBlob?: (b: Blob) => void; emptyLabel?: string; emptyTag?: string }) {
  const [ref, visible] = useVisible<HTMLSpanElement>();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!visible || !load) return;
    let alive = true, u: string | null = null;
    load().then((b) => { if (!alive) return; u = URL.createObjectURL(b); setUrl(u); onBlob?.(b); }).catch(() => alive && setFailed(true));
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [visible, k]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={ref} className={cx("block overflow-hidden bg-r-elev", className)}>
      {url ? <img src={url} alt={alt} className={cx("h-full w-full", fit === "cover" ? "object-cover" : "object-contain")} />
        : failed || !load
          ? <span className="grid h-full w-full place-content-center justify-items-center gap-1.5 px-2 text-center text-r-muted/70" role="img" aria-label={emptyLabel ?? tx("Sem prévia", "No preview")} title={tx("Sem prévia — abra o link para ver", "No preview — open the link to see it")} data-testid="no-preview">
            <Icon name={emptyTag ? "play" : "eyeOff"} size={emptyTag ? 16 : 18} />{emptyTag && <span className="max-w-full truncate text-[9.5px] font-medium uppercase tracking-[0.04em]" data-testid="platform-tag">{emptyTag}</span>}{emptyLabel && <span className="text-[12.5px] leading-snug">{emptyLabel}</span>}</span>
          : <span className="grid h-full w-full place-items-center text-r-muted/60" aria-label={tx("Carregando imagem", "Loading image")}><Icon name="image" size={18} /></span>}
    </span>
  );
}
export function FindingImg({ f, className, fit, emptyLabel }: { f: Finding; className?: string; fit?: "cover" | "contain"; emptyLabel?: string }) {
  const s = useStore();
  return <Img load={findingImage(s.c, f)} k={f.id} className={className} fit={fit} alt={f.title ?? ""} emptyLabel={emptyLabel} emptyTag={platformOf(f) ?? undefined} onBlob={(b) => hashFound(s, f, b)} />;
}

// ───────────── similarity classification & priority ─────────────
export type Cls = "exact" | "partial" | "similar" | "brand" | "insufficient";
export const CLS: Record<Cls, { label: () => string; tone: Tone }> = {
  exact: { label: () => tx("Correspondência exata", "Exact match"), tone: "bad" },
  partial: { label: () => tx("Correspondência parcial", "Partial match"), tone: "warn" },
  similar: { label: () => tx("Visualmente semelhante", "Visually similar"), tone: "info" },
  brand: { label: () => tx("Possível correspondência de marca", "Possible brand match"), tone: "info" },
  insufficient: { label: () => tx("Evidência insuficiente", "Insufficient evidence"), tone: "muted" },
};
export interface Layer { name: string; value: string; detail?: string }

export function brandLogo(f: Finding, asset?: Asset | null): Logo | null {
  const logos = f.logo?.logos ?? [];
  if (!logos.length || !asset) return null;
  const keys = [asset.brand, asset.name].filter(Boolean).map((x) => x!.toLowerCase());
  return logos.find((l) => keys.some((k) => k.includes(l.description.toLowerCase()) || l.description.toLowerCase().includes(k))) ?? null;
}

export function classify(f: Finding, best?: Best, asset?: Asset | null): { cls: Cls; layers: Layer[] } {
  const layers: Layer[] = [];
  const m = f.match_type;
  if (f.source === "google_lens") layers.push({ name: "Google Lens", value: tx("Imagem visualmente semelhante", "Visually similar image") });
  if (f.source === "google_vision") {
    layers.push({ name: "Google Vision", value: m === "full" ? tx("Imagem completa encontrada", "Full matching image") : m === "partial" ? tx("Imagem parcial encontrada", "Partial matching image") : m === "similar" ? tx("Imagem visualmente semelhante", "Visually similar image") : tx("Página com imagem relacionada", "Page with related image"),
      detail: f.raw?.kind === "image" ? tx("Imagem encontrada sem página associada", "Image found without an associated page") : undefined });
  }
  if (best) layers.push({ name: "PDQ", value: best.verdict === "exact_copy" ? tx("Arquivo idêntico (SHA-256)", "Identical file (SHA-256)") : `${tx("Distância", "Distance")} ${best.pdq_distance}/256 bits`,
    detail: tx(`Comparado com “${best.asset_name}”. ≤ 31 = mesma imagem · 32–63 = parcial · > 63 = diferente`, `Compared with “${best.asset_name}”. ≤ 31 = same image · 32–63 = partial · > 63 = different`) });
  else if (f.image_url || f.storage_path) layers.push({ name: "PDQ", value: tx("Ainda não calculado", "Not computed yet") });
  else layers.push({ name: "PDQ", value: tx("Sem imagem para comparar", "No image to compare") });
  if (f.logo) layers.push({ name: tx("Logotipos", "Logos"), value: f.logo.logos.length ? f.logo.logos.map((l) => `${l.description} (${l.score.toFixed(2)})`).join(", ") : tx("Nenhum logotipo reconhecido", "No logo recognised"),
    detail: tx("Google Vision Logo Detection; pontuação de confiança do provedor (0–1)", "Google Vision Logo Detection; provider confidence score (0–1)") });
  const brand = brandLogo(f, asset);
  const cls: Cls = best?.verdict === "exact_copy" || best?.verdict === "same_image" || m === "full" ? "exact"
    : m === "partial" || best?.verdict === "possible" ? "partial"
    : m === "similar" ? "similar"
    : brand ? "brand" : "insufficient";
  return { cls, layers };
}

export type Level = "high" | "medium" | "low";
/** Documented priority: exact 3 · partial/brand 2 · similar 1 · +1 listing with a price · +1 domain with ≥ 3 findings · +1 seen again.
 *  ≥ 4 = high, 2–3 = medium, otherwise low. It orders the queue; it is not a probability. */
export function priority(f: Finding, cls: Cls, domainCount: number, signalScore = 0): { level: Level; reasons: string[] } {
  const reasons: string[] = [];
  let p = cls === "exact" ? 3 : cls === "partial" || cls === "brand" ? 2 : cls === "similar" ? 1 : 0;
  reasons.push(CLS[cls].label());
  if (f.price != null) { p++; reasons.push(tx("Anúncio com preço", "Listing with a price")); }
  if (domainCount >= 3) { p++; reasons.push(tx(`${domainCount} ocorrências no mesmo domínio`, `${domainCount} findings on the same domain`)); }
  if (f.last_seen_at && new Date(f.last_seen_at).getTime() - new Date(f.created_at).getTime() > 60_000) { p++; reasons.push(tx("Encontrado novamente em outra varredura", "Found again in a later scan")); }
  if (signalScore >= 60) { p++; reasons.push(tx("Sinais fortes de violação", "Strong violation signals")); }
  return { level: p >= 4 ? "high" : p >= 2 ? "medium" : "low", reasons };
}
export const RISK: Record<RiskLevel, { label: () => string; tone: Tone }> = {
  critical: { label: () => tx("Crítico", "Critical"), tone: "bad" }, high: { label: () => tx("Alto", "High"), tone: "bad" }, medium: { label: () => tx("Médio", "Medium"), tone: "warn" }, low: { label: () => tx("Baixo", "Low"), tone: "muted" },
};
export const RISK_PART: Record<string, () => string> = {
  image_exact: () => tx("Imagem idêntica", "Identical image"), image_perceptual: () => tx("Correspondência perceptual forte", "Strong perceptual match"), commercial: () => tx("Uso em contexto comercial", "Commercial context"),
  multiple_images: () => tx("Várias imagens originais no mesmo site", "Several original images on the same site"), official_claim: () => tx("Diz ser loja ou representante oficial", "Claims to be official"),
  clone_identity: () => tx("Reproduz a identidade da marca", "Reproduces the brand identity"), clone_images: () => tx("Várias imagens originais copiadas", "Several original images copied"), clone_texts: () => tx("Textos da marca copiados", "Brand texts copied"),
  clone_domain: () => tx("Domínio imitando a marca", "Domain imitating the brand"), clone_official: () => tx("Diz ser a loja oficial", "Claims to be the official store"),
};
export const CATEGORY: Record<string, () => string> = { image_theft: () => tx("Uso de imagem", "Image use"), website_cloning: () => tx("Possível site clonado", "Possible cloned site") };
export type { Risk };
export const LEVEL: Record<Level, { label: () => string; tone: Tone }> = {
  high: { label: () => tx("Alta", "High"), tone: "bad" }, medium: { label: () => tx("Média", "Medium"), tone: "warn" }, low: { label: () => tx("Baixa", "Low"), tone: "muted" },
};

export function useEnriched() {
  const s = useStore();
  return useMemo(() => {
    const byDomain = new Map<string, number>();
    for (const f of s.findings) if (f.domain) byDomain.set(f.domain, (byDomain.get(f.domain) ?? 0) + 1);
    const assets = new Map(s.assets.map((a) => [a.id, a]));
    const host = (u: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, "").toLowerCase() : null; } catch { return null; } };
    const official = [...new Set(s.assets.flatMap((a) => [host(a.official_url), host(a.source_url)]).filter((x): x is string => !!x))];
    const repeat = new Set(s.findings.filter((f) => f.status === "confirmed" || f.status === "investigating").map((f) => f.domain).filter((x): x is string => !!x));
    const runs = new Map(s.runs.map((r) => [r.id, r]));
    const imageIds = new Set(s.images.map((i) => i.id));
    const weights = weightsFrom(s.settings.risk_weights);
    // Distinct catalog images found on each domain (exact or partial): "multiple original images" is about the site.
    const originals = new Map<string, Set<string>>();
    for (const f of s.findings) { const img = f.asset_image_id ?? (MATCHING.has(s.best.get(f.id)?.verdict ?? "") ? s.best.get(f.id)?.asset_image_id : null); if (f.domain && img && (f.match_type === "full" || f.match_type === "partial" || MATCHING.has(s.best.get(f.id)?.verdict ?? ""))) (originals.get(f.domain) ?? originals.set(f.domain, new Set()).get(f.domain)!).add(img); }
    return s.findings.map((f) => {
      // The closest catalog image only counts as "the original" when the fingerprints actually match. The nearest
      // image of an unrelated product is not a reference for anything.
      const near = s.best.get(f.id);
      const best = near && MATCHING.has(near.verdict) ? near : undefined;
      const run = runs.get(f.discovery_run_id ?? "");
      // A search made with a one-off picture (upload or address) is about that picture: it is the reference, even
      // when some catalog image happens to look close.
      // Older searches by image address kept only the address: the server fetches and stores the picture on first view.
      const uploadRef = f.asset_image_id ? null : typeof run?.summary?.upload_path === "string" ? run.summary.upload_path : run?.source_kind === "image_url" && /^https:\/\/\S+$/i.test(run.query ?? "") ? `run:${run.id}` : null;
      const evidence = evidenceOf(f, best?.asset_image_id ?? null, runs.get(f.discovery_run_id ?? "")?.asset_image_id ?? null, imageIds);
      const asset = assets.get(f.asset_id ?? best?.asset_id ?? "") ?? null;
      const { cls, layers } = classify(f, best, asset);
      const brand = asset?.brand ?? s.assets.find((a) => a.brand)?.brand ?? s.c.wsName ?? null;
      const sug = suggestType({
        source: f.source, match: f.match_type, pdq: (best?.verdict as never) ?? null, clip: f.clip_similarity, domain: f.domain, title: f.title ?? f.page_meta?.title ?? null,
        seller: f.seller ?? f.page_meta?.seller ?? null, price: f.price ?? f.page_meta?.price ?? null, officialPrice: asset?.official_price ?? null, brand, officialDomains: official,
        logoMatch: !!brandLogo(f, asset), repeatDomain: !!f.domain && repeat.has(f.domain) && f.status !== "confirmed" && f.status !== "investigating",
        seenAgain: !!f.last_seen_at && new Date(f.last_seen_at).getTime() - new Date(f.created_at).getTime() > 3600_000,
      });
      const prio = priority(f, cls, f.domain ? byDomain.get(f.domain) ?? 0 : 0, sug.score);
      // Without both images there is nothing to compare: it cannot be a high-priority "copied image".
      if (!evidence.complete && prio.level === "high") { prio.level = "medium"; prio.reasons.push(tx("Evidência incompleta", "Incomplete evidence")); }
      const clone = f.page_meta?.clone ?? null;
      const price = f.price ?? f.page_meta?.price ?? null;
      const risk = riskScore({
        exact: cls === "exact" && evidence.complete, perceptual: cls === "partial" && evidence.complete,
        commercial: price != null || isMarketplace({ source: f.source, domain: f.domain }),
        originalsOnDomain: f.domain ? originals.get(f.domain)?.size ?? 0 : 0, officialClaim: Boolean(clone?.official), clone,
      }, weights);
      return { f, best, asset, cls, layers, prio, sug, vt: (f.violation_type as VType | null) ?? null, evidence, risk, uploadRef, sim: similarityPct(near?.pdq_distance) };
    });
  }, [s.findings, s.best, s.assets, s.images, s.runs, s.c.wsName, s.settings.risk_weights]);
}
export type Enriched = ReturnType<typeof useEnriched>[number];
export function evidenceNote(e: Evidence): string {
  if (e.complete) return "";
  if (e.missing.length === 2) return tx("Faltam a imagem original e a imagem encontrada.", "The original image and the found image are both missing.");
  return e.missing[0] === "original" ? tx("Falta a sua imagem original para comparar.", "Your original image is missing, so there is nothing to compare with.") : tx("A página foi encontrada, mas sem a imagem em si.", "The page was found, but without the image itself.");
}


// ───────────── statuses & labels ─────────────
export const STATUS: Record<string, { label: () => string; tone: Tone }> = {
  new: { label: () => tx("Aguardando revisão", "Awaiting review"), tone: "accent" },
  later: { label: () => tx("Revisar depois", "Review later"), tone: "muted" },
  confirmed: { label: () => tx("Correspondência confirmada", "Match confirmed"), tone: "bad" },
  investigating: { label: () => tx("Em investigação", "Under investigation"), tone: "warn" },
  authorized: { label: () => tx("Autorizado", "Authorized"), tone: "good" },
  dismissed: { label: () => tx("Descartado", "Dismissed"), tone: "muted" },
};
export const CASE_STATUS: Record<string, () => string> = {
  open: () => tx("Aberto", "Open"), in_review: () => tx("Em análise", "In review"), waiting: () => tx("Aguardando", "Waiting"), closed: () => tx("Encerrado", "Closed"),
};
export const sourceLabel = (s: string) => CHANNEL_INFO.find((c) => c.id === s)?.label ?? ({ google_vision: "Google Vision", google_lens: "Google Lens", mercadolivre: "Mercado Livre", apify: "Apify", web_search: tx("Busca na web", "Web search"), manual_link: tx("Link manual", "Manual link"), manual_upload: tx("Envio manual", "Manual upload") }[s] ?? s);
export const kindLabel = (k: string) => ({ product: tx("Produto", "Product"), logo: "Logo", artwork: tx("Arte", "Artwork"), photo: tx("Foto", "Photo") }[k] ?? k);
export const fmtDate = (iso: string, time = false) => new Date(iso).toLocaleString(lang(), time ? { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "short", year: "numeric" });
export const money = (v: number, cur: string | null) => { try { return new Intl.NumberFormat(lang(), { style: "currency", currency: cur || "BRL" }).format(v); } catch { return `${cur ?? ""} ${v}`; } };
export const caseId = (n: number) => `RC-${String(n).padStart(4, "0")}`;

// ───────────── UI primitives ─────────────
export type Tone = "accent" | "good" | "warn" | "bad" | "info" | "muted";
const TONES: Record<Tone, string> = {
  accent: "border-r-accent/40 bg-r-accent/10 text-r-accent",
  good: "border-r-good/40 bg-r-good/10 text-r-good",
  warn: "border-r-warn/40 bg-r-warn/10 text-r-warn",
  bad: "border-r-bad/45 bg-r-bad/10 text-r-bad",
  info: "border-r-info/40 bg-r-info/10 text-r-info",
  muted: "border-r-line bg-r-elev/60 text-r-muted",
};
export function Badge({ tone = "muted", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return <span title={title} className={cx("inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2.5 py-0.5 text-[12px] font-medium leading-5", TONES[tone])}>{children}</span>;
}
export const btn = {
  primary: "inline-flex shrink-0 whitespace-nowrap h-10 items-center justify-center gap-2 rounded-xl bg-r-accent px-4 text-[14px] font-semibold text-r-on transition hover:bg-r-accent-hi disabled:cursor-not-allowed disabled:opacity-40",
  line: "inline-flex shrink-0 whitespace-nowrap h-10 items-center justify-center gap-2 rounded-xl border border-r-line bg-r-surface px-3.5 text-[14px] font-medium text-r-text transition hover:border-r-accent/60 hover:bg-r-elev disabled:cursor-not-allowed disabled:opacity-40",
  ghost: "inline-flex shrink-0 whitespace-nowrap h-9 items-center gap-1.5 rounded-lg px-2.5 text-[13.5px] font-medium text-r-muted transition hover:bg-r-elev hover:text-r-text disabled:opacity-40",
  danger: "inline-flex shrink-0 whitespace-nowrap h-10 items-center justify-center gap-2 rounded-xl border border-r-bad/50 bg-r-bad/10 px-3.5 text-[14px] font-medium text-r-bad transition hover:bg-r-bad/20 disabled:opacity-40",
};
export const field = "h-10 w-full min-w-0 rounded-xl border border-r-line bg-r-bg px-3 text-[14px] text-r-text placeholder:text-r-muted/60 outline-none focus:border-r-accent";
/** Same look for a short field with its own width: `field` carries w-full, which wins over a width class added beside it. */
export const fieldNarrow = field.replace("w-full min-w-0 ", "flex-none ");
export function Panel({ children, className, ...rest }: { children: ReactNode; className?: string; "data-testid"?: string }) {
  return <section className={cx("min-w-0 rounded-2xl border border-r-line bg-r-surface", className)} {...rest}>{children}</section>;
}
export function PageHead({ title, sub, action, eyebrow }: { title: string; sub?: string; action?: ReactNode; eyebrow?: string }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 basis-[320px] grow">
        {eyebrow && <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.16em] text-r-accent/80">{eyebrow}</p>}
        <h1 className="serif text-[30px] leading-[1.1] text-r-text sm:text-[36px]">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[15px] text-r-muted">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </header>
  );
}
export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-2xl border border-r-line bg-r-elev text-r-accent"><Icon name={icon} size={22} /></span>
      <h2 className="serif mt-4 text-[21px] text-r-text">{title}</h2>
      {children && <div className="mt-2 max-w-md text-[14px] text-r-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
export function Note({ tone = "muted", children }: { tone?: "muted" | "bad" | "warn" | "good"; children: ReactNode }) {
  return <p role="status" className={cx("rounded-xl border px-3.5 py-2.5 text-[13.5px]", tone === "bad" ? "border-r-bad/40 bg-r-bad/10 text-r-bad" : tone === "warn" ? "border-r-warn/40 bg-r-warn/10 text-r-warn" : tone === "good" ? "border-r-good/40 bg-r-good/10 text-r-good" : "border-r-line bg-r-elev/50 text-r-muted")}>{children}</p>;
}
/** A feature planned for a later phase: says so plainly, with no simulated data. */
export function Unavailable({ phase, title, children }: { phase: 2 | 3; title: string; children: ReactNode }) {
  return (
    <Panel className="p-6" data-testid="unavailable">
      <Badge tone="muted"><Icon name="clock" size={13} /> {tx(`Disponível na fase ${phase}`, `Available in phase ${phase}`)}</Badge>
      <h2 className="serif mt-3 text-[21px] text-r-text">{title}</h2>
      <div className="mt-2 max-w-2xl text-[14px] leading-relaxed text-r-muted">{children}</div>
    </Panel>
  );
}
export function Seg<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string, IconName?][]; label: string }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-xl border border-r-line bg-r-bg p-0.5">
      {options.map(([v, l, ic]) => (
        <button key={v} type="button" onClick={() => onChange(v)} aria-pressed={value === v} title={l}
          className={cx("inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px]", value === v ? "bg-r-elev font-medium text-r-text" : "text-r-muted hover:text-r-text")}>
          {ic && <Icon name={ic} size={15} />}<span className={ic ? "sr-only sm:not-sr-only" : ""}>{l}</span>
        </button>
      ))}
    </div>
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setErr(""); setMsg("");
    try { await fn(); if (ok) setMsg(ok); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  return { busy, err, msg, run, setMsg, setErr };
}
/** The stored image is the post's cover, not the image Google matched. */
const SOCIAL: [RegExp, string][] = [[/(^|\.)instagram\.com$/, "Instagram"], [/(^|\.)tiktok\.com$/, "TikTok"], [/(^|\.)(facebook\.com|fb\.watch)$/, "Facebook"], [/(^|\.)pinterest\./, "Pinterest"], [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"], [/(^|\.)threads\.net$/, "Threads"]];
/** Social network of a finding's page (name only), or null for ordinary sites. */
export function platformOf(f: Pick<Finding, "url" | "domain">): string | null {
  let host = f.domain ?? "";
  try { if (f.url) host = new URL(f.url).hostname; } catch { /* keep the domain */ }
  host = host.replace(/^www\.|^m\./i, "").toLowerCase();
  return SOCIAL.find(([re]) => re.test(host))?.[1] ?? null;
}
/** The network's own public player for a post (shown when there is no image to display), or null. */
export function embedUrl(f: Pick<Finding, "url">): string | null {
  let u: URL;
  try { u = new URL(f.url ?? ""); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const host = u.hostname.replace(/^www\.|^m\./i, "").toLowerCase();
  const ig = host === "instagram.com" ? /^\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]{5,40})/.exec(u.pathname) : null;
  if (ig) return `https://www.instagram.com/${ig[1]}/${ig[2]}/embed/`;
  const tt = host === "tiktok.com" ? /\/video\/(\d{8,25})/.exec(u.pathname) : null;
  if (tt) return `https://www.tiktok.com/embed/v2/${tt[1]}`;
  if (host === "facebook.com" && /\/videos\/|\/watch|\/reel\//.test(u.pathname + u.search)) return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(u.toString())}&show_text=false`;
  return null;
}
export const isPreview = (f: Finding) => !!f.storage_path && f.storage_path.includes("/rights/preview-");
/** Links of a finding: the page (post/listing) and, when Google returned it, the matched image itself. */
export function SourceLinks({ f, className }: { f: Finding; className?: string }) {
  const img = f.image_url && f.image_url !== f.url ? f.image_url : null;
  const s = useStore();
  if (!f.url && !img) return null;
  const unknown = !!f.url && !knownSite(f.domain ?? f.url, [s.settings.brand?.website]);
  return <span className={cx("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[13px]", className)} data-testid="source-links">
    {f.url && <ExtLink href={f.url}>{tx("Abrir página", "Open page")} · {f.domain ?? f.url}</ExtLink>}
    {img && <ExtLink href={img}>{tx("Abrir imagem", "Open image")}</ExtLink>}
    {unknown && <span className="inline-flex basis-full items-center gap-1.5 text-[12.5px] text-r-warn" data-testid="site-warning" title={tx("O Ivo não verifica se o site é seguro. Este aviso aparece em todo site que não é um grande marketplace, rede social ou o site da própria marca.", "Ivo does not check whether the site is safe. This notice shows on every site that is not a large marketplace, a social network or the brand's own site.")}><Icon name="alert" size={13} className="shrink-0" />{tx("Site não verificado. Ao abrir, não baixe nada, não digite dados e não aceite notificações.", "Site not verified. When you open it, do not download anything, type data or accept notifications.")}</span>}
  </span>;
}

export function ExtLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return <a href={href} target="_blank" rel="noopener noreferrer nofollow" className={cx("inline-flex min-w-0 items-center gap-1 text-r-accent underline-offset-2 hover:underline", className)}><span className="truncate">{children}</span><Icon name="external" size={13} className="shrink-0" /></a>;
}
