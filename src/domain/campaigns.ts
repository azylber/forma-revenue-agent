// Campaign lifecycle as an explicit state machine, plus idempotent delivery planning.
import type { Campaign, CampaignStatus, DeliveryRecord } from "./types";

export const STATUS_LABEL: Record<CampaignStatus, string> = {
  rascunho: "Rascunho",
  aguardando_aprovacao: "Aguardando aprovação",
  aguardando_meta: "Aguardando aprovação da Meta",
  agendada: "Agendada",
  em_andamento: "Em andamento",
  pausada: "Pausada",
  concluida: "Concluída",
  falhou: "Falhou",
  cancelada: "Cancelada",
};

export type CampaignAction =
  | "enviar_para_aprovacao"
  | "aprovar"
  | "rejeitar"
  | "meta_aprovou"
  | "meta_rejeitou"
  | "iniciar"
  | "pausar"
  | "retomar"
  | "concluir"
  | "falhar"
  | "cancelar"
  | "editar";

const TRANSITIONS: Record<CampaignAction, Partial<Record<CampaignStatus, CampaignStatus | "approve">>> = {
  enviar_para_aprovacao: { rascunho: "aguardando_aprovacao" },
  aprovar: { aguardando_aprovacao: "approve" }, // -> agendada or aguardando_meta (template dependent)
  rejeitar: { aguardando_aprovacao: "rascunho" },
  meta_aprovou: { aguardando_meta: "agendada" },
  meta_rejeitou: { aguardando_meta: "rascunho" },
  iniciar: { agendada: "em_andamento" },
  pausar: { agendada: "pausada", em_andamento: "pausada" },
  retomar: { pausada: "agendada" },
  concluir: { em_andamento: "concluida" },
  falhar: { em_andamento: "falhou", agendada: "falhou" },
  cancelar: { rascunho: "cancelada", aguardando_aprovacao: "cancelada", aguardando_meta: "cancelada", agendada: "cancelada", pausada: "cancelada" },
  editar: { rascunho: "rascunho", aguardando_aprovacao: "rascunho" },
};

export const EDITABLE: CampaignStatus[] = ["rascunho", "aguardando_aprovacao"];

export function allowedActions(status: CampaignStatus): CampaignAction[] {
  return (Object.keys(TRANSITIONS) as CampaignAction[]).filter((a) => TRANSITIONS[a][status] !== undefined);
}

export class TransitionError extends Error {}

export interface TransitionContext {
  templateApproved: boolean;
  emergencyStop: boolean;
  now: Date;
  note?: string;
}

export function transition(c: Campaign, action: CampaignAction, ctx: TransitionContext): Campaign {
  const target = TRANSITIONS[action][c.status];
  if (!target) throw new TransitionError(`Ação “${action}” não permitida em “${STATUS_LABEL[c.status]}”`);
  if (ctx.emergencyStop && (action === "iniciar" || action === "retomar" || action === "aprovar")) {
    throw new TransitionError("Parada de emergência ativa: nenhum envio pode ser iniciado");
  }
  const next: CampaignStatus = target === "approve" ? (ctx.templateApproved ? "agendada" : "aguardando_meta") : target;
  return { ...c, status: next, history: [...c.history, { at: ctx.now.toISOString(), status: next, note: ctx.note }] };
}

export function duplicateCampaign(c: Campaign, newId: string, now: Date): Campaign {
  return {
    ...c,
    id: newId,
    name: `${c.name} (cópia)`,
    status: "rascunho",
    createdAt: now.toISOString(),
    createdBy: "usuario",
    scheduledAt: undefined,
    metrics: undefined,
    actualCost: undefined,
    history: [{ at: now.toISOString(), status: "rascunho", note: `Duplicada de ${c.name}` }],
  };
}

/** One delivery per campaign+customer, forever. Re-running a send never re-messages anyone. */
export function idempotencyKey(campaignId: string, customerId: string): string {
  return `${campaignId}:${customerId}`;
}

export interface SendPlan {
  toSend: DeliveryRecord[];
  alreadyHandled: number;
}

export function planDeliveries(
  campaignId: string,
  eligibleCustomerIds: string[],
  existing: Map<string, DeliveryRecord>,
  costPerMessage: number,
  simulated: boolean,
): SendPlan {
  const toSend: DeliveryRecord[] = [];
  let alreadyHandled = 0;
  const seen = new Set<string>();
  for (const customerId of eligibleCustomerIds) {
    const key = idempotencyKey(campaignId, customerId);
    if (seen.has(key)) continue; // duplicate id in input
    seen.add(key);
    const prior = existing.get(key);
    if (prior && prior.status !== "pendente") {
      alreadyHandled++;
      continue;
    }
    toSend.push(prior ?? { idempotencyKey: key, campaignId, customerId, status: "pendente", cost: costPerMessage, simulated });
  }
  return { toSend, alreadyHandled };
}

export function summarize(deliveries: DeliveryRecord[], conversions: number, attributedRevenue: number) {
  const sent = deliveries.filter((d) => d.status !== "pendente").length;
  const failed = deliveries.filter((d) => d.status === "falhou").length;
  const delivered = deliveries.filter((d) => d.status === "entregue" || d.status === "lida").length;
  const read = deliveries.filter((d) => d.status === "lida").length;
  return {
    targeted: deliveries.length,
    sent,
    delivered,
    failed,
    read,
    responded: deliveries.filter((d) => d.respondedAt).length,
    optOuts: deliveries.filter((d) => d.optedOut).length,
    conversions,
    attributedRevenue: Math.round(attributedRevenue * 100) / 100,
  };
}
