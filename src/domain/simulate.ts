// Simulated WhatsApp transport for demo mode. Never talks to Meta, never costs money.
// Outcomes are seeded per campaign+customer, so re-running a simulation is reproducible.
import { addDays } from "./dates";
import { hashString, mulberry32 } from "./rng";
import type { CampaignObjective, Customer, CustomerStats, DeliveryRecord, Order, Product } from "./types";

export interface SimulationProfile {
  deliveryRate: number;
  readRate: number; // of delivered
  responseRate: number; // of read
  optOutRate: number; // of delivered
  conversionRate: number; // of delivered
}

export const SIM_PROFILES: Record<CampaignObjective, SimulationProfile> = {
  reativacao: { deliveryRate: 0.965, readRate: 0.78, responseRate: 0.16, optOutRate: 0.018, conversionRate: 0.075 },
  segunda_compra: { deliveryRate: 0.97, readRate: 0.82, responseRate: 0.19, optOutRate: 0.012, conversionRate: 0.11 },
  vip: { deliveryRate: 0.98, readRate: 0.88, responseRate: 0.27, optOutRate: 0.006, conversionRate: 0.16 },
  recomendacao: { deliveryRate: 0.97, readRate: 0.8, responseRate: 0.14, optOutRate: 0.012, conversionRate: 0.08 },
  cardapio_semana: { deliveryRate: 0.97, readRate: 0.84, responseRate: 0.17, optOutRate: 0.01, conversionRate: 0.12 },
  carrinho_abandonado: { deliveryRate: 0.97, readRate: 0.86, responseRate: 0.22, optOutRate: 0.008, conversionRate: 0.18 },
};

const FAILURES = ["Número sem WhatsApp", "Usuário bloqueou mensagens comerciais", "Limite de mensagens de marketing do usuário (Meta)"];

export interface SimulationResult {
  deliveries: DeliveryRecord[];
  orders: Order[];
  replies: { customerId: string; at: string; text: string }[];
}

export function simulateSend(
  campaignId: string,
  objective: CampaignObjective,
  pending: DeliveryRecord[],
  customers: Map<string, Customer>,
  stats: Map<string, CustomerStats>,
  products: Product[],
  sentAt: Date,
): SimulationResult {
  const prof = SIM_PROFILES[objective];
  const deliveries: DeliveryRecord[] = [];
  const orders: Order[] = [];
  const replies: SimulationResult["replies"] = [];
  for (const d of pending) {
    const rand = mulberry32(hashString(d.idempotencyKey));
    const at = new Date(sentAt.getTime() + Math.floor(rand() * 40) * 60_000).toISOString();
    if (rand() > prof.deliveryRate) {
      deliveries.push({ ...d, status: "falhou", sentAt: at, failureReason: FAILURES[Math.floor(rand() * FAILURES.length)], cost: 0 });
      continue;
    }
    const read = rand() < prof.readRate;
    const optedOut = rand() < prof.optOutRate;
    const responded = !optedOut && read && rand() < prof.responseRate;
    const converts = !optedOut && rand() < prof.conversionRate;
    const rec: DeliveryRecord = { ...d, status: read ? "lida" : "entregue", sentAt: at, optedOut };
    if (responded || optedOut) {
      rec.respondedAt = new Date(new Date(at).getTime() + (5 + Math.floor(rand() * 180)) * 60_000).toISOString();
      replies.push({ customerId: d.customerId, at: rec.respondedAt, text: optedOut ? "SAIR" : pickReply(rand, objective) });
    }
    deliveries.push(rec);
    if (converts) {
      const s = stats.get(d.customerId);
      const cat = s?.preferredCategories[0];
      const pool = products.filter((p) => !cat || p.category === cat);
      const prod = pool[Math.floor(rand() * pool.length)] ?? products[0];
      const qty = 4 + Math.floor(rand() * 7);
      const total = Math.round(prod.price * qty * 100) / 100;
      orders.push({
        id: `sim_${campaignId}_${d.customerId}`,
        customerId: d.customerId,
        date: addDays(new Date(at), Math.floor(rand() * 4)).toISOString().slice(0, 10),
        total,
        items: [{ productId: prod.id, qty }],
        attributedCampaignId: campaignId,
        simulated: true,
      });
    }
  }
  void customers;
  return { deliveries, orders, replies };
}

const REPLIES: Record<CampaignObjective, string[]> = {
  reativacao: ["Oi! Quero fazer um pedido sim", "Vocês entregam sábado?", "Qual o cardápio dessa semana?", "Obrigada, vou ver!"],
  segunda_compra: ["Adorei a primeira compra! Como uso o cupom?", "Quero o kit de 10", "Tem opção vegetariana no cardápio?"],
  vip: ["Que atencioso! Manda o cardápio", "Quero repetir meu último pedido", "Pode separar 10 marmitas pra mim?"],
  recomendacao: ["Esse prato parece ótimo", "Quanto fica o kit com esse?", "Manda mais opções"],
  cardapio_semana: ["Quero experimentar o novo prato", "Até quando dá pra pedir?", "Tem o de frango ainda?"],
  carrinho_abandonado: ["Esqueci de finalizar, obrigado!", "O frete ficou caro, tem cupom?", "Vou finalizar agora"],
};

function pickReply(rand: () => number, o: CampaignObjective): string {
  const list = REPLIES[o];
  return list[Math.floor(rand() * list.length)];
}
