// Pedido montado no WhatsApp: o modelo só escolhe produtos (por código) e quantidades; preço, subtotal e
// regra de frete são calculados aqui, a partir do catálogo publicado pela empresa. Nada de conta feita por IA.

export interface MenuItem { name: string; price: number; was?: number; weight?: string; category: string; tags: string[]; url?: string; image?: string }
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
}

export const FREE_DELIVERY_FROM = 150;
export const MAX_QTY = 50;

/** Código estável para o modelo citar: P1, P2… na ordem do catálogo. */
export const menuId = (i: number) => `P${i + 1}`;

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Precifica o carrinho. Códigos desconhecidos e quantidades inválidas são descartados (e informados). */
export function priceOrder(menu: MenuItem[], picked: Picked[], freeFrom: number | null = FREE_DELIVERY_FROM): { lines: OrderLine[]; subtotal: number; freeDelivery: boolean; dropped: string[] } {
  const byId = new Map(menu.map((m, i) => [menuId(i), m]));
  const merged = new Map<string, number>();
  const dropped: string[] = [];
  for (const p of picked ?? []) {
    const id = String(p?.id ?? "").trim().toUpperCase();
    const qty = Math.floor(Number(p?.qty));
    if (!byId.has(id) || !(qty >= 1)) { dropped.push(id || "?"); continue; }
    merged.set(id, Math.min(MAX_QTY, (merged.get(id) ?? 0) + qty));
  }
  const lines = [...merged].map(([id, qty]) => { const m = byId.get(id)!; return { id, name: m.name, qty, unit: m.price, total: round2(m.price * qty) }; });
  const subtotal = round2(lines.reduce((n, l) => n + l.total, 0));
  return { lines, subtotal, freeDelivery: freeFrom != null && subtotal >= freeFrom, dropped };
}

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
  return ["*Resumo do pedido*", ...rows, `Subtotal: *${brl(o.subtotal)}*`, delivery, ...extra].join("\n");
}

/** Texto para a equipe (painel e aviso ao dono). */
export function teamSummary(o: OrderData, contact: string): string {
  return [`Pedido de ${o.name || contact} pelo WhatsApp`, ...o.lines.map((l) => `• ${l.qty}x ${l.name} (${brl(l.total)})`), `Subtotal: ${brl(o.subtotal)}${o.freeDelivery ? " · entrega grátis" : " · taxa de entrega a confirmar"}`,
    o.address ? `Endereço: ${o.address}` : "", o.payment ? `Pagamento: ${PAYMENT_LABEL[o.payment]}` : "", o.notes ? `Obs.: ${o.notes}` : ""].filter(Boolean).join("\n");
}

/** Mensagem que o cliente envia para o WhatsApp principal da empresa ao fechar o pedido. */
export function orderHandoffText(o: OrderData, ref: string): string {
  return [`Olá! Quero confirmar meu pedido (${ref}):`, ...o.lines.map((l) => `${l.qty}x ${l.name} — ${brl(l.total)}`),
    `Subtotal: ${brl(o.subtotal)}${o.freeDelivery ? " · Entrega grátis" : " · Taxa de entrega a confirmar"}`,
    o.name ? `Nome: ${o.name}` : "", o.address ? `Endereço: ${o.address}` : "", o.payment ? `Pagamento: ${PAYMENT_LABEL[o.payment]}` : "", o.notes ? `Obs.: ${o.notes}` : ""].filter(Boolean).join("\n");
}

export const sameCart = (a: OrderLine[] | undefined, b: OrderLine[]) =>
  JSON.stringify((a ?? []).map((l) => [l.id, l.qty])) === JSON.stringify(b.map((l) => [l.id, l.qty]));

/** Pedido pronto para a equipe: itens, nome, endereço e forma de pagamento. */
export const orderComplete = (o: OrderData) => o.lines.length > 0 && !!o.name?.trim() && !!o.address?.trim() && !!o.payment;
