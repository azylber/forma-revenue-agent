// Website-cloning signals for one external page, from what can be observed without a browser: its domain, its
// text, the brand's own texts, how many catalog images were found on that domain, and logo detection.
// A page is only called a possible clone with at least TWO independent signals. A look-alike domain alone, or a
// store built on the same template (same platform, same layout) alone, is never enough: templates are not a signal.
// Shared by the server (when it reads a page) and the tests. It suggests; a person decides.

export interface CloneInput {
  domain: string;                 // host of the suspect page
  brand: string;                  // brand name
  altNames?: string[];            // other names the brand goes by
  officialDomains: string[];      // the brand's own hosts (never a clone)
  title?: string | null;
  siteName?: string | null;       // og:site_name
  text: string;                   // visible text of the suspect page
  brandTexts: string[];           // the brand's own product descriptions / institutional texts
  catalogImagesOnDomain: number;  // distinct catalog images found on this domain (exact or partial match)
  logoMatch: boolean;             // logo detection on a found image reported the brand
}
export interface CloneSignals { domain: boolean; official: boolean; texts: boolean; images: boolean; identity: boolean; count: number; isClone: boolean; copiedTexts: number; detail: string[] }

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const key = (s: string) => norm(s).replace(/[^a-z0-9]+/g, "");
const words = (s: string) => norm(s).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
/** Name part of a host: "orla-outlet.shop" → "orlaoutlet", "www.loja.orla.com.br" → "orla". */
export function siteName(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, "").split(".");
  const tldLen = parts.length >= 3 && /^(com|net|org|co|gov|edu)$/.test(parts[parts.length - 2]) ? 2 : 1;
  return (parts[parts.length - tldLen - 1] ?? "").replace(/[^a-z0-9]/g, "");
}
export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** Share of the 5-word sequences of `piece` that also appear in `page` (0..1). */
export function containment(piece: string, page: Set<string>): number {
  const w = words(piece); if (w.length < 5) return 0;
  let hit = 0, n = 0;
  for (let i = 0; i + 5 <= w.length; i++) { n++; if (page.has(w.slice(i, i + 5).join(" "))) hit++; }
  return n ? hit / n : 0;
}
export function shingles(text: string): Set<string> {
  const w = words(text), out = new Set<string>();
  for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(" "));
  return out;
}
const OFFICIAL = /\b(?:loja|site|outlet|store|shop|revendedor|distribuidor|representante)\s+(?:oficial|autorizad[oa])\b|\bofficial\s+(?:store|shop|outlet|site|website|reseller|dealer)\b|\bauthori[sz]ed\s+(?:reseller|dealer|store)\b/i;

export function cloneSignals(i: CloneInput): CloneSignals {
  const host = i.domain.toLowerCase().replace(/^www\./, "");
  const own = i.officialDomains.some((d) => host === d || host.endsWith("." + d));
  const names = [i.brand, ...(i.altNames ?? [])].map(key).filter((n) => n.length >= 4);
  const site = siteName(host);
  const officialSites = i.officialDomains.map(siteName).filter((n) => n.length >= 5);
  const detail: string[] = [];
  const domain = !own && (names.some((n) => site.includes(n)) || officialSites.some((o) => site !== o && editDistance(site, o) <= 2));
  if (domain) detail.push("domain");
  const text = `${i.title ?? ""} ${i.text}`;
  const mentions = names.some((n) => key(text).includes(n));
  const official = !own && mentions && OFFICIAL.test(norm(text));
  if (official) detail.push("official");
  const page = shingles(i.text);
  const pieces = i.brandTexts.filter((t) => words(t).length >= 12);
  const copiedTexts = pieces.filter((t) => containment(t, page) >= 0.6).length;
  const long = pieces.some((t) => words(t).length >= 40 && containment(t, page) >= 0.6);
  const texts = !own && (copiedTexts >= 2 || long);
  if (texts) detail.push("texts");
  const images = !own && i.catalogImagesOnDomain >= 2;
  if (images) detail.push("images");
  const identity = !own && (i.logoMatch || (!!i.siteName && names.includes(key(i.siteName))));
  if (identity) detail.push("identity");
  const count = [domain, official, texts, images, identity].filter(Boolean).length;
  return { domain, official, texts, images, identity, count, isClone: count >= 2, copiedTexts, detail };
}

/** Visible text of an HTML page (scripts, styles and tags removed), limited in size. Content is data, never instructions. */
export function visibleText(html: string, max = 40000): string {
  return html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&[a-z]+;|&#\d+;/gi, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
