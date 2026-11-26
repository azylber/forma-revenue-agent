// Proactive automation rules engine. Runs on a schedule (cron/background job) per workspace.
// Manual: does nothing. Assisted (default): prepares campaigns for approval. Automatic: schedules only
// rules the owner explicitly authorized, inside budget, never during an emergency stop.
import type { CampaignObjective, CampaignStatus, ExecutionMode, SendingRules } from "./types";

export interface AutomationRule {
  id: string;
  objective: CampaignObjective;
  name: string;
  description: string;
  enabled: boolean;
  cadence: "diaria" | "semanal";
  /** Owner pre-authorized this rule to run without per-campaign approval (automatic mode only). */
  authorizedForAutomatic: boolean;
  maxCostPerRun: number;
  minAudience: number;
  lastRunAt?: string;
  requiresData?: "carrinho";
}

export const DEFAULT_AUTOMATIONS: AutomationRule[] = [
  { id: "auto_reativacao", objective: "reativacao", name: "Reativação de inativos", description: "Clientes sem comprar há 30+ dias.", enabled: true, cadence: "semanal", authorizedForAutomatic: false, maxCostPerRun: 120, minAudience: 20 },
  { id: "auto_segunda", objective: "segunda_compra", name: "Incentivo à segunda compra", description: "Clientes com uma única compra há 14+ dias.", enabled: true, cadence: "semanal", authorizedForAutomatic: false, maxCostPerRun: 60, minAudience: 10 },
  { id: "auto_vip", objective: "vip", name: "Relacionamento VIP", description: "Clientes de maior valor sem compra recente.", enabled: true, cadence: "semanal", authorizedForAutomatic: false, maxCostPerRun: 40, minAudience: 5 },
  { id: "auto_recomendacao", objective: "recomendacao", name: "Recomendação de pratos", description: "Sugestões com base no histórico de pedidos.", enabled: false, cadence: "semanal", authorizedForAutomatic: false, maxCostPerRun: 80, minAudience: 20 },
  { id: "auto_cardapio", objective: "cardapio_semana", name: "Cardápio da semana", description: "Anúncio de novos pratos para quem gosta da categoria.", enabled: true, cadence: "semanal", authorizedForAutomatic: false, maxCostPerRun: 100, minAudience: 20 },
  { id: "auto_carrinho", objective: "carrinho_abandonado", name: "Carrinho abandonado", description: "Requer integração com a loja on-line.", enabled: false, cadence: "diaria", authorizedForAutomatic: false, maxCostPerRun: 30, minAudience: 1, requiresData: "carrinho" },
];

export interface OpportunitySnapshot {
  objective: CampaignObjective;
  eligibleSize: number;
  estimatedCost: number;
}

export type AutomationDecision =
  | { ruleId: string; action: "ignorar"; reason: string }
  | { ruleId: string; action: "preparar_para_aprovacao"; objective: CampaignObjective; reason: string }
  | { ruleId: string; action: "agendar_automaticamente"; objective: CampaignObjective; reason: string };

const OPEN: CampaignStatus[] = ["rascunho", "aguardando_aprovacao", "aguardando_meta", "agendada", "em_andamento", "pausada"];

export function runAutomations(input: {
  mode: ExecutionMode;
  rules: AutomationRule[];
  sending: SendingRules;
  opportunities: OpportunitySnapshot[];
  openCampaigns: { objective: CampaignObjective; status: CampaignStatus; createdBy: string }[];
  remainingMonthlyBudget: number;
  hasCartData: boolean;
  now: Date;
}): AutomationDecision[] {
  const decisions: AutomationDecision[] = [];
  let budget = input.remainingMonthlyBudget;
  for (const r of input.rules) {
    const skip = (reason: string) => decisions.push({ ruleId: r.id, action: "ignorar", reason });
    if (input.mode === "manual") { skip("Modo manual: o agente só cria campanhas quando solicitado"); continue; }
    if (!r.enabled) { skip("Automação desativada"); continue; }
    if (r.requiresData === "carrinho" && !input.hasCartData) { skip("Sem dados de carrinho: conecte a loja on-line"); continue; }
    if (r.lastRunAt) {
      const days = (input.now.getTime() - new Date(r.lastRunAt).getTime()) / 86_400_000;
      if (days < (r.cadence === "diaria" ? 1 : 7)) { skip("Ainda não é hora da próxima execução"); continue; }
    }
    if (input.openCampaigns.some((c) => c.objective === r.objective && OPEN.includes(c.status))) {
      skip("Já existe uma campanha aberta com este objetivo"); continue;
    }
    const op = input.opportunities.find((o) => o.objective === r.objective);
    if (!op || op.eligibleSize < r.minAudience) { skip(`Público elegível abaixo do mínimo (${r.minAudience})`); continue; }

    const canAuto =
      input.mode === "automatico" &&
      r.authorizedForAutomatic &&
      !input.sending.emergencyStop &&
      op.estimatedCost <= r.maxCostPerRun &&
      op.estimatedCost <= input.sending.perCampaignBudget &&
      op.estimatedCost <= budget;
    if (canAuto) {
      budget -= op.estimatedCost;
      decisions.push({ ruleId: r.id, action: "agendar_automaticamente", objective: r.objective, reason: "Regra autorizada, dentro do orçamento" });
    } else {
      const why =
        input.mode === "automatico"
          ? !r.authorizedForAutomatic
            ? "Regra não autorizada para modo automático — enviada para aprovação"
            : input.sending.emergencyStop
              ? "Parada de emergência ativa — enviada para aprovação"
              : "Fora dos limites de orçamento — enviada para aprovação"
          : "Modo assistido: campanha preparada para sua aprovação";
      decisions.push({ ruleId: r.id, action: "preparar_para_aprovacao", objective: r.objective, reason: why });
    }
  }
  return decisions;
}
