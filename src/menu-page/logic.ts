// Regras puras da página de cardápio (testadas sem navegador).

export interface PageProduct {
  key: string; name: string; price: number; was?: number; weight?: string; category: string; tags: string[]; image?: string; code?: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function matches(p: PageProduct, f: { cat: string; tags: Set<string>; q: string }): boolean {
  if (f.cat !== "todos" && p.category !== f.cat) return false;
  for (const t of f.tags) if (!p.tags.includes(t)) return false;
  const q = plain(f.q.trim());
  if (!q) return true;
  return plain(p.name).includes(q) || (!!p.code && plain(p.code) === q.replace(/\s+/g, ""));
}

/** Agrupa por categoria, na ordem dada; categorias desconhecidas vão para o fim. */
export function menuGroups(list: PageProduct[], order: string[]): [string, PageProduct[]][] {
  const groups = new Map<string, PageProduct[]>();
  for (const p of list) { const g = groups.get(p.category) ?? []; g.push(p); groups.set(p.category, g); }
  const rank = (c: string) => { const i = order.indexOf(c); return i < 0 ? order.length : i; };
  return [...groups].sort((a, b) => rank(a[0]) - rank(b[0]));
}

/** Mensagem que o cliente envia ao atendente: código (quando há) + nome + quantidade. Sem preços: quem calcula é o servidor. */
export function buildOrderText(lines: { p: PageProduct; qty: number }[]): string {
  const rows = lines.map(({ p, qty }) => `${qty}x ${p.code ? `${p.code} ` : ""}${p.name}`);
  return ["Olá! Quero fazer este pedido pelo cardápio:", ...rows].join("\n");
}

/** Filtro inicial vindo do link (?tag=low_carb ou ?cat=frango), só com valores que existem no cardápio. */
export function initialFilter(search: string, cats: string[], tags: string[]): { cat?: string; tag?: string } {
  const q = new URLSearchParams(search);
  const cat = q.get("cat") ?? "", tag = q.get("tag") ?? "";
  return { ...(cats.includes(cat) ? { cat } : {}), ...(tags.includes(tag) ? { tag } : {}) };
}

export const freeDeliveryLeft = (total: number, freeFrom: number) => Math.max(0, Math.round((freeFrom - total) * 100) / 100);
