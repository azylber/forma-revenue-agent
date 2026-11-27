// Aggregates for the overview charts. Pure and deterministic: derived only from orders and customer stats.
import { localParts } from "./dates";
import type { CustomerStats, Lifecycle, Order } from "./types";

export const HEALTH_ORDER: Exclude<Lifecycle, "sem_compra">[] = ["novo", "ativo", "em_risco", "inativo", "perdido"];

export const HEALTH_LABEL: Record<Exclude<Lifecycle, "sem_compra">, { label: string; hint: string }> = {
  novo: { label: "Novos", hint: "1ª compra nos últimos 30 dias" },
  ativo: { label: "Ativos", hint: "compraram nos últimos 30 dias" },
  em_risco: { label: "Esfriando", hint: "31 a 60 dias sem comprar" },
  inativo: { label: "Inativos", hint: "61 a 120 dias sem comprar" },
  perdido: { label: "Perdidos", hint: "mais de 120 dias sem comprar" },
};

export interface HealthRow { key: Exclude<Lifecycle, "sem_compra">; count: number; share: number; spend: number }

/** Customers who bought at least once, grouped by how recently they bought. */
export function baseHealth(stats: Iterable<CustomerStats>): HealthRow[] {
  const acc = new Map(HEALTH_ORDER.map((k) => [k, { count: 0, spend: 0 }]));
  for (const s of stats) {
    if (s.lifecycle === "sem_compra") continue;
    const a = acc.get(s.lifecycle)!;
    a.count += 1;
    a.spend += s.lifetimeSpend;
  }
  const total = [...acc.values()].reduce((n, a) => n + a.count, 0) || 1;
  return HEALTH_ORDER.map((key) => ({ key, count: acc.get(key)!.count, share: acc.get(key)!.count / total, spend: acc.get(key)!.spend }));
}

export interface MonthSplit { key: string; label: string; returning: number; first: number; total: number; partial: boolean }

const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Revenue per calendar month (São Paulo time) for the last `months` months, split into
 * a customer's first order ("first") and every later order ("returning").
 * The current month is flagged as partial.
 */
export function monthlyRevenueSplit(orders: Order[], now: Date, months = 6): MonthSplit[] {
  const firstOrderId = new Map<string, { id: string; date: string }>();
  for (const o of orders) {
    const cur = firstOrderId.get(o.customerId);
    if (!cur || o.date < cur.date || (o.date === cur.date && o.id < cur.id)) firstOrderId.set(o.customerId, { id: o.id, date: o.date });
  }
  const p = localParts(now);
  const keys: { key: string; y: number; m: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const t = p.y * 12 + p.m - i;
    const y = Math.floor(t / 12);
    const m = t % 12;
    keys.push({ key: `${y}-${String(m + 1).padStart(2, "0")}`, y, m });
  }
  const rows = new Map(keys.map((k) => [k.key, { returning: 0, first: 0 }]));
  for (const o of orders) {
    const lp = localParts(new Date(o.date));
    const row = rows.get(`${lp.y}-${String(lp.m + 1).padStart(2, "0")}`);
    if (!row) continue;
    if (firstOrderId.get(o.customerId)?.id === o.id) row.first += o.total;
    else row.returning += o.total;
  }
  return keys.map((k, i) => {
    const r = rows.get(k.key)!;
    const round = (n: number) => Math.round(n * 100) / 100;
    return { key: k.key, label: `${MONTH_SHORT[k.m]}${k.m === 0 || i === 0 ? `/${String(k.y).slice(2)}` : ""}`, returning: round(r.returning), first: round(r.first), total: round(r.returning + r.first), partial: i === keys.length - 1 };
  });
}
