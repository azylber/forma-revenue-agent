// Customer analytics derived deterministically from orders (or imported aggregates).
// Product preferences come only from what customers bought — never from sensitive or health data.
import { daysBetween } from "./dates";
import type { Customer, CustomerStats, Lifecycle, Order, Product, ProductCategory } from "./types";

export function lifecycleFor(totalPurchases: number, daysSince: number | undefined): Lifecycle {
  if (!totalPurchases || daysSince === undefined) return "sem_compra";
  if (totalPurchases === 1 && daysSince <= 30) return "novo";
  if (daysSince <= 30) return "ativo";
  if (daysSince <= 60) return "em_risco";
  if (daysSince <= 120) return "inativo";
  return "perdido";
}

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = {
  sem_compra: "Sem compras",
  novo: "Novo",
  ativo: "Ativo",
  em_risco: "Em risco",
  inativo: "Inativo",
  perdido: "Perdido",
};

function quintile(sortedAsc: number[], v: number): number {
  if (!sortedAsc.length) return 1;
  // position of v among values (ties -> highest position), mapped to 1..5
  let lo = 0;
  let hi = sortedAsc.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sortedAsc[mid] <= v) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(5, Math.max(1, Math.ceil((lo / sortedAsc.length) * 5)));
}

export function computeStats(customers: Customer[], orders: Order[], products: Product[], now: Date): Map<string, CustomerStats> {
  const productById = new Map(products.map((p) => [p.id, p]));
  const byCustomer = new Map<string, Order[]>();
  for (const o of orders) {
    const list = byCustomer.get(o.customerId);
    if (list) list.push(o);
    else byCustomer.set(o.customerId, [o]);
  }

  const raw = customers.map((c) => {
    const os = (byCustomer.get(c.id) ?? []).slice().sort((a, b) => a.date.localeCompare(b.date));
    let total = os.length;
    let spend = os.reduce((s, o) => s + o.total, 0);
    let last: string | undefined = os.at(-1)?.date;
    let first: string | undefined = os[0]?.date;
    if (!os.length && c.importedStats) {
      total = c.importedStats.totalPurchases;
      spend = c.importedStats.lifetimeSpend;
      last = c.importedStats.lastPurchase;
      first = undefined;
    }
    const catQty = new Map<ProductCategory, number>();
    for (const o of os)
      for (const it of o.items) {
        const p = productById.get(it.productId);
        if (p) catQty.set(p.category, (catQty.get(p.category) ?? 0) + it.qty);
      }
    const totalQty = [...catQty.values()].reduce((a, b) => a + b, 0);
    const preferred = [...catQty.entries()]
      .sort((a, b) => b[1] - a[1])
      .filter(([, q], i) => i === 0 || q / totalQty >= 0.25)
      .slice(0, 2)
      .map(([cat]) => cat);
    const daysSince = last ? daysBetween(last, now) : undefined;
    return { c, total, spend, last, first, preferred, daysSince };
  });

  const buyers = raw.filter((r) => r.total > 0);
  const recency = buyers.map((r) => -(r.daysSince ?? 9999)).sort((a, b) => a - b);
  const freq = buyers.map((r) => r.total).sort((a, b) => a - b);
  const money = buyers.map((r) => r.spend).sort((a, b) => a - b);

  const out = new Map<string, CustomerStats>();
  for (const r of raw) {
    out.set(r.c.id, {
      customerId: r.c.id,
      lastPurchase: r.last,
      firstPurchase: r.first,
      totalPurchases: r.total,
      lifetimeSpend: Math.round(r.spend * 100) / 100,
      avgOrderValue: r.total ? Math.round((r.spend / r.total) * 100) / 100 : 0,
      daysSinceLastPurchase: r.daysSince,
      preferredCategories: r.preferred,
      lifecycle: lifecycleFor(r.total, r.daysSince),
      rfm:
        r.total > 0
          ? { r: quintile(recency, -(r.daysSince ?? 9999)), f: quintile(freq, r.total), m: quintile(money, r.spend) }
          : { r: 0, f: 0, m: 0 },
    });
  }
  return out;
}
