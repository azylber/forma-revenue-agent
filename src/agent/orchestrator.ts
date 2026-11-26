// Turns a natural-language instruction into a validated, fully deterministic campaign proposal.
// Flow: provider.interpret -> zod validation -> controlled functions (audience, eligibility, template,
// schedule, cost, budget). The model never executes anything.
import { CAMPAIGN_NAME, fromNamed, templateFor } from "../domain/catalog";
import { estimateCost, META_RATES_BRL } from "../domain/costs";
import { addDays, fromLocal, localParts } from "../domain/dates";
import { checkBudget, checkEligibility, nextAllowedSlot } from "../domain/eligibility";
import { findOpportunities, type Opportunity } from "../domain/opportunities";
import { describeRule, evaluateSegment, SYSTEM_SEGMENTS } from "../domain/segments";
import { needsNewTemplate, validateTemplateBody } from "../domain/templates";
import type {
  Campaign, CampaignObjective, Customer, CustomerStats, DeliveryRecord, MessageTemplate, Product, SegmentCondition, SegmentRule, SendingRules, TemplateVariable,
} from "../domain/types";
import type { LlmProvider, LlmUsage } from "./provider";
import type { z } from "zod";
import { AgentIntent, AudienceSpec, draftProblems } from "./schema";

export interface WorkspaceContext {
  businessName: string;
  customers: Customer[];
  stats: Map<string, CustomerStats>;
  products: Product[];
  templates: MessageTemplate[];
  rules: SendingRules;
  suppressed: Set<string>;
  deliveries: DeliveryRecord[];
  committedThisMonth: number;
  now: Date;
}

export type AgentReply =
  | { kind: "proposta"; text: string; proposal: CampaignProposal; usage: LlmUsage }
  | { kind: "oportunidades"; text: string; opportunities: Opportunity[]; usage: LlmUsage }
  | { kind: "ajuste"; text: string; proposal: CampaignProposal; changes: string[]; usage: LlmUsage }
  | { kind: "plano" | "resumo"; text: string; usage: LlmUsage }
  | { kind: "pergunta"; text: string; usage: LlmUsage }
  | { kind: "erro"; text: string; usage?: LlmUsage };

export interface CampaignProposal {
  objective: CampaignObjective;
  name: string;
  rationale: string;
  rule: SegmentRule;
  audienceSize: number;
  eligibleIds: string[];
  excluded: { code: string; label: string; count: number }[];
  template: MessageTemplate;
  requiresNewTemplate: boolean;
  messageBody: string;
  variables: TemplateVariable[];
  coupon?: string;
  discountPercent?: number;
  scheduledAt: string;
  scheduleNote?: string;
  estimatedCost: number;
  budget: { ok: boolean; problems: string[]; remainingMonthly: number };
  warnings: string[];
}

export function proposalContext(p: CampaignProposal): string {
  const at = localParts(new Date(p.scheduledAt));
  return `[Proposta atual: objetivo=${p.objective}; público=${describeRule(p.rule)}; desconto=${p.discountPercent ?? "nenhum"}; cupom=${p.coupon ?? "nenhum"}; envio=${at.day}/${at.m + 1} ${at.hour}h]`;
}

export async function handleInstruction(message: string, provider: LlmProvider, system: string, ctx: WorkspaceContext, current?: { proposal: CampaignProposal; excludedIds?: string[] }): Promise<AgentReply> {
  let raw: { json: string; usage: LlmUsage };
  try {
    raw = await provider.interpret(system, current ? `${message}\n\n${proposalContext(current.proposal)}` : message);
  } catch (e) {
    return { kind: "erro", text: `Não consegui falar com o provedor de IA (${(e as Error).message}). Nada foi alterado.` };
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw.json);
  } catch {
    return { kind: "erro", text: "A resposta da IA não veio no formato esperado. Nada foi alterado.", usage: raw.usage };
  }
  // "auto" objective (demo interpreter): pick the best current opportunity deterministically.
  if (parsedJson && typeof parsedJson === "object" && (parsedJson as { objective?: string }).objective === "auto") {
    const best = findOpportunities(ctx.customers, ctx.stats, ctx.products, eligCtx(ctx))[0];
    (parsedJson as { objective?: string }).objective = best?.objective ?? "reativacao";
    (parsedJson as { rationale?: string }).rationale = best ? `Escolhi o objetivo com maior potencial agora: ${best.title.toLowerCase()}.` : undefined;
  }
  const parsed = AgentIntent.safeParse(parsedJson);
  if (!parsed.success) {
    return { kind: "erro", text: "A IA sugeriu algo fora das regras permitidas, então descartei a resposta. Tente reformular.", usage: raw.usage };
  }
  const intent = parsed.data;
  if (intent.kind === "esclarecer") return { kind: "pergunta", text: intent.question, usage: raw.usage };
  if (intent.kind === "planejar_semana") return { kind: "plano", text: "", usage: raw.usage };
  if (intent.kind === "resumo_desempenho") return { kind: "resumo", text: "", usage: raw.usage };
  if (intent.kind === "ajustar_proposta") {
    if (!current) return { kind: "pergunta", text: "Ainda não há uma proposta aberta nesta conversa. O que você gostaria de fazer?", usage: raw.usage };
    const { proposal, changes } = adjustProposal(current.proposal, intent, ctx, current.excludedIds);
    const text = changes.length ? `Atualizei a proposta: ${changes.join(", ")}.` : "Não encontrei nada para mudar na proposta.";
    return { kind: "ajuste", text, proposal, changes, usage: raw.usage };
  }
  if (intent.kind === "listar_oportunidades") {
    const ops = findOpportunities(ctx.customers, ctx.stats, ctx.products, eligCtx(ctx));
    return {
      kind: "oportunidades",
      text: ops.length ? `Encontrei ${ops.length} oportunidades nos seus dados desta semana. Escolha uma para eu preparar a campanha:` : "Não encontrei oportunidades relevantes agora.",
      opportunities: ops,
      usage: raw.usage,
    };
  }
  const proposal = buildProposal(intent, ctx);
  const n = proposal.eligibleIds.length;
  const text = proposal.audienceSize
    ? n
      ? `Encontrei ${n.toLocaleString("pt-BR")} clientes elegíveis e preparei uma campanha para você.`
      : "Encontrei clientes com esse perfil, mas nenhum pode receber agora por regras de consentimento ou frequência."
    : "Não encontrei clientes com esse perfil. Ajuste os critérios do público abaixo.";
  return { kind: "proposta", text, proposal, usage: raw.usage };
}

function eligCtx(ctx: WorkspaceContext) {
  return { rules: ctx.rules, suppressed: ctx.suppressed, deliveries: ctx.deliveries, now: ctx.now };
}

export function ruleFromIntent(objective: CampaignObjective, a: z.infer<typeof AudienceSpec>): SegmentRule {
  const base: Record<CampaignObjective, SegmentRule> = {
    reativacao: SYSTEM_SEGMENTS.find((s) => s.id === "seg_inativos_30")!.rule,
    segunda_compra: SYSTEM_SEGMENTS.find((s) => s.id === "seg_uma_compra")!.rule,
    vip: SYSTEM_SEGMENTS.find((s) => s.id === "seg_vip_ausentes")!.rule,
    recomendacao: { match: "all", conditions: [{ field: "total_compras", op: "gte", value: 2 }, { field: "dias_sem_compra", op: "lte", value: 90 }] },
    cardapio_semana: { match: "all", conditions: [{ field: "dias_sem_compra", op: "lte", value: 90 }] },
    carrinho_abandonado: { match: "all", conditions: [{ field: "tag", op: "has", value: "carrinho_aberto" }] },
  };
  let conds: SegmentCondition[] = [...base[objective].conditions];
  const replace = (field: SegmentCondition["field"], op: string, c: SegmentCondition) => {
    conds = conds.filter((x) => !(x.field === field && x.op === op));
    conds.push(c);
  };
  if (a.inactiveDaysMin) replace("dias_sem_compra", "gte", { field: "dias_sem_compra", op: "gte", value: a.inactiveDaysMin });
  if (a.inactiveDaysMax) replace("dias_sem_compra", "lte", { field: "dias_sem_compra", op: "lte", value: a.inactiveDaysMax });
  if (a.inactiveDaysMin && a.inactiveDaysMax === undefined && objective === "reativacao") {
    // keep an upper bound so very old, likely-lost contacts aren't swept in by default
    replace("dias_sem_compra", "lte", { field: "dias_sem_compra", op: "lte", value: Math.max(120, a.inactiveDaysMin + 60) });
  }
  if (a.purchasesExact) replace("total_compras", "eq", { field: "total_compras", op: "eq", value: a.purchasesExact });
  if (a.purchasesMin) replace("total_compras", "gte", { field: "total_compras", op: "gte", value: a.purchasesMin });
  if (a.minLifetimeSpend) replace("gasto_total", "gte", { field: "gasto_total", op: "gte", value: a.minLifetimeSpend });
  if (a.categories?.length) replace("categoria_preferida", "in", { field: "categoria_preferida", op: "in", value: a.categories });
  if (a.highValueOnly) replace("rfm_valor", "gte", { field: "rfm_valor", op: "gte", value: 4 });
  if (a.activeOnly) replace("dias_sem_compra", "lte", { field: "dias_sem_compra", op: "lte", value: 30 });
  return { match: "all", conditions: conds };
}

/** Applies a follow-up instruction to the proposal on screen. Same deterministic pipeline, same checks. */
export function adjustProposal(
  cur: CampaignProposal,
  a: { audience?: z.infer<typeof AudienceSpec>; schedule?: Parameters<typeof suggestSchedule>[0]; coupon?: string; discountPercent?: number },
  ctx: WorkspaceContext,
  excludedIds: string[] = [],
): { proposal: CampaignProposal; changes: string[] } {
  const changes: string[] = [];
  let rule = cur.rule;
  if (a.audience && Object.keys(a.audience).length) {
    const conds = cur.rule.conditions.filter((c) => {
      if (a.audience!.inactiveDaysMin && c.field === "dias_sem_compra" && c.op === "gte") return false;
      if (a.audience!.categories && c.field === "categoria_preferida") return false;
      return true;
    });
    if (a.audience.inactiveDaysMin) conds.push({ field: "dias_sem_compra", op: "gte", value: a.audience.inactiveDaysMin });
    if (a.audience.categories?.length) conds.push({ field: "categoria_preferida", op: "in", value: a.audience.categories });
    rule = { ...cur.rule, conditions: conds };
    changes.push(`público ${describeRule(rule).toLowerCase()}`);
  }
  let discountPercent = cur.discountPercent;
  let coupon = cur.coupon;
  if (a.discountPercent && a.discountPercent !== cur.discountPercent) {
    discountPercent = a.discountPercent;
    const auto = !coupon || coupon === defaultCoupon(cur.objective, cur.discountPercent) || coupon === defaultCoupon(cur.objective);
    if (auto && !a.coupon) coupon = defaultCoupon(cur.objective, discountPercent);
    changes.push(`desconto de ${discountPercent}%${coupon && coupon !== cur.coupon ? ` (cupom ${coupon})` : ""}`);
  }
  if (a.coupon && a.coupon !== coupon) {
    coupon = a.coupon;
    changes.push(`cupom ${coupon}`);
  }
  let scheduledAt: Date | undefined = new Date(cur.scheduledAt);
  if (a.schedule && Object.keys(a.schedule).length) {
    const prev = localParts(new Date(cur.scheduledAt));
    const s = suggestSchedule({ ...a.schedule, hour: a.schedule.hour ?? prev.hour, minute: a.schedule.hour !== undefined ? a.schedule.minute : prev.minute }, ctx.rules, ctx.now);
    scheduledAt = s.at;
    const p = localParts(s.at);
    changes.push(`envio ${a.schedule.relativeDays === 1 ? "amanhã" : a.schedule.relativeDays === 0 ? "hoje" : `${p.day.toString().padStart(2, "0")}/${(p.m + 1).toString().padStart(2, "0")}`} às ${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`);
    if (s.note) changes.push("ajustado ao horário de silêncio");
  }
  // Keep text the owner edited; otherwise let the catalog pick the best approved template for the new offer.
  const edited = needsNewTemplate(cur.messageBody, cur.template);
  const proposal = assembleProposal(
    {
      objective: cur.objective, rule, coupon, discountPercent, scheduledAt, rationale: cur.rationale,
      manuallyExcluded: new Set(excludedIds),
      ...(edited ? { templateId: cur.template.id, messageOverride: { body: cur.messageBody, variables: cur.variables } } : {}),
    },
    ctx,
  );
  return { proposal: { ...proposal, name: cur.name }, changes };
}

export function suggestSchedule(s: { weekday?: number; relativeDays?: number; hour?: number; minute?: number } | undefined, rules: SendingRules, now: Date): { at: Date; note?: string } {
  const p = localParts(now);
  let dayOffset = 1; // default: tomorrow
  if (s?.relativeDays !== undefined) dayOffset = s.relativeDays;
  else if (s?.weekday !== undefined) {
    dayOffset = (s.weekday - p.weekday + 7) % 7;
    if (dayOffset === 0) dayOffset = 7;
  }
  const hour = s?.hour ?? 11; // late morning: before lunch orders
  let desired = fromLocal(p.y, p.m, p.day + dayOffset, hour, s?.minute ?? 0);
  if (desired.getTime() < now.getTime() + 10 * 60_000) desired = addDays(desired, 1);
  const at = nextAllowedSlot(desired, rules);
  const note = at.getTime() !== desired.getTime() ? "Ajustei o horário para respeitar o horário de silêncio configurado." : undefined;
  return { at, note };
}

export function buildProposal(intent: AgentIntent & { kind: "propor_campanha" }, ctx: WorkspaceContext): CampaignProposal {
  const rule = ruleFromIntent(intent.objective, intent.audience);
  return assembleProposal({
    objective: intent.objective,
    rule,
    coupon: intent.coupon ?? (needsCoupon(intent.objective) || intent.discountPercent ? defaultCoupon(intent.objective, intent.discountPercent) : undefined),
    discountPercent: intent.discountPercent,
    schedule: intent.schedule,
    messageDraft: intent.messageDraft,
    rationale: intent.rationale,
  }, ctx);
}

const needsCoupon = (o: CampaignObjective) => o === "segunda_compra";
export const COUPON_PREFIX: Record<CampaignObjective, string> = { segunda_compra: "SEGUNDA", reativacao: "VOLTA", vip: "VIP", cardapio_semana: "SEMANA", recomendacao: "PROVE", carrinho_abandonado: "LEVE" };
export const defaultCoupon = (o: CampaignObjective, pct?: number) =>
  pct && pct !== 10 ? `${COUPON_PREFIX[o]}${pct}` : o === "segunda_compra" ? "SEGUNDA10" : o === "reativacao" ? "VOLTA10" : "LEVE10";

export function assembleProposal(
  p: { objective: CampaignObjective; rule: SegmentRule; coupon?: string; discountPercent?: number; schedule?: Parameters<typeof suggestSchedule>[0]; scheduledAt?: Date; messageDraft?: string; rationale?: string; manuallyExcluded?: Set<string>; messageOverride?: { body: string; variables: TemplateVariable[] }; templateId?: string },
  ctx: WorkspaceContext,
): CampaignProposal {
  const audience = evaluateSegment(p.rule, ctx.customers, ctx.stats);
  const elig = checkEligibility({ audience, ...eligCtx(ctx), manuallyExcluded: p.manuallyExcluded });
  const template =
    (p.templateId ? ctx.templates.find((t) => t.id === p.templateId) : undefined) ??
    templateFor(p.objective, Boolean(p.coupon), ctx.templates, Boolean(p.discountPercent) && !p.messageOverride);
  const warnings: string[] = [];

  let body = template.body;
  let variables = template.variables;
  if (p.messageOverride) {
    body = p.messageOverride.body;
    variables = p.messageOverride.variables;
  } else if (p.messageDraft) {
    const problems = draftProblems(p.messageDraft);
    if (problems.length) warnings.push(`Rascunho da IA descartado: ${problems.join("; ")}. Usei o modelo aprovado.`);
    else {
      const named = fromNamed(p.messageDraft);
      body = named.body;
      variables = named.variables;
    }
  }
  if (p.discountPercent && !variables.includes("desconto") && /\b\d{1,2}%/.test(body)) {
    // Fixed-text templates: changing the number changes the approved text, so Meta must approve it again.
    body = body.replace(/\b\d{1,2}%/, `${p.discountPercent}%`);
  }
  if (variables.includes("cupom") && !p.coupon) warnings.push("A mensagem usa {{cupom}}, mas nenhum cupom foi definido.");
  const check = validateTemplateBody(body, variables, template.footer);
  warnings.push(...check.errors, ...check.warnings);
  const requiresNewTemplate = needsNewTemplate(body, template);
  if (requiresNewTemplate) warnings.push("O texto difere do modelo aprovado: será enviado à Meta para aprovação antes do envio (normalmente leva de minutos a 24h).");
  if (p.objective === "carrinho_abandonado") warnings.push("Carrinho abandonado depende de integração com a loja on-line para identificar carrinhos.");

  const sched = p.scheduledAt ? { at: nextAllowedSlot(p.scheduledAt, ctx.rules), note: undefined } : suggestSchedule(p.schedule, ctx.rules, ctx.now);
  const estimatedCost = estimateCost(elig.eligible.length, template.category, META_RATES_BRL);
  const budget = checkBudget(estimatedCost, ctx.rules, ctx.committedThisMonth);
  if (ctx.rules.emergencyStop) warnings.push("Parada de emergência ativa: a campanha não poderá ser enviada até você desativá-la.");

  const excluded = Object.entries(elig.byReason)
    .filter(([, n]) => n > 0)
    .map(([code, count]) => ({ code, label: elig.excluded.find((e) => e.reason.code === code)!.reason.label, count }));

  return {
    objective: p.objective,
    name: CAMPAIGN_NAME[p.objective],
    rationale: p.rationale ?? `Público definido por: ${describeRule(p.rule)}.`,
    rule: p.rule,
    audienceSize: audience.length,
    eligibleIds: elig.eligible.map((c) => c.id),
    excluded,
    template,
    requiresNewTemplate,
    messageBody: body,
    variables,
    coupon: p.coupon,
    discountPercent: p.discountPercent ?? (variables.includes("desconto") ? 10 : undefined),
    scheduledAt: sched.at.toISOString(),
    scheduleNote: sched.note,
    estimatedCost,
    budget,
    warnings: [...new Set(warnings)],
  };
}

export function proposalToCampaign(pr: CampaignProposal, id: string, createdBy: Campaign["createdBy"], now: Date, simulated: boolean, manuallyExcluded: string[] = []): Campaign {
  return {
    id,
    name: pr.name,
    objective: pr.objective,
    status: "aguardando_aprovacao",
    createdAt: now.toISOString(),
    createdBy,
    segment: pr.rule,
    excludedCustomerIds: manuallyExcluded,
    templateId: pr.template.id,
    messageBody: pr.messageBody,
    variables: pr.variables,
    coupon: pr.coupon,
    discountPercent: pr.discountPercent,
    scheduledAt: pr.scheduledAt,
    estimatedCost: pr.estimatedCost,
    audienceSize: pr.eligibleIds.length,
    simulated,
    history: [{ at: now.toISOString(), status: "aguardando_aprovacao", note: createdBy === "agente" ? "Proposta criada pelo agente" : createdBy === "automacao" ? "Preparada pela automação" : "Criada manualmente" }],
  };
}
