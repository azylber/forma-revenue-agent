// Rights — review queue rules (pure, shared by the screen and the tests): which findings are the same thing
// repeated, what the agent recommends for one finding, and the order of the queue.
// Nothing here decides anything: a recommendation is a suggestion a person accepts or ignores.

export interface QueueFinding { id: string; url: string | null; image_url: string | null; storage_path: string | null; domain: string | null }

/** Address of a page without what does not change the page: scheme, www, fragment, tracking parameters, trailing slash. */
export function pageKey(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const keep = [...u.searchParams.entries()].filter(([k]) => !/^(utm_|fbclid$|gclid$|igsh$|igshid$|ref$|ref_src$|share$|si$)/i.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const q = keep.map(([k, v]) => `${k}=${v}`).join("&");
    return `${u.hostname.replace(/^www\.|^m\./i, "").toLowerCase()}${u.pathname.replace(/\/+$/, "")}${q ? `?${q}` : ""}`;
  } catch { return url.trim().toLowerCase() || null; }
}

/** Two findings are "the same thing repeated" when they point to the very same image file, or, with no image,
 *  to the very same page. Looking alike is not enough: that is what the comparison is for. */
export function groupKey(f: QueueFinding): string {
  if (f.image_url) return `img:${f.image_url}`;
  const p = pageKey(f.url);
  return p ? `page:${p}` : `id:${f.id}`;
}

export interface Group<T> { key: string; items: T[] }
/** Groups in the order the rows arrive: a group takes the place of its first (best ranked) row. */
export function groupRows<T>(rows: T[], finding: (r: T) => QueueFinding, on = true): Group<T>[] {
  const out: Group<T>[] = []; const at = new Map<string, Group<T>>();
  for (const r of rows) {
    const f = finding(r); const key = on ? groupKey(f) : `id:${f.id}`;
    const g = at.get(key);
    if (g) g.items.push(r); else { const n = { key, items: [r] }; at.set(key, n); out.push(n); }
  }
  return out;
}
/** A decision is offered for the whole group by default only when every repetition is on the same site:
 *  the same image on different sites may be one reseller and one copier. */
export function sameSite(domains: (string | null)[]): boolean {
  const d = new Set(domains.map((x) => (x ?? "").replace(/^www\./, "").toLowerCase()));
  return d.size === 1 && !d.has("");
}

export type Cls = "exact" | "partial" | "similar" | "brand" | "insufficient";
export type RecAction = "confirm" | "investigate" | "authorized" | "dismiss" | "check";
export interface RecInput { cls: Cls; complete: boolean; missing: ("original" | "found")[]; reasons: string[]; score: number }
export interface Recommendation { action: RecAction; why: string[] }

/** What the agent suggests doing with one finding, from the signals it already has. `why` are codes the screen
 *  turns into sentences. Order matters: the first rule that applies wins. */
export function recommend(i: RecInput): Recommendation {
  const has = (x: string) => i.reasons.includes(x);
  if (has("official_domain")) return { action: "authorized", why: ["official_domain"] };
  if (!i.complete) return { action: "check", why: i.missing.map((m) => `missing_${m}`) };
  const context = ["repeat_offender", "price_far_below_official", "brand_in_domain", "logo_on_found_image"].filter(has);
  if (i.cls === "exact") {
    if (has("repeat_offender") || has("price_far_below_official") || i.score >= 60) return { action: "investigate", why: ["same_image", ...context] };
    return { action: "confirm", why: ["same_image"] };
  }
  if (i.cls === "partial") return { action: "check", why: ["partial_image", ...context] };
  if (i.cls === "brand") return { action: "check", why: ["logo_on_found_image", ...context.filter((x) => x !== "logo_on_found_image")] };
  if (context.length) return { action: "check", why: [i.cls === "similar" ? "similar_image" : "no_image_match", ...context] };
  return { action: "dismiss", why: [i.cls === "similar" ? "only_similar" : "no_image_match"] };
}

export interface RankInput { level: "high" | "medium" | "low"; score: number; size: number; created: string }
const LEVELS = { high: 3, medium: 2, low: 1 };
/** Queue order: priority level, then strength of the signals, then how many times it repeats, then newest. */
export function byRank(a: RankInput, b: RankInput): number {
  return LEVELS[b.level] - LEVELS[a.level] || b.score - a.score || b.size - a.size || b.created.localeCompare(a.created);
}

/** Tabs of the queue and the statuses each one shows. */
export const TAB_STATUSES: Record<string, string[] | null> = {
  new: ["new"], later: ["later"], confirmed: ["confirmed", "investigating"], closed: ["authorized", "dismissed"], all: null,
};
export const tabOf = (status: string): string => Object.keys(TAB_STATUSES).find((k) => TAB_STATUSES[k]?.includes(status)) ?? "all";

// ───────────── image similarity (percent) and the cut of the queue ─────────────
/** Similarity between a found image and the closest catalog image, from the PDQ fingerprint: share of the 256
 *  bits that are equal. Unrelated images sit near 50%; the same image is usually 88% or more. It measures how alike
 *  two images are; it is not a probability of infringement. */
export const similarityPct = (pdqDistance: number | null | undefined): number | null =>
  pdqDistance == null || !Number.isFinite(pdqDistance) ? null : Math.max(0, Math.min(100, Math.round(((256 - pdqDistance) / 256) * 100)));
export const SIM_MIN = 60, SIM_MAX = 100;
/** What a level usually is, for the label beside the slider. */
export const simBand = (pct: number): "same" | "edited" | "alike" => (pct >= 88 ? "same" : pct >= 75 ? "edited" : "alike");
/** Does a finding stay in the queue at this cut? Below the cut it is hidden (never deleted). Never hidden: one the
 *  search provider marked as the very same image, and one that is not an image hit at all (a listing or a page
 *  found by text). "Partial" and "visually similar" hits follow the measure: the provider's partial matches turned
 *  out to include unrelated pages, so they get no free pass; without a measure they only show at the lowest level. */
export function passesCut(f: { sim: number | null; match_type: string | null }, min: number): boolean {
  if (f.match_type === "full") return true;
  if (f.sim == null) return (f.match_type !== "similar" && f.match_type !== "partial") || min <= SIM_MIN;
  return f.sim >= min;
}

/** Why a site gave no products, from the reader's notes. Only what the reader actually observed. */
export function emptyReason(notes: string[]): string {
  const st = notes.find((n) => n.startsWith("home_status:"))?.split(":")[1];
  if (st === "403" || st === "401" || st === "429" || st === "503") return "blocked";
  if (notes.includes("home_unreachable")) return "unreachable";
  if (notes.some((n) => n.startsWith("robots_blocked"))) return "robots";
  if (notes.includes("sitemap_not_found")) return "no_sitemap";
  return "unknown";
}
