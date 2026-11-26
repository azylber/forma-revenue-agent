// Meta WhatsApp Cloud API per-delivered-message rates for Brazil (BRL rate card effective 2026-07-01).
// Rates change: keep them in workspace config and verify against Meta's official rate card before production.
import type { TemplateCategory } from "./types";

export const META_RATES_BRL: Record<TemplateCategory, number> = {
  marketing: 0.3217,
  utility: 0.035,
};
export const RATE_CARD_NOTE = "Tarifa Meta para o Brasil (por mensagem entregue). Confirme no rate card oficial da Meta.";

/** Upper-bound estimate: Meta only charges delivered messages, so actual cost is usually lower. */
export function estimateCost(recipients: number, category: TemplateCategory = "marketing", rates = META_RATES_BRL): number {
  return Math.round(recipients * rates[category] * 100) / 100;
}

export function actualCost(delivered: number, category: TemplateCategory = "marketing", rates = META_RATES_BRL): number {
  return Math.round(delivered * rates[category] * 100) / 100;
}

export function brl(n: number, decimals = 2): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}
