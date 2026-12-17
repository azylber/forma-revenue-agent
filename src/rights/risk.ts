// Risk score (0–100) of one finding. Three things are kept apart on purpose: the VISUAL MATCH (what the image
// comparison says), the RISK SCORE (a priority heuristic from weighted signals) and the CONFIRMATION (a person's
// decision). The score orders work; it is not a probability and never confirms an infringement.
// Weights are starting heuristics, adjustable per workspace without changing code (rights_settings.risk_weights).
import type { CloneSignals } from "./clone";

export type Category = "image_theft" | "website_cloning";
export type RiskLevel = "critical" | "high" | "medium" | "low";
export interface Weights {
  image: { exact: number; perceptual: number; commercial: number; multiple: number; official: number };
  clone: { identity: number; images: number; texts: number; domain: number; official: number };
}
export const DEFAULT_WEIGHTS: Weights = {
  image: { exact: 50, perceptual: 35, commercial: 20, multiple: 20, official: 10 },
  clone: { identity: 25, images: 25, texts: 20, domain: 15, official: 15 },
};
/** Stored weights merged over the defaults; anything that is not a number between 0 and 100 is ignored. */
export function weightsFrom(raw: unknown): Weights {
  const out: Weights = { image: { ...DEFAULT_WEIGHTS.image }, clone: { ...DEFAULT_WEIGHTS.clone } };
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown>>;
  for (const g of ["image", "clone"] as const) for (const k of Object.keys(out[g]) as (keyof Weights[typeof g])[]) {
    const v = Number(r[g]?.[k as string]);
    if (r[g]?.[k as string] !== undefined && r[g]?.[k as string] !== null && Number.isFinite(v) && v >= 0 && v <= 100) (out[g] as Record<string, number>)[k as string] = v;
  }
  return out;
}
export const levelOf = (score: number): RiskLevel => (score >= 80 ? "critical" : score >= 50 ? "high" : score >= 30 ? "medium" : "low");

export interface RiskInput {
  exact: boolean;            // identical image (same file or same image by fingerprint / provider "full match")
  perceptual: boolean;       // strong perceptual match that is not exact (resized, recompressed, cropped, edited)
  commercial: boolean;       // used to sell: a listing with a price, or a marketplace
  originalsOnDomain: number; // distinct original images of the catalog found on the same domain
  officialClaim: boolean;    // the page claims to be the official store / an official representative
  clone?: CloneSignals | null;
}
export interface RiskPart { code: string; points: number }
export interface Risk { category: Category; score: number; level: RiskLevel; parts: RiskPart[]; visual: "exact" | "perceptual" | "none"; imageScore: number; cloneScore: number }

export function riskScore(i: RiskInput, w: Weights = DEFAULT_WEIGHTS): Risk {
  const img: RiskPart[] = [];
  // Exact and perceptual are mutually exclusive: exact wins.
  if (i.exact) img.push({ code: "image_exact", points: w.image.exact }); else if (i.perceptual) img.push({ code: "image_perceptual", points: w.image.perceptual });
  const visual = i.exact ? "exact" : i.perceptual ? "perceptual" : "none";
  // Context only adds to a visual match: with no image match there is no image-theft score.
  if (visual !== "none") {
    if (i.commercial) img.push({ code: "commercial", points: w.image.commercial });
    if (i.originalsOnDomain >= 2) img.push({ code: "multiple_images", points: w.image.multiple });
    if (i.officialClaim) img.push({ code: "official_claim", points: w.image.official });
  }
  const c = i.clone;
  const cl: RiskPart[] = [];
  if (c?.isClone) {
    if (c.identity) cl.push({ code: "clone_identity", points: w.clone.identity });
    if (c.images) cl.push({ code: "clone_images", points: w.clone.images });
    if (c.texts) cl.push({ code: "clone_texts", points: w.clone.texts });
    if (c.domain) cl.push({ code: "clone_domain", points: w.clone.domain });
    if (c.official) cl.push({ code: "clone_official", points: w.clone.official });
  }
  const sum = (p: RiskPart[]) => Math.min(100, Math.round(p.reduce((n, x) => n + x.points, 0)));
  const imageScore = sum(img), cloneScore = sum(cl);
  const clone = cl.length > 0 && cloneScore >= imageScore;
  const score = clone ? cloneScore : imageScore;
  return { category: clone ? "website_cloning" : "image_theft", score, level: levelOf(score), parts: clone ? cl : img, visual, imageScore, cloneScore };
}
