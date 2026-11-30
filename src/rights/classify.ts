// Violation-type SUGGESTION for a finding, from observable signals only. Shared by the server (at detection)
// and the browser (which adds PDQ and CLIP). It never decides: a person confirms the type before any action.
//
// Visual similarity is not infringement. The rules below only say which kind of problem the signals point to,
// and how strong the signals are (a score for ordering the queue, not a probability).

export type ViolationType = "copyright" | "counterfeit" | "copycat" | "impersonation" | "unauthorized_seller";
export type Suggested = ViolationType | "unclear";

export interface Signals {
  source: string;                       // google_vision | mercadolivre | apify | manual_*
  match?: string | null;                // full | partial | similar | page | listing | manual
  pdq?: "exact_copy" | "same_image" | "possible" | "different" | null; // database PDQ verdict vs the best asset image
  clip?: number | null;                 // cosine similarity (open-source CLIP), -1..1
  domain?: string | null;
  title?: string | null;
  seller?: string | null;
  price?: number | null;                // listing price
  officialPrice?: number | null;        // the brand's own price for the matched product
  brand?: string | null;                // brand / workspace name used to look for impersonation
  officialDomains?: string[];           // the brand's own domains (never flagged)
  logoMatch?: boolean;                  // logo detection on the FOUND image reported the brand
  seenAgain?: boolean;
  repeatDomain?: boolean;               // this domain/seller already has confirmed violations
}

const MARKETPLACES = /(^|\.)(mercadolivre|mercadolibre|shopee|amazon|magazineluiza|magalu|americanas|aliexpress|shein|temu|olx|enjoei|casasbahia|submarino|carrefour|ebay|etsy|walmart)\./i;
export const isMarketplace = (s: Signals) => s.source === "mercadolivre" || s.source === "apify" || (!!s.domain && MARKETPLACES.test(s.domain + "."));
export const CLIP_SIMILAR = 0.86;   // CLIP cosine above which two product photos usually show the same/similar object
export const CLIP_STRONG = 0.93;

const norm = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "");

export function classify(s: Signals): { type: Suggested; score: number; reasons: string[]; level: "high" | "medium" | "low" } {
  const reasons: string[] = [];
  const own = !!s.domain && (s.officialDomains ?? []).some((d) => s.domain === d || s.domain!.endsWith("." + d));
  if (own) return { type: "unclear", score: 0, reasons: ["official_domain"], level: "low" };

  const exact = s.match === "full" || s.pdq === "exact_copy" || s.pdq === "same_image" || (s.clip ?? 0) >= 0.97;
  const partial = !exact && (s.match === "partial" || s.pdq === "possible");
  const similar = !exact && !partial && (s.match === "similar" || (s.clip ?? 0) >= CLIP_SIMILAR);
  const b = s.brand ? norm(s.brand) : "";
  const brandIn = (x?: string | null) => !!b && b.length >= 3 && !!x && norm(x).includes(b);
  const brandInDomain = brandIn(s.domain);
  const brandInText = brandInDomain || brandIn(s.title) || brandIn(s.seller);
  const market = isMarketplace(s);
  const ratio = s.price != null && s.officialPrice ? s.price / s.officialPrice : null;
  const cheap = ratio != null && ratio < 0.6;

  if (exact) reasons.push("same_image"); else if (partial) reasons.push("partial_image"); else if (similar) reasons.push("similar_image");
  if ((s.clip ?? null) != null && (s.clip as number) >= CLIP_SIMILAR) reasons.push("clip_similar");
  if (s.logoMatch) reasons.push("logo_on_found_image");
  if (brandInDomain) reasons.push("brand_in_domain"); else if (brandInText) reasons.push("brand_in_text");
  if (cheap) reasons.push("price_far_below_official");
  if (market) reasons.push("marketplace");
  if (s.repeatDomain) reasons.push("repeat_offender");
  if (s.seenAgain) reasons.push("seen_again");

  let type: Suggested = "unclear";
  if (market && (exact || partial) && cheap) type = "counterfeit";
  else if (market && cheap && (brandInText || s.logoMatch)) type = "counterfeit";
  else if (!market && brandInDomain && (exact || partial || s.logoMatch)) type = "impersonation";
  else if (market && (exact || partial || brandInText)) type = "unauthorized_seller";
  else if (exact || partial) type = "copyright";
  else if (similar) type = "copycat";
  else if (s.logoMatch || brandInDomain) type = "impersonation";

  let score = exact ? 50 : partial ? 35 : similar ? 18 : 0;
  if ((s.clip ?? 0) >= CLIP_STRONG) score += 10;
  if (s.logoMatch) score += 15;
  if (brandInDomain) score += 15; else if (brandInText) score += 8;
  if (cheap) score += 15;
  if (s.repeatDomain) score += 10;
  if (s.seenAgain) score += 5;
  score = Math.min(100, score);
  return { type, score, reasons, level: score >= 60 ? "high" : score >= 35 ? "medium" : "low" };
}
