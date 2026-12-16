// Pedido montado no WhatsApp: o modelo só escolhe produtos (por código) e quantidades; preço, subtotal e
// regra de frete são calculados aqui, a partir do catálogo publicado pela empresa. Nada de conta feita por IA.

export interface MenuItem { name: string; price: number; was?: number; weight?: string; category: string; tags: string[]; url?: string; image?: string; code?: string }
export interface Picked { id: string; qty: number }
export interface OrderLine { id: string; name: string; qty: number; unit: number; total: number }
export type Payment = "pix" | "cartao_entrega" | "outro";
export interface OrderData {
  lines: OrderLine[];
  subtotal: number;
  freeDelivery: boolean;
  name?: string;
  address?: string;
  payment?: Payment;
  notes?: string;
  /** Entrega grátis a partir deste valor (null: a empresa não tem essa regra). */
  freeFrom?: number | null;
  /** Desconto por quantidade já aplicado no subtotal (full: soma pelo preço cheio; dishes: pratos contados). */
  discount?: Discount | null;
}
export interface Discount { pct: number; amount: number; dishes: number; full: number }
/** Desconto por quantidade de pratos. Um pacote pronto conta como packSize pratos e, junto com avulsos, entra pelo preço cheio. */
export interface QtyDiscount { tiers: { min: number; pct: number }[]; packCategory: string; packSize: number }
/** Faixa de desconto para uma quantidade de pratos, e quantos faltam para a próxima faixa. */
export function discountTier(rule: QtyDiscount, dishes: number): { pct: number; next: { missing: number; pct: number } | null } {
  const tiers = [...rule.tiers].sort((a, b) => a.min - b.min);
  const cur = [...tiers].reverse().find((t) => dishes >= t.min);
  const nx = tiers.find((t) => dishes < t.min);
  return { pct: cur?.pct ?? 0, next: nx ? { missing: nx.min - dishes, pct: nx.pct } : null };
}

export const FREE_DELIVERY_FROM = 200;
export const MAX_QTY = 50;

/** Código interno de reserva (P1, P2…), usado quando o prato não tem código da loja. */
export const menuId = (i: number) => `P${i + 1}`;
const CODE_RE = /^[A-Za-z]{1,3}\d{1,4}$/;
/**
 * Código de cada prato: o que a loja mostra (F88, f300, PC2), que é como os clientes pedem; sem código da loja,
 * ou com código repetido, P1, P2… Comparação sempre sem diferenciar maiúsculas.
 */
export function menuCodes(menu: MenuItem[]): string[] {
  const seen = new Map<string, number>();
  for (const m of menu) if (m.code && CODE_RE.test(m.code)) seen.set(m.code.toUpperCase(), (seen.get(m.code.toUpperCase()) ?? 0) + 1);
  const used = new Set<string>();
  return menu.map((m, i) => {
    const own = m.code && CODE_RE.test(m.code) && seen.get(m.code.toUpperCase()) === 1 ? m.code : null;
    let c = own ?? menuId(i);
    if (!own) { let n = i + 1; while (used.has(c.toUpperCase()) || seen.has(c.toUpperCase())) c = `P${++n + menu.length}`; }
    used.add(c.toUpperCase());
    return c;
  });
}
/** Mapa código (maiúsculo) → prato, aceitando também o P1, P2… antigo da posição (carrinhos já salvos). */
export function menuIndex(menu: MenuItem[]): Map<string, { m: MenuItem; code: string }> {
  const codes = menuCodes(menu);
  const map = new Map<string, { m: MenuItem; code: string }>();
  menu.forEach((m, i) => map.set(codes[i].toUpperCase(), { m, code: codes[i] }));
  menu.forEach((m, i) => { if (!map.has(menuId(i))) map.set(menuId(i), { m, code: codes[i] }); });
  return map;
}

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Precifica o carrinho. Códigos desconhecidos e quantidades inválidas são descartados (e informados). */
export function priceOrder(menu: MenuItem[], picked: Picked[], freeFrom: number | null = FREE_DELIVERY_FROM, rule: QtyDiscount | null = null): { lines: OrderLine[]; subtotal: number; freeDelivery: boolean; dropped: string[]; discount: Discount | null } {
  const byId = menuIndex(menu);
  const merged = new Map<string, number>();
  const dropped: string[] = [];
  for (const p of picked ?? []) {
    const raw = String(p?.id ?? "").trim();
    const hit = byId.get(raw.toUpperCase());
    const qty = Math.floor(Number(p?.qty));
    if (!hit || !(qty >= 1)) { dropped.push(raw || "?"); continue; }
    merged.set(hit.code, Math.min(MAX_QTY, (merged.get(hit.code) ?? 0) + qty));
  }
  const byCode = new Map([...byId.values()].map((v) => [v.code, v.m]));
  let lines = [...merged].map(([id, qty]) => { const m = byCode.get(id)!; return { id, name: m.name, qty, unit: m.price, total: round2(m.price * qty) }; });
  let subtotal = round2(lines.reduce((n, l) => n + l.total, 0));
  let discount: Discount | null = null;
  if (rule) {
    const isPack = (id: string) => byCode.get(id)!.category === rule.packCategory;
    const loose = lines.filter((l) => !isPack(l.id)).reduce((n, l) => n + l.qty, 0);
    const dishes = loose + rule.packSize * lines.filter((l) => isPack(l.id)).reduce((n, l) => n + l.qty, 0);
    const pct = discountTier(rule, dishes).pct;
    // Tudo pelo preço cheio, e o desconto da faixa em cima (os descontos não somam; 15% é o máximo).
    // Um pacote pronto sozinho fica como está: o preço dele já é o cheio com 10%.
    if (pct > 0) {
      // Pacote sem preço cheio conhecido fica como está (o preço dele já tem desconto) e não entra na base.
      const hasFull = (id: string) => { const m = byCode.get(id)!; return !!m.was && m.was > m.price; };
      const fullLines = lines.map((l) => { const unit = isPack(l.id) && hasFull(l.id) ? byCode.get(l.id)!.was! : l.unit; return { ...l, unit, total: round2(unit * l.qty) }; });
      const full = round2(fullLines.reduce((n, l) => n + l.total, 0));
      const base = round2(fullLines.filter((l) => !isPack(l.id) || hasFull(l.id)).reduce((n, l) => n + l.total, 0));
      const amount = round2(base * pct / 100);
      if (loose > 0 ? round2(full - amount) <= subtotal : round2(full - amount) < subtotal - 0.01) { lines = fullLines; subtotal = round2(full - amount); discount = { pct, amount, dishes, full }; }
    }
  }
  return { lines, subtotal, freeDelivery: freeFrom != null && subtotal >= freeFrom, dropped, discount };
}

const discountRow = (o: OrderData) => (o.discount ? [`Desconto de ${o.discount.pct}% (${o.discount.dishes} pratos): −${brl(o.discount.amount)}`] : []);

export const PAYMENT_LABEL: Record<Payment, string> = { pix: "Pix", cartao_entrega: "Cartão na entrega (maquininha)", outro: "Outra forma (ver observações)" };

/** Resumo que vai para o cliente, sempre com os números calculados acima. */
export function orderSummary(o: OrderData): string {
  if (!o.lines.length) return "";
  const rows = o.lines.map((l) => `${l.qty}x ${l.name} — ${brl(l.total)}`);
  const free = o.freeFrom === undefined ? FREE_DELIVERY_FROM : o.freeFrom;
  const delivery = o.freeDelivery && free != null ? `Entrega: grátis (pedido a partir de ${brl(free)})`
    : free != null ? `Entrega: a taxa depende do endereço; a equipe confirma (grátis a partir de ${brl(free)})`
    : "Entrega: a equipe confirma a taxa";
  const extra = [o.name && `Nome: ${o.name}`, o.address && `Endereço: ${o.address}`, o.payment && `Pagamento: ${PAYMENT_LABEL[o.payment]}`, o.notes && `Obs.: ${o.notes}`].filter(Boolean);
  return ["*Resumo do pedido*", ...rows, ...discountRow(o), `Subtotal: *${brl(o.subtotal)}*`, delivery, ...extra].join("\n");
}

/** Texto para a equipe (painel e aviso ao dono). */
export function teamSummary(o: OrderData, contact: string): string {
  return [`Pedido de ${o.name || contact} pelo WhatsApp`, ...o.lines.map((l) => `• ${l.qty}x ${l.name} (${brl(l.total)})`), ...discountRow(o), `Subtotal: ${brl(o.subtotal)}${o.freeDelivery ? " · entrega grátis" : " · taxa de entrega a confirmar"}`,
    o.address ? `Endereço: ${o.address}` : "", o.payment ? `Pagamento: ${PAYMENT_LABEL[o.payment]}` : "", o.notes ? `Obs.: ${o.notes}` : ""].filter(Boolean).join("\n");
}

/** Mensagem que o cliente envia para o WhatsApp principal da empresa ao fechar o pedido. */
export function orderHandoffText(o: OrderData, ref: string): string {
  return [`Olá! Quero confirmar meu pedido (${ref}):`, ...o.lines.map((l) => `${l.qty}x ${l.name} — ${brl(l.total)}`), ...discountRow(o),
    `Subtotal: ${brl(o.subtotal)}${o.freeDelivery ? " · Entrega grátis" : " · Taxa de entrega a confirmar"}`,
    o.name ? `Nome: ${o.name}` : "", o.address ? `Endereço: ${o.address}` : "", o.payment ? `Pagamento: ${PAYMENT_LABEL[o.payment]}` : "", o.notes ? `Obs.: ${o.notes}` : ""].filter(Boolean).join("\n");
}

export const sameCart = (a: OrderLine[] | undefined, b: OrderLine[]) =>
  JSON.stringify((a ?? []).map((l) => [l.id, l.qty])) === JSON.stringify(b.map((l) => [l.id, l.qty]));

/** Pedido pronto para a equipe: itens, nome, endereço e forma de pagamento. */
export const orderComplete = (o: OrderData) => o.lines.length > 0 && !!o.name?.trim() && !!o.address?.trim() && !!o.payment;
