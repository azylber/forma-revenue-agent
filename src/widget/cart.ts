// Order builder for the site assistant. Pure functions; the widget only renders them.
// The order is NOT placed here: it is sent to the business's WhatsApp, where the team confirms
// delivery time, fee (by CEP) and payment, exactly as they do today.
import { BUSINESS, PRODUCTS, type Product } from "./kb-leveamesa";
import { norm } from "./engine";

export interface CartLine { product: Product; qty: number }
export type Cart = CartLine[];

export const FREE_SHIPPING_FROM = 150;
export const MAX_QTY = 30;

export function setQty(cart: Cart, product: Product, qty: number): Cart {
  const q = Math.max(0, Math.min(MAX_QTY, Math.floor(qty)));
  const rest = cart.filter((l) => l.product.name !== product.name);
  if (!q) return rest;
  const idx = cart.findIndex((l) => l.product.name === product.name);
  const line = { product, qty: q };
  if (idx === -1) return [...cart, line];
  const copy = cart.slice();
  copy[idx] = line;
  return copy;
}

export const addItem = (cart: Cart, product: Product, qty = 1): Cart =>
  setQty(cart, product, (cart.find((l) => l.product.name === product.name)?.qty ?? 0) + qty);

export const subtotal = (cart: Cart) => Math.round(cart.reduce((n, l) => n + l.product.price * l.qty, 0) * 100) / 100;
export const itemCount = (cart: Cart) => cart.reduce((n, l) => n + l.qty, 0);

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Short, factual nudges based on the store's published rules. */
export function hints(cart: Cart): string[] {
  const out: string[] = [];
  const total = subtotal(cart);
  if (!cart.length) return out;
  if (total >= FREE_SHIPPING_FROM) out.push("Frete grátis: seu pedido passa de R$ 150.");
  else out.push(`Faltam ${brl(FREE_SHIPPING_FROM - total)} para o frete grátis (pedidos acima de R$ 150). Abaixo disso, a taxa depende do CEP.`);
  const singles = cart.filter((l) => l.product.category !== "pacotes").reduce((n, l) => n + l.qty, 0);
  if (singles >= 8) out.push("Com 10 pratos, os pacotes saem 10% mais baratos — a equipe pode montar um pacote com os pratos que você escolheu.");
  return out;
}

const NUMBERS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };

/** Finds the product a fragment refers to (needs at least two meaningful words, or one distinctive word). */
export function findProduct(fragment: string): Product | undefined {
  const words = norm(fragment).split(" ").filter((w) => w.length > 3 && !["quero", "adicionar", "adiciona", "coloca", "colocar", "pedido", "pedir", "mais", "tambem", "favor"].includes(w));
  let best: { p: Product; score: number } | undefined;
  for (const p of PRODUCTS) {
    const pn = norm(p.name);
    const score = words.filter((w) => pn.includes(w)).length;
    const unique = words.some((w) => pn.includes(w) && PRODUCTS.filter((o) => norm(o.name).includes(w)).length === 1);
    if ((score >= 2 || (score === 1 && unique)) && (!best || score > best.score)) best = { p, score };
  }
  return best?.p;
}

/** "quero 2 strogonoff de cogumelos e 3 sopas detox" -> lines. Returns [] when it isn't an order. */
export function parseOrder(text: string): CartLine[] {
  const q = norm(text);
  if (!/\b(quero|adiciona|adicionar|coloca|colocar|pedir|pedido de|me ve|manda)\b/.test(q)) return [];
  const parts = q.replace(/^.*?\b(quero|adiciona|adicionar|coloca|colocar|pedir|pedido de|me ve|manda)\b/, "").split(/\s(?:e|mais)\s|,|\+/);
  const lines: CartLine[] = [];
  for (const part of parts) {
    const m = part.trim().match(/^(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)?\s*(.*)$/);
    if (!m) continue;
    const qty = m[1] ? Number(m[1]) || NUMBERS[m[1]] : 1;
    const product = findProduct(m[2]);
    if (product) lines.push({ product, qty: Math.min(qty, MAX_QTY) });
  }
  return lines;
}

/** Text that opens in the business's WhatsApp. Plain, easy for the team to read and confirm. */
export function orderMessage(cart: Cart, cep?: string): string {
  const lines = cart.map((l) => `• ${l.qty}x ${l.product.name}${l.product.weight ? ` (${l.product.weight})` : ""} — ${brl(l.product.price * l.qty)}`);
  const cleanCep = cep?.replace(/\D/g, "");
  return [
    "Olá! Quero fazer um pedido pelo site:",
    "",
    ...lines,
    "",
    `Subtotal: ${brl(subtotal(cart))}${subtotal(cart) >= FREE_SHIPPING_FROM ? " (frete grátis)" : ""}`,
    cleanCep && cleanCep.length === 8 ? `CEP: ${cleanCep.slice(0, 5)}-${cleanCep.slice(5)}` : "CEP: (vou informar)",
    "",
    "Podem confirmar o horário de entrega e a forma de pagamento?",
  ].join("\n");
}

export const orderLink = (cart: Cart, cep?: string) => `https://wa.me/${BUSINESS.whatsapp}?text=${encodeURIComponent(orderMessage(cart, cep))}`;
