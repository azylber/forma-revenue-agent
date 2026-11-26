// Opportunity detection: deterministic queries over customer stats. The AI may phrase and rank them,
// but counts, audiences and eligibility always come from here.
import { checkEligibility, type EligibilityInput } from "./eligibility";
import { estimateCost } from "./costs";
import { evaluateSegment, SYSTEM_SEGMENTS } from "./segments";
import type { CampaignObjective, Customer, CustomerStats, Product, SegmentRule } from "./types";

export interface Opportunity {
  id: string;
  objective: CampaignObjective;
  title: string;
  why: string;
  rule: SegmentRule;
  audienceSize: number;
  eligibleSize: number;
  excludedSize: number;
  estimatedCost: number;
  /** Estimated, never confirmed. Range from conservative benchmark conversion rates × group's average ticket. */
  potentialRevenue: { low: number; high: number };
  avgTicket: number;
}

// Conservative benchmark conversion ranges used only for the *estimated* potential.
const BENCHMARK: Record<CampaignObjective, [number, number]> = {
  reativacao: [0.03, 0.07],
  segunda_compra: [0.05, 0.1],
  vip: [0.08, 0.15],
  recomendacao: [0.03, 0.07],
  cardapio_semana: [0.05, 0.1],
  carrinho_abandonado: [0.1, 0.2],
};

/** Estimated (never confirmed) revenue range for messaging `eligibleIds` with this objective. */
export function estimatePotential(objective: CampaignObjective, eligibleIds: string[], stats: Map<string, CustomerStats>) {
  const tickets = eligibleIds.map((id) => stats.get(id)?.avgOrderValue ?? 0).filter((v) => v > 0);
  const avg = tickets.length ? tickets.reduce((a, b) => a + b, 0) / tickets.length : 0;
  const [lo, hi] = BENCHMARK[objective];
  return { low: Math.round(eligibleIds.length * lo * avg), high: Math.round(eligibleIds.length * hi * avg) };
}

export function findOpportunities(
  customers: Customer[],
  stats: Map<string, CustomerStats>,
  products: Product[],
  elig: Omit<EligibilityInput, "audience">,
): Opportunity[] {
  const newItems = products.filter((p) => p.isNew);
  const newCats = [...new Set(newItems.map((p) => p.category))];
  const seg = (id: string) => SYSTEM_SEGMENTS.find((s) => s.id === id)!.rule;
  const defs: { id: string; objective: CampaignObjective; rule: SegmentRule; title: (n: number) => string; why: string }[] = [
    {
      id: "op_inativos",
      objective: "reativacao",
      rule: seg("seg_inativos_30"),
      title: (n) => `${n} clientes não compram há 30 dias ou mais`,
      why: "Clientes que já compraram respondem melhor do que novos contatos. Quanto mais tempo sem pedir, menor a chance de voltarem sozinhos.",
    },
    {
      id: "op_segunda_compra",
      objective: "segunda_compra",
      rule: seg("seg_uma_compra"),
      title: (n) => `${n} clientes compraram uma vez e não voltaram`,
      why: "A segunda compra é o momento em que um cliente novo vira recorrente. Um convite pessoal logo depois da primeira experiência costuma fazer diferença.",
    },
    {
      id: "op_vip",
      objective: "vip",
      rule: seg("seg_vip_ausentes"),
      title: (n) => `${n} clientes de alto valor não compram recentemente`,
      why: "São os clientes que mais gastaram com você. Perder um deles pesa mais do que perder vários ocasionais — vale um contato atencioso.",
    },
  ];
  if (newCats.length) {
    defs.push({
      id: "op_cardapio",
      objective: "cardapio_semana",
      rule: { match: "all", conditions: [{ field: "categoria_preferida", op: "in", value: newCats }, { field: "dias_sem_compra", op: "lte", value: 90 }] },
      title: (n) => `${n} clientes podem se interessar pelo cardápio desta semana`,
      why: `O cardápio novo traz ${newItems.map((p) => p.name).join(", ")}. Esses clientes costumam pedir pratos dessas categorias.`,
    });
  }

  return defs
    .map((d) => {
      const audience = evaluateSegment(d.rule, customers, stats);
      const { eligible, excluded } = checkEligibility({ ...elig, audience });
      const tickets = eligible.map((c) => stats.get(c.id)?.avgOrderValue ?? 0).filter((v) => v > 0);
      const avgTicket = tickets.length ? tickets.reduce((a, b) => a + b, 0) / tickets.length : 0;
      const [lo, hi] = BENCHMARK[d.objective];
      return {
        id: d.id,
        objective: d.objective,
        title: d.title(audience.length),
        why: d.why,
        rule: d.rule,
        audienceSize: audience.length,
        eligibleSize: eligible.length,
        excludedSize: excluded.length,
        estimatedCost: estimateCost(eligible.length),
        potentialRevenue: { low: Math.round(eligible.length * lo * avgTicket), high: Math.round(eligible.length * hi * avgTicket) },
        avgTicket: Math.round(avgTicket * 100) / 100,
      };
    })
    .filter((o) => o.audienceSize > 0)
    .sort((a, b) => b.potentialRevenue.high - a.potentialRevenue.high);
}
