// Regras comerciais da Leve à Mesa usadas em mais de um lugar (atendente do WhatsApp e página de cardápio).
// Ficam aqui para os dois fazerem a mesma conta.
import type { QtyDiscount } from "./wa-order";

/** Desconto por quantidade: 10 pratos ou mais, 10%; 15 ou mais, 15%. Um pacote pronto conta como 10 pratos. */
export const LEVE_DISCOUNT: QtyDiscount = { tiers: [{ min: 10, pct: 10 }, { min: 15, pct: 15 }], packCategory: "pacotes", packSize: 10 };
