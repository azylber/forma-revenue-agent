// Daily refresh of the Leve à Mesa menu from the business's own public category pages (Loja Integrada).
// Fixed allowlist of URLs (no user input reaches fetch). Dietary tags come ONLY from what the business writes in
// the product name, e.g. "(low carb/ glúten free/ lac free/ vegano)", plus the "Vegetarianos e veganos" category.
// A new menu is published only when it passes sanity checks; otherwise the last good menu stays live.

export type Tag = "vegano" | "vegetariano" | "sem_gluten" | "sem_lactose" | "low_carb";
export type Category = "carnes" | "frango" | "cremes_sopas" | "vegetarianos" | "pacotes";
export interface CatalogProduct { id: string; name: string; price: number; was?: number; weight?: string; category: Category; tags: Tag[]; url: string; image?: string; code?: string }
export interface Catalog { products: CatalogProduct[]; fetchedAt: string; source: string }

export const SITE = "https://www.leveamesa.com.br";
export const PAGES: [string, Category][] = [
  ["/carnes-e-frutos-do-mar", "carnes"], ["/frango", "frango"], ["/vegetarianos-e-veganos", "vegetarianos"], ["/cremes-e-sopas", "cremes_sopas"], ["/pacotes", "pacotes"],
];

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ordm: "º", ordf: "ª" };
export const decode = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
const text = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
const brl = (s?: string) => { if (!s) return undefined; const m = /R\$\s*([\d.]+,\d{2})/.exec(s); return m ? Number(m[1].replace(/\./g, "").replace(",", ".")) : undefined; };
const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function tagsFrom(label: string, category: Category): Tag[] {
  const t = new Set<Tag>();
  const paren = [...label.matchAll(/\(([^)]*)\)/g)].map((m) => plain(m[1])).join(" / ");
  if (/\blow ?carb\b/.test(paren)) t.add("low_carb");
  if (/gluten free|sem gluten/.test(paren)) t.add("sem_gluten");
  if (/lac free|sem lactose|zero lactose/.test(paren)) t.add("sem_lactose");
  if (/\bvegan[oa]?\b/.test(paren)) { t.add("vegano"); t.add("vegetariano"); }
  if (/\bvegetarian[oa]\b/.test(paren) || category === "vegetarianos") t.add("vegetariano");
  if (category === "pacotes" && /vegetarian/.test(plain(label))) t.add("vegetariano");
  return [...t];
}

/** "Sopa Detox de legumes (low carb/ glúten free) - 400g" → name "Sopa Detox de legumes", weight "400g". */
export function cleanName(label: string): { name: string; weight?: string } {
  let s = label.replace(/\s+/g, " ").trim();
  const w = /\s+-\s+(\d+\s?(?:g|kg|ml))\s*$/i.exec(s);
  if (w) s = s.slice(0, w.index);
  s = s.replace(/\s+-\s+10% de desconto\s*$/i, "");
  // Drop only the trailing tag list in parentheses; keep descriptive parentheses like "(10 pratos)".
  s = s.replace(/\s*\(([^)]*)\)\s*$/, (m, inner) => (/free|low carb|vegan|vegetarian|sem gluten|sem glúten|sem lactose/i.test(inner) ? "" : m));
  return { name: s.trim(), weight: w?.[1].replace(/\s/g, "") };
}

/** Foto do produto na CDN da Loja Integrada (src ou data-src, para páginas com carregamento preguiçoso). */
export function productImage(block: string): string | undefined {
  for (const tag of block.match(/<img\b[^>]*>/g) ?? []) {
    for (const attr of ["data-src", "data-original", "src"]) {
      const v = new RegExp(`\\s${attr}="(https://cdn\\.awsli\\.com\\.br/[^"\\s]+)"`).exec(tag)?.[1];
      if (v && !/sem-imagem|placeholder|\.gif(\?|$)/i.test(v)) return decode(v);
    }
  }
  return undefined;
}

/** Código do prato que a loja mostra na listagem (ex.: F88, f300, PC2) — os clientes usam para pedir. */
export function productCode(block: string): string | undefined {
  const v = /class="produto-sku[^"]*"[^>]*>\s*([^<\s]+)\s*</.exec(block)?.[1];
  return v && /^[A-Za-z]{1,3}\d{1,4}$/.test(v) ? v : undefined;
}

export function parseCategoryPage(html: string, category: Category): CatalogProduct[] {
  const blocks = html.split(/<div[^>]+class="listagem-item\b/).slice(1);
  const out: CatalogProduct[] = [];
  for (const raw of blocks) {
    // Each block must stop at its own item; the last one would otherwise run into the page footer and scripts.
    const end = raw.search(/<\/li>|<div[^>]+class="listagem-linha\b/);
    const b = (end > 0 ? raw.slice(0, end) : raw).slice(0, 12000);
    const id = /prod-id-(\d+)/.exec(b.slice(0, 200))?.[1];
    const a = /<a[^>]*class="nome-produto[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(b);
    if (!id || !a) continue;
    const href = /href="(https:\/\/www\.leveamesa\.com\.br\/[^"?#]+)/.exec(a[0])?.[1];
    const label = text(a[1]);
    const promo = brl(/class="preco-promocional[^"]*"[^>]*>([\s\S]*?)<\//.exec(b)?.[1]);
    const was = brl(/class="preco-venda[^"]*"[^>]*>([\s\S]*?)<\//.exec(b)?.[1]);
    const price = promo ?? was;
    // Available items carry their own add-to-cart link; unavailable ones don't.
    if (!price || !label || !b.includes(`/carrinho/produto/${id}/adicionar`)) continue;
    const { name, weight } = cleanName(label);
    out.push({ id, name, price, ...(promo && was && was > promo ? { was } : {}), ...(weight ? { weight } : {}), category, tags: tagsFrom(label, category), url: href ?? SITE + PAGES.find(([, c]) => c === category)![0], ...(productImage(b) ? { image: productImage(b) } : {}), ...(productCode(b) ? { code: productCode(b) } : {}) });
  }
  return out;
}

export interface Check { ok: boolean; problems: string[]; changes: string[] }
/** Refuse a menu that looks broken (site layout change, partial page, absurd prices). */
export function checkCatalog(next: CatalogProduct[], prev: CatalogProduct[] | null): Check {
  const problems: string[] = [], changes: string[] = [];
  for (const [, c] of PAGES) if (!next.some((p) => p.category === c)) problems.push(`no products found in ${c}`);
  if (next.some((p) => !(p.price >= 5 && p.price <= 2000))) problems.push("price outside R$ 5–2.000");
  if (new Set(next.map((p) => p.id)).size !== next.length) {
    // The same product can sit in two categories; keep the first, that's fine.
  }
  if (prev?.length) {
    if (next.length < prev.length * 0.6) problems.push(`menu shrank from ${prev.length} to ${next.length} products`);
    const old = new Map(prev.map((p) => [p.id, p]));
    for (const p of next) {
      const o = old.get(p.id);
      if (!o) { changes.push(`new: ${p.name} (R$ ${p.price.toFixed(2)})`); continue; }
      if (o.price !== p.price) {
        changes.push(`price: ${p.name} R$ ${o.price.toFixed(2)} → R$ ${p.price.toFixed(2)}`);
        if (Math.abs(p.price - o.price) / o.price > 0.5) problems.push(`price of ${p.name} changed more than 50%`);
      }
      if (o.tags.slice().sort().join() !== p.tags.slice().sort().join()) changes.push(`tags: ${p.name} [${o.tags.join(", ")}] → [${p.tags.join(", ")}]`);
    }
    const ids = new Set(next.map((p) => p.id));
    for (const o of prev) if (!ids.has(o.id)) changes.push(`removed: ${o.name}`);
  }
  return { ok: problems.length === 0, problems, changes };
}

export async function fetchCatalog(f: typeof fetch = fetch): Promise<CatalogProduct[]> {
  const all: CatalogProduct[] = [];
  const seen = new Set<string>();
  for (const [path, category] of PAGES) {
    const r = await f(SITE + path, { headers: { "user-agent": "FormaSiteAssistant/1.0 (+https://agentsbyforma.com; menu refresh for Leve a Mesa)", accept: "text/html" }, redirect: "follow" });
    if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
    const html = await r.text();
    if (html.length > 3_000_000) throw new Error(`${path}: page too large`);
    for (const p of parseCategoryPage(html, category)) if (!seen.has(p.id)) { seen.add(p.id); all.push(p); }
  }
  return all;
}
