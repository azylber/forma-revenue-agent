// Sending safeguards: consent, opt-out, suppression, frequency caps, quiet hours and budgets.
// These are hard rules evaluated by code. The AI never decides who is eligible.
import { addDays, fromLocal, localParts } from "./dates";
import { normalizeBrazilPhone } from "./phone";
import type { Customer, DeliveryRecord, ExclusionReason, SendingRules } from "./types";

export const EXCLUSION_LABEL: Record<ExclusionReason["code"], string> = {
  sem_consentimento: "Sem consentimento para marketing",
  opt_out: "Pediu para não receber mensagens",
  lista_supressao: "Na lista de supressão",
  limite_frequencia: "Já recebeu mensagens demais no período",
  telefone_invalido: "Telefone inválido",
  removido_manualmente: "Removido manualmente da campanha",
};

export interface EligibilityInput {
  audience: Customer[];
  rules: SendingRules;
  suppressed: Set<string>; // phones (E.164)
  deliveries: DeliveryRecord[]; // marketing deliveries already made (for frequency caps)
  manuallyExcluded?: Set<string>;
  now: Date;
}

export interface EligibilityResult {
  eligible: Customer[];
  excluded: { customer: Customer; reason: ExclusionReason }[];
  byReason: Record<ExclusionReason["code"], number>;
}

export function checkEligibility(input: EligibilityInput): EligibilityResult {
  const { audience, rules, suppressed, deliveries, now } = input;
  const windowStart = addDays(now, -rules.frequencyCap.windowDays).toISOString();
  const recentCount = new Map<string, number>();
  for (const d of deliveries) {
    if (d.status === "falhou" || !d.sentAt || d.sentAt < windowStart) continue;
    recentCount.set(d.customerId, (recentCount.get(d.customerId) ?? 0) + 1);
  }
  const eligible: Customer[] = [];
  const excluded: EligibilityResult["excluded"] = [];
  const byReason = Object.fromEntries(Object.keys(EXCLUSION_LABEL).map((k) => [k, 0])) as EligibilityResult["byReason"];
  const exclude = (customer: Customer, code: ExclusionReason["code"]) => {
    excluded.push({ customer, reason: { code, label: EXCLUSION_LABEL[code] } });
    byReason[code]++;
  };

  for (const c of audience) {
    if (input.manuallyExcluded?.has(c.id)) exclude(c, "removido_manualmente");
    else if (!normalizeBrazilPhone(c.phone).ok) exclude(c, "telefone_invalido");
    else if (c.consent === "opt_out" || c.optOutAt) exclude(c, "opt_out");
    else if (c.consent !== "opt_in") exclude(c, "sem_consentimento");
    else if (suppressed.has(c.phone)) exclude(c, "lista_supressao");
    else if ((recentCount.get(c.id) ?? 0) >= rules.frequencyCap.maxPerWindow) exclude(c, "limite_frequencia");
    else eligible.push(c);
  }
  return { eligible, excluded, byReason };
}

/** True when the instant falls inside quiet hours (or on a blocked Sunday). */
export function isQuietTime(at: Date, rules: SendingRules): boolean {
  const p = localParts(at);
  if (!rules.allowSunday && p.weekday === 0) return true;
  const { start, end } = rules.quietHours;
  return start > end ? p.hour >= start || p.hour < end : p.hour >= start && p.hour < end;
}

/** Moves a desired send time to the next allowed slot. */
export function nextAllowedSlot(desired: Date, rules: SendingRules): Date {
  let t = desired;
  for (let i = 0; i < 14 && isQuietTime(t, rules); i++) {
    const p = localParts(t);
    const sameDayEnd = fromLocal(p.y, p.m, p.day, rules.quietHours.end);
    t = p.hour < rules.quietHours.end && sameDayEnd > t ? sameDayEnd : fromLocal(p.y, p.m, p.day + 1, rules.quietHours.end);
  }
  return t;
}

export interface BudgetCheck {
  ok: boolean;
  problems: string[];
  remainingMonthly: number;
}

export function checkBudget(estimatedCost: number, rules: SendingRules, committedThisMonth: number): BudgetCheck {
  const problems: string[] = [];
  const remainingMonthly = Math.max(0, rules.monthlyBudget - committedThisMonth);
  if (estimatedCost > rules.perCampaignBudget)
    problems.push(`Custo estimado acima do limite por campanha (R$ ${rules.perCampaignBudget.toFixed(2).replace(".", ",")})`);
  if (estimatedCost > remainingMonthly)
    problems.push(`Custo estimado acima do saldo mensal disponível (R$ ${remainingMonthly.toFixed(2).replace(".", ",")})`);
  return { ok: problems.length === 0, problems, remainingMonthly };
}

export const DEFAULT_RULES: SendingRules = {
  executionMode: "assistido",
  quietHours: { start: 21, end: 9 },
  allowSunday: false,
  frequencyCap: { maxPerWindow: 2, windowDays: 7 },
  monthlyBudget: 600,
  perCampaignBudget: 250,
  emergencyStop: false,
  autonomousReplies: false,
  timezone: "America/Sao_Paulo",
};
