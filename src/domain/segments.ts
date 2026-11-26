// Deterministic segment evaluation over a closed rule language.
import { LIFECYCLE_LABEL } from "./stats";
import type { Customer, CustomerStats, ProductCategory, Segment, SegmentCondition, SegmentRule } from "./types";

export const CATEGORY_LABEL: Record<ProductCategory, string> = {
  frango: "Frango",
  carne: "Carne",
  peixe: "Peixe",
  vegetariano: "Vegetariano",
  massas: "Massas",
  sopas: "Sopas e caldos",
};

export function matchesCondition(c: Customer, s: CustomerStats, cond: SegmentCondition): boolean {
  switch (cond.field) {
    case "dias_sem_compra": {
      if (s.daysSinceLastPurchase === undefined) return false;
      return cond.op === "gte" ? s.daysSinceLastPurchase >= cond.value : s.daysSinceLastPurchase <= cond.value;
    }
    case "total_compras":
      return cond.op === "gte" ? s.totalPurchases >= cond.value : cond.op === "lte" ? s.totalPurchases <= cond.value : s.totalPurchases === cond.value;
    case "gasto_total":
      return cond.op === "gte" ? s.lifetimeSpend >= cond.value : s.lifetimeSpend <= cond.value;
    case "ticket_medio":
      return cond.op === "gte" ? s.avgOrderValue >= cond.value : s.avgOrderValue <= cond.value;
    case "categoria_preferida":
      return s.preferredCategories.some((p) => cond.value.includes(p));
    case "ciclo_de_vida":
      return cond.value.includes(s.lifecycle);
    case "tag":
      return cond.op === "has" ? c.tags.includes(cond.value) : !c.tags.includes(cond.value);
    case "rfm_valor":
      return s.rfm.m >= cond.value;
    case "todos":
      return true;
  }
}

export function evaluateSegment(rule: SegmentRule, customers: Customer[], stats: Map<string, CustomerStats>): Customer[] {
  if (!rule.conditions.length) return [];
  return customers.filter((c) => {
    const s = stats.get(c.id);
    if (!s) return false;
    const results = rule.conditions.map((cond) => matchesCondition(c, s, cond));
    return rule.match === "all" ? results.every(Boolean) : results.some(Boolean);
  });
}

export function describeCondition(cond: SegmentCondition): string {
  const money = (n: number) => `R$ ${n.toLocaleString("pt-BR")}`;
  switch (cond.field) {
    case "dias_sem_compra":
      return cond.op === "gte" ? `Sem comprar há ${cond.value}+ dias` : `Comprou nos últimos ${cond.value} dias`;
    case "total_compras":
      return cond.op === "eq" ? `Exatamente ${cond.value} compra${cond.value === 1 ? "" : "s"}` : cond.op === "gte" ? `${cond.value}+ compras` : `Até ${cond.value} compras`;
    case "gasto_total":
      return cond.op === "gte" ? `Gasto total ≥ ${money(cond.value)}` : `Gasto total ≤ ${money(cond.value)}`;
    case "ticket_medio":
      return cond.op === "gte" ? `Ticket médio ≥ ${money(cond.value)}` : `Ticket médio ≤ ${money(cond.value)}`;
    case "categoria_preferida":
      return `Prefere ${cond.value.map((v) => CATEGORY_LABEL[v].toLowerCase()).join(" ou ")}`;
    case "ciclo_de_vida":
      return `Ciclo: ${cond.value.map((v) => LIFECYCLE_LABEL[v]).join(", ")}`;
    case "tag":
      return cond.op === "has" ? `Com a tag “${cond.value}”` : `Sem a tag “${cond.value}”`;
    case "rfm_valor":
      return `Entre os clientes de maior valor (RFM ${cond.value}+)`;
    case "todos":
      return "Todos os clientes";
  }
}

export function describeRule(rule: SegmentRule): string {
  return rule.conditions.map(describeCondition).join(rule.match === "all" ? " · " : " ou ");
}

export const SYSTEM_SEGMENTS: Segment[] = [
  {
    id: "seg_inativos_30",
    name: "Sem comprar há 30+ dias",
    description: "Já compraram, mas não fazem pedido há 30 a 120 dias.",
    rule: { match: "all", conditions: [{ field: "dias_sem_compra", op: "gte", value: 30 }, { field: "dias_sem_compra", op: "lte", value: 120 }] },
    system: true,
  },
  {
    id: "seg_uma_compra",
    name: "Compraram uma vez e não voltaram",
    description: "Fizeram o primeiro pedido há 14 a 180 dias e não repetiram.",
    rule: { match: "all", conditions: [{ field: "total_compras", op: "eq", value: 1 }, { field: "dias_sem_compra", op: "gte", value: 14 }, { field: "dias_sem_compra", op: "lte", value: 180 }] },
    system: true,
  },
  {
    id: "seg_vip_ausentes",
    name: "Alto valor sem compra recente",
    description: "Clientes no topo de gasto que não compram há 21 a 180 dias.",
    rule: { match: "all", conditions: [{ field: "rfm_valor", op: "gte", value: 4 }, { field: "dias_sem_compra", op: "gte", value: 21 }, { field: "dias_sem_compra", op: "lte", value: 180 }] },
    system: true,
  },
  {
    id: "seg_frango",
    name: "Gostam de frango",
    description: "Frango está entre as categorias mais pedidas.",
    rule: { match: "all", conditions: [{ field: "categoria_preferida", op: "in", value: ["frango"] }] },
    system: true,
  },
  {
    id: "seg_ativos",
    name: "Clientes ativos",
    description: "Compraram nos últimos 30 dias.",
    rule: { match: "all", conditions: [{ field: "dias_sem_compra", op: "lte", value: 30 }] },
    system: true,
  },
  {
    id: "seg_novos",
    name: "Novos clientes",
    description: "Fizeram a primeira compra nos últimos 30 dias.",
    rule: { match: "all", conditions: [{ field: "ciclo_de_vida", op: "in", value: ["novo"] }] },
    system: true,
  },
  {
    id: "seg_recorrentes",
    name: "Clientes recorrentes",
    description: "Compraram 3 vezes ou mais e pediram nos últimos 45 dias.",
    rule: { match: "all", conditions: [{ field: "total_compras", op: "gte", value: 3 }, { field: "dias_sem_compra", op: "lte", value: 45 }] },
    system: true,
  },
  {
    id: "seg_vip",
    name: "Clientes VIP",
    description: "Os 20% que mais gastaram, com compra nos últimos 90 dias.",
    rule: { match: "all", conditions: [{ field: "rfm_valor", op: "gte", value: 5 }, { field: "dias_sem_compra", op: "lte", value: 90 }] },
    system: true,
  },
  {
    id: "seg_risco",
    name: "Clientes em risco de abandono",
    description: "Compravam com frequência e estão de 31 a 60 dias sem pedir.",
    rule: { match: "all", conditions: [{ field: "ciclo_de_vida", op: "in", value: ["em_risco"] }, { field: "total_compras", op: "gte", value: 2 }] },
    system: true,
  },
  {
    id: "seg_preferencias",
    name: "Clientes com preferências conhecidas",
    description: "Compraram 2+ vezes e não pedem há 2 a 12 semanas — dá para recomendar pelo histórico de pratos.",
    rule: { match: "all", conditions: [{ field: "total_compras", op: "gte", value: 2 }, { field: "dias_sem_compra", op: "gte", value: 14 }, { field: "dias_sem_compra", op: "lte", value: 90 }] },
    system: true,
  },
];

export const segmentById = (id: string, saved: Segment[] = []) => [...SYSTEM_SEGMENTS, ...saved].find((s) => s.id === id);
