// Recurring weekly automations ("Toda segunda às 10h, preparar uma campanha para…").
// Pure scheduling logic: when an occurrence happens, which occurrences still need a campaign,
// how audiences overlap. Sending safeguards stay in eligibility.ts and are applied on top.
import { addDays, fromLocal, localParts } from "./dates";
import type { CampaignObjective, SegmentRule } from "./types";

export type AutomationMode = "assistido" | "automatico";

export interface WeeklyAutomation {
  id: string;
  name: string;
  objective: CampaignObjective;
  /** 0 = domingo … 6 = sábado (São Paulo local time). */
  weekday: number;
  hour: number;
  minute: number;
  segmentId?: string;
  rule: SegmentRule;
  audienceName: string;
  templateId?: string;
  coupon?: string;
  discountPercent?: number;
  enabled: boolean;
  /** "assistido": the agent prepares the campaign for approval. "automatico": scheduled without per-campaign
   *  approval, only when the workspace allows it, the owner authorized this rule and every limit passes. */
  mode: AutomationMode;
  authorizedAt?: string;
  authorizedBy?: string;
  maxCostPerRun: number;
  createdAt: string;
}

export const WEEKDAY_SHORT = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
export const WEEKDAY_NAME = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const EVERY = ["Todo domingo", "Toda segunda-feira", "Toda terça-feira", "Toda quarta-feira", "Toda quinta-feira", "Toda sexta-feira", "Todo sábado"];

export const hhmm = (h: number, m: number) => (m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`);

/** Natural-language description shown to the owner instead of technical rule syntax. */
export function describeAutomation(a: Pick<WeeklyAutomation, "weekday" | "hour" | "minute" | "audienceName" | "mode" | "name">): string {
  const who = a.audienceName.charAt(0).toLowerCase() + a.audienceName.slice(1);
  const action = a.mode === "automatico" ? "enviar automaticamente, dentro das regras," : "preparar para minha aprovação";
  return `${EVERY[a.weekday]} às ${hhmm(a.hour, a.minute)}, ${action} a campanha “${a.name}” para ${who}.`;
}

/** Local midnight of the Sunday that starts the week containing `d`. */
export function weekStart(d: Date): Date {
  const p = localParts(d);
  return fromLocal(p.y, p.m, p.day - p.weekday, 0, 0);
}

export function occurrenceInWeek(a: Pick<WeeklyAutomation, "weekday" | "hour" | "minute">, sunday: Date): Date {
  const p = localParts(sunday);
  return fromLocal(p.y, p.m, p.day + a.weekday, a.hour, a.minute);
}

/** Next occurrence strictly after `from`. */
export function nextOccurrence(a: Pick<WeeklyAutomation, "weekday" | "hour" | "minute">, from: Date): Date {
  let t = occurrenceInWeek(a, weekStart(from));
  while (t.getTime() <= from.getTime()) t = addDays(t, 7);
  return t;
}

/** Occurrences in [from, to). */
export function occurrencesBetween(a: Pick<WeeklyAutomation, "weekday" | "hour" | "minute">, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  let t = occurrenceInWeek(a, weekStart(from));
  while (t.getTime() < from.getTime()) t = addDays(t, 7);
  for (; t.getTime() < to.getTime(); t = addDays(t, 7)) out.push(t);
  return out;
}

export interface PreparedRef { automationId?: string; occurrenceAt?: string }

/**
 * Occurrences that should have a campaign prepared now: enabled, within the lead window and without a campaign
 * for that exact occurrence yet. Idempotent: running it twice never prepares the same occurrence twice.
 */
export function duePreparations(automations: WeeklyAutomation[], campaigns: PreparedRef[], now: Date, leadDays = 3): { automation: WeeklyAutomation; occurrenceAt: Date }[] {
  const done = new Set(campaigns.filter((c) => c.automationId && c.occurrenceAt).map((c) => `${c.automationId}@${c.occurrenceAt}`));
  const out: { automation: WeeklyAutomation; occurrenceAt: Date }[] = [];
  for (const a of automations) {
    if (!a.enabled) continue;
    for (const occ of occurrencesBetween(a, now, addDays(now, leadDays))) {
      if (!done.has(`${a.id}@${occ.toISOString()}`)) out.push({ automation: a, occurrenceAt: occ });
    }
  }
  return out.sort((x, y) => x.occurrenceAt.getTime() - y.occurrenceAt.getTime());
}

/** Whether an automation may schedule without per-campaign approval. Every condition must hold. */
export function canRunAutomatically(input: {
  automation: WeeklyAutomation;
  workspaceMode: "manual" | "assistido" | "automatico";
  emergencyStop: boolean;
  templateApproved: boolean;
  estimatedCost: number;
  perCampaignBudget: number;
  remainingMonthlyBudget: number;
  eligible: number;
}): { ok: boolean; reason: string } {
  const a = input.automation;
  if (a.mode !== "automatico") return { ok: false, reason: "Modo assistido: campanha preparada para sua aprovação" };
  if (input.workspaceMode !== "automatico") return { ok: false, reason: "O envio automático está desligado nas regras do negócio — enviada para aprovação" };
  if (!a.authorizedAt) return { ok: false, reason: "Automação ainda não autorizada para envio automático — enviada para aprovação" };
  if (input.emergencyStop) return { ok: false, reason: "Parada de emergência ativa — enviada para aprovação" };
  if (!input.templateApproved) return { ok: false, reason: "A mensagem precisa de aprovação da Meta — enviada para aprovação" };
  if (input.eligible === 0) return { ok: false, reason: "Nenhum cliente elegível nesta semana" };
  if (input.estimatedCost > a.maxCostPerRun) return { ok: false, reason: "Custo acima do limite desta automação — enviada para aprovação" };
  if (input.estimatedCost > input.perCampaignBudget || input.estimatedCost > input.remainingMonthlyBudget)
    return { ok: false, reason: "Fora do orçamento configurado — enviada para aprovação" };
  return { ok: true, reason: "Regra autorizada, dentro do orçamento e das proteções de envio" };
}

/**
 * Audience overlap across the week. `audiences` maps automation id -> eligible customer ids.
 * Customers in more automations than the frequency cap allows will be skipped by the cap at send time.
 */
export function weeklyOverlap(automations: WeeklyAutomation[], audiences: Map<string, string[]>, maxPerWeek: number) {
  const count = new Map<string, number>();
  for (const a of automations) {
    if (!a.enabled) continue;
    for (const id of audiences.get(a.id) ?? []) count.set(id, (count.get(id) ?? 0) + 1);
  }
  const pairs: { a: string; b: string; shared: number }[] = [];
  const act = automations.filter((a) => a.enabled);
  for (let i = 0; i < act.length; i++)
    for (let j = i + 1; j < act.length; j++) {
      const sa = new Set(audiences.get(act[i].id) ?? []);
      const shared = (audiences.get(act[j].id) ?? []).filter((x) => sa.has(x)).length;
      if (shared) pairs.push({ a: act[i].id, b: act[j].id, shared });
    }
  let overCap = 0;
  let multi = 0;
  for (const n of count.values()) {
    if (n > 1) multi++;
    if (n > maxPerWeek) overCap++;
  }
  const messages = [...count.values()].reduce((s, n) => s + Math.min(n, maxPerWeek), 0);
  return { uniqueReach: count.size, inMultiple: multi, overCap, messagesPerWeek: messages, pairs: pairs.sort((x, y) => y.shared - x.shared) };
}
