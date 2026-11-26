// Demo workspace state and actions. Pure functions over a serializable state object, persisted in
// localStorage. In production the same actions map to server routes backed by Supabase.
import { assembleProposal, proposalToCampaign, type CampaignProposal, type WorkspaceContext } from "../agent/orchestrator";
import { attributeOrders } from "../domain/attribution";
import { DEFAULT_AUTOMATIONS, runAutomations, type AutomationRule } from "../domain/automation";
import { duplicateCampaign, planDeliveries, summarize, transition, type CampaignAction } from "../domain/campaigns";
import { actualCost, META_RATES_BRL } from "../domain/costs";
import { addDays } from "../domain/dates";
import { checkEligibility, DEFAULT_RULES } from "../domain/eligibility";
import { findOpportunities } from "../domain/opportunities";
import { evaluateSegment, SYSTEM_SEGMENTS } from "../domain/segments";
import { simulateSend } from "../domain/simulate";
import { computeStats } from "../domain/stats";
import { needsNewTemplate, renderMessage } from "../domain/templates";
import type { Campaign, Customer, CustomerStats, DeliveryRecord, MessageTemplate, Order, Product, Segment, SendingRules } from "../domain/types";
import { isOptOut } from "../domain/optout";
import { DEMO_BUSINESS, generateDemoData } from "./seed";

export interface ConvMessage { id: string; dir: "in" | "out"; text: string; at: string; by: "cliente" | "campanha" | "humano" | "agente" }
export interface Conversation {
  id: string;
  customerId: string;
  messages: ConvMessage[];
  unread: number;
  assignedTo?: string;
  agentPaused: boolean;
  escalated: boolean;
  escalationReason?: string;
  lastInboundAt?: string;
}
export interface AuditEntry { at: string; actor: string; action: string; detail?: string }
export interface ChatEntry {
  id: string;
  role: "user" | "agent";
  text: string;
  at: string;
  proposal?: CampaignProposal;
  opportunities?: ReturnType<typeof findOpportunities>;
  campaignId?: string; // set once the proposal is turned into a campaign
}
export interface TeamMember { id: string; name: string; email: string; role: "owner" | "admin" | "operator" | "viewer" }

export interface DemoState {
  version: 3;
  createdAt: string;
  onboardingDone: boolean;
  business: { name: string; industry: string; city: string; objectives: string[]; brandVoice: string };
  customers: Customer[];
  orders: Order[];
  products: Product[];
  templates: MessageTemplate[];
  campaigns: Campaign[];
  deliveries: DeliveryRecord[];
  segments: Segment[];
  suppressed: string[];
  rules: SendingRules;
  automations: AutomationRule[];
  conversations: Conversation[];
  chat: ChatEntry[];
  audit: AuditEntry[];
  aiProvider: "demo" | "openai" | "anthropic";
  team: TeamMember[];
  seq: number;
}

export const ME = "Adriano (proprietário)";

const uid = (s: DemoState, p: string) => `${p}${(s.seq + 1).toString(36)}`;

export function workspaceContext(s: DemoState, stats: Map<string, CustomerStats>, now: Date): WorkspaceContext {
  return {
    businessName: s.business.name,
    customers: s.customers,
    stats,
    products: s.products,
    templates: s.templates,
    rules: s.rules,
    suppressed: new Set(s.suppressed),
    deliveries: s.deliveries,
    committedThisMonth: committedThisMonth(s, now),
    now,
  };
}

export function committedThisMonth(s: DemoState, now: Date): number {
  const month = now.toISOString().slice(0, 7);
  let total = 0;
  for (const c of s.campaigns) {
    if (["agendada", "em_andamento", "pausada"].includes(c.status)) total += c.estimatedCost;
    else if (c.status === "concluida" && (c.history.at(-1)?.at ?? "").startsWith(month)) total += c.actualCost ?? 0;
  }
  return Math.round(total * 100) / 100;
}

export function statsFor(s: DemoState, now: Date) {
  return computeStats(s.customers, s.orders, s.products, now);
}

function log(s: DemoState, action: string, detail?: string, actor = ME, at = new Date()): DemoState {
  return { ...s, audit: [{ at: at.toISOString(), actor, action, detail }, ...s.audit].slice(0, 400) };
}

// ───────────────────────── initial state ─────────────────────────
export function createInitialState(now: Date): DemoState {
  const data = generateDemoData(now);
  let s: DemoState = {
    version: 3,
    createdAt: now.toISOString(),
    onboardingDone: true,
    business: {
      name: DEMO_BUSINESS.name,
      industry: DEMO_BUSINESS.industry,
      city: DEMO_BUSINESS.city,
      objectives: ["Recuperar clientes inativos", "Aumentar a recorrência", "Divulgar o cardápio da semana"],
      brandVoice: "Próxima, acolhedora e direta. Trata o cliente pelo primeiro nome, sem exageros nem promessas de saúde. Emojis com moderação.",
    },
    ...data,
    campaigns: [],
    deliveries: [],
    segments: [],
    suppressed: data.customers.filter((c) => c.consent === "opt_out").map((c) => c.phone),
    rules: { ...DEFAULT_RULES },
    automations: DEFAULT_AUTOMATIONS.map((a) => ({ ...a })),
    conversations: [],
    chat: [],
    audit: [],
    aiProvider: "demo",
    team: [
      { id: "u1", name: "Adriano", email: "adriano@levaamesa.demo", role: "owner" },
      { id: "u2", name: "Júlia Martins", email: "julia@levaamesa.demo", role: "operator" },
      { id: "u3", name: "Marcos Pereira", email: "marcos@levaamesa.demo", role: "viewer" },
    ],
    seq: 0,
  };
  // Past campaigns (simulated) so the dashboard has history.
  const past: { objective: Campaign["objective"]; daysAgo: number; segId?: string; coupon?: string }[] = [
    { objective: "reativacao", daysAgo: 49, coupon: undefined },
    { objective: "cardapio_semana", daysAgo: 28 },
    { objective: "segunda_compra", daysAgo: 14, coupon: "SEGUNDA10" },
  ];
  for (const p of past) {
    const at = addDays(now, -p.daysAgo);
    const stats = statsFor(s, at);
    const ctx = workspaceContext(s, stats, at);
    const rule =
      p.objective === "reativacao" ? SYSTEM_SEGMENTS[0].rule
      : p.objective === "segunda_compra" ? SYSTEM_SEGMENTS[1].rule
      : { match: "all" as const, conditions: [{ field: "dias_sem_compra" as const, op: "lte" as const, value: 45 }] };
    const pr = assembleProposal({ objective: p.objective, rule, coupon: p.coupon, scheduledAt: at }, ctx);
    const id = uid(s, "cmp_");
    s = { ...s, seq: s.seq + 1 };
    let c = proposalToCampaign(pr, id, "agente", addDays(at, -1), true);
    c = { ...c, history: [{ at: addDays(at, -1).toISOString(), status: "aguardando_aprovacao", note: "Proposta criada pelo agente" }, { at: addDays(at, -1).toISOString(), status: "agendada", note: "Aprovada por Adriano" }] };
    s = { ...s, campaigns: [...s.campaigns, c] };
    s = executeSimulatedSend(s, id, at, stats);
  }
  // A few organic inbound messages (not tied to campaigns)
  const organic: [number, string, number][] = [
    [3, "Boa tarde! Vocês entregam no Campeche?", 0.15],
    [8, "Oi, quero cancelar meu pedido de amanhã, é possível?", 0.4],
    [15, "Meu pedido de ontem veio com um prato errado 😕", 0.08],
  ];
  for (const [idx, text, hoursAgoFrac] of organic) {
    const cust = s.customers.filter((c) => c.consent === "opt_in")[idx * 11];
    s = receiveMessage(s, cust.id, text, new Date(now.getTime() - hoursAgoFrac * 10 * 3_600_000), { escalate: /errado|cancelar/.test(text) });
  }
  // Older threads were already handled by the team: only the last 48h stay unread.
  const cutoff = now.getTime() - 48 * 3_600_000;
  s = { ...s, conversations: s.conversations.map((c) => (new Date(c.lastInboundAt ?? 0).getTime() < cutoff ? { ...c, unread: 0 } : c)) };
  s = { ...s, audit: [{ at: now.toISOString(), actor: "Sistema", action: "Workspace de demonstração criado", detail: "Dados 100% fictícios" }, ...s.audit] };
  return s;
}

// ───────────────────────── campaigns ─────────────────────────
export function addCampaignFromProposal(s: DemoState, pr: CampaignProposal, by: Campaign["createdBy"], now: Date, manuallyExcluded: string[] = [], name?: string): { state: DemoState; id: string } {
  const id = uid(s, "cmp_");
  const c = proposalToCampaign(pr, id, by, now, true, manuallyExcluded);
  let tpl = s.templates;
  if (pr.requiresNewTemplate) {
    // Draft a new template that will need Meta approval
    const t: MessageTemplate = {
      ...pr.template,
      id: `tpl_${id}`,
      name: `${pr.template.name.replace(/_v\d+$/, "")}_${id.slice(4)}`,
      status: "nao_enviado",
      body: pr.messageBody,
      variables: pr.variables,
    };
    tpl = [...tpl, t];
    c.templateId = t.id;
  }
  const state = log({ ...s, seq: s.seq + 1, templates: tpl, campaigns: [{ ...c, name: name ?? c.name }, ...s.campaigns] }, "Campanha criada", `${name ?? c.name} (${by === "agente" ? "proposta do agente" : by})`, by === "automacao" ? "Agente (automação)" : ME, now);
  return { state, id };
}

export function updateCampaign(s: DemoState, id: string, patch: Partial<Campaign>): DemoState {
  return { ...s, campaigns: s.campaigns.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

export function templateApproved(s: DemoState, c: Campaign): boolean {
  const t = s.templates.find((x) => x.id === c.templateId);
  return !!t && t.status === "aprovado" && !needsNewTemplate(c.messageBody, t);
}

export function applyCampaignAction(s: DemoState, id: string, action: CampaignAction, now: Date, note?: string): DemoState {
  const c = s.campaigns.find((x) => x.id === id);
  if (!c) return s;
  const next = transition(c, action, { templateApproved: templateApproved(s, c), emergencyStop: s.rules.emergencyStop, now, note });
  let st = updateCampaign(s, id, next);
  if (next.status === "aguardando_meta") {
    st = { ...st, templates: st.templates.map((t) => (t.id === c.templateId ? { ...t, status: "pendente" } : t)) };
  }
  if (action === "meta_aprovou") st = { ...st, templates: st.templates.map((t) => (t.id === c.templateId ? { ...t, status: "aprovado" } : t)) };
  const labels: Partial<Record<CampaignAction, string>> = {
    aprovar: "Campanha aprovada", rejeitar: "Campanha rejeitada", pausar: "Campanha pausada", retomar: "Campanha retomada",
    cancelar: "Campanha cancelada", meta_aprovou: "Modelo aprovado pela Meta (simulado)", meta_rejeitou: "Modelo rejeitado pela Meta (simulado)",
    enviar_para_aprovacao: "Enviada para aprovação",
  };
  return log(st, labels[action] ?? `Ação: ${action}`, c.name, action.startsWith("meta") ? "Meta (simulado)" : ME, now);
}

export function duplicate(s: DemoState, id: string, now: Date): DemoState {
  const c = s.campaigns.find((x) => x.id === id);
  if (!c) return s;
  const copy = duplicateCampaign(c, uid(s, "cmp_"), now);
  return log({ ...s, seq: s.seq + 1, campaigns: [copy, ...s.campaigns] }, "Campanha duplicada", c.name, ME, now);
}

/** Simulated send: eligibility re-checked at send time, idempotent, never touches Meta. */
export function executeSimulatedSend(s: DemoState, id: string, now: Date, statsIn?: Map<string, CustomerStats>): DemoState {
  const c = s.campaigns.find((x) => x.id === id);
  if (!c) return s;
  if (s.rules.emergencyStop) return log(s, "Envio bloqueado", "Parada de emergência ativa", "Sistema", now);
  const stats = statsIn ?? statsFor(s, now);
  const audience = evaluateSegment(c.segment, s.customers, stats);
  const elig = checkEligibility({ audience, rules: s.rules, suppressed: new Set(s.suppressed), deliveries: s.deliveries.filter((d) => d.campaignId !== id), manuallyExcluded: new Set(c.excludedCustomerIds), now });
  const existing = new Map(s.deliveries.filter((d) => d.campaignId === id).map((d) => [d.idempotencyKey, d]));
  const rate = META_RATES_BRL.marketing;
  const plan = planDeliveries(id, elig.eligible.map((x) => x.id), existing, rate, true);
  const cmap = new Map(s.customers.map((x) => [x.id, x]));
  const sim = simulateSend(id, c.objective, plan.toSend, cmap, stats, s.products, now);

  let st: DemoState = { ...s, deliveries: [...s.deliveries.filter((d) => !sim.deliveries.some((n) => n.idempotencyKey === d.idempotencyKey)), ...sim.deliveries], orders: [...s.orders, ...sim.orders] };
  // replies -> inbox; opt-outs -> suppression
  for (const r of sim.replies) {
    st = receiveMessage(st, r.customerId, r.text, new Date(r.at), { fromCampaign: c, campaignSentAt: sim.deliveries.find((d) => d.customerId === r.customerId)?.sentAt, stats });
  }
  const all = st.deliveries.filter((d) => d.campaignId === id);
  const attributed = attributeOrders(st.orders.filter((o) => o.attributedCampaignId === id), all);
  const revenue = st.orders.filter((o) => attributed.get(o.id) === id).reduce((a, o) => a + o.total, 0);
  const metrics = summarize(all, attributed.size, revenue);
  const delivered = all.filter((d) => d.status === "entregue" || d.status === "lida").length;
  const status = metrics.sent === 0 ? "falhou" : "concluida";
  st = updateCampaign(st, id, {
    status,
    metrics,
    audienceSize: all.length,
    actualCost: actualCost(delivered),
    history: [...c.history, { at: now.toISOString(), status: "em_andamento", note: "Envio simulado iniciado" }, { at: now.toISOString(), status, note: status === "concluida" ? `${metrics.delivered} entregues (simulado)` : "Nenhum cliente elegível no momento do envio" }],
  });
  return log(st, "Envio simulado concluído", `${c.name}: ${metrics.sent} mensagens simuladas, nenhuma enviada de verdade`, "Sistema", now);
}

// ───────────────────────── inbox ─────────────────────────
export function receiveMessage(s: DemoState, customerId: string, text: string, at: Date, opts: { fromCampaign?: Campaign; campaignSentAt?: string; escalate?: boolean; stats?: Map<string, CustomerStats> } = {}): DemoState {
  const cust = s.customers.find((c) => c.id === customerId);
  if (!cust) return s;
  let conv = s.conversations.find((c) => c.customerId === customerId);
  const msgs: ConvMessage[] = conv ? [...conv.messages] : [];
  if (opts.fromCampaign && opts.campaignSentAt) {
    msgs.push({ id: `m${msgs.length}_${customerId}_c`, dir: "out", by: "campanha", at: opts.campaignSentAt, text: renderMessage(opts.fromCampaign.messageBody, opts.fromCampaign.variables, cust, opts.stats?.get(customerId), { businessName: s.business.name, coupon: opts.fromCampaign.coupon, products: s.products }) });
  }
  msgs.push({ id: `m${msgs.length}_${customerId}`, dir: "in", by: "cliente", at: at.toISOString(), text });
  const optOut = isOptOut(text);
  if (optOut) {
    msgs.push({ id: `m${msgs.length}_${customerId}_s`, dir: "out", by: "agente", at: new Date(at.getTime() + 1000).toISOString(), text: "Pronto, você não receberá mais mensagens promocionais. Se mudar de ideia, é só responder VOLTAR. 💚" });
  }
  const base: Conversation = conv ?? { id: `conv_${customerId}`, customerId, messages: [], unread: 0, agentPaused: false, escalated: false };
  conv = {
    ...base,
    messages: msgs.sort((a, b) => a.at.localeCompare(b.at)),
    unread: base.unread + 1,
    lastInboundAt: at.toISOString(),
    escalated: base.escalated || !!opts.escalate,
    escalationReason: opts.escalate ? "Reclamação ou alteração de pedido — o agente não responde com confiança" : base.escalationReason,
  };
  let st: DemoState = { ...s, conversations: [conv, ...s.conversations.filter((c) => c.customerId !== customerId)] };
  if (optOut) {
    st = {
      ...st,
      suppressed: st.suppressed.includes(cust.phone) ? st.suppressed : [...st.suppressed, cust.phone],
      customers: st.customers.map((c) => (c.id === customerId ? { ...c, consent: "opt_out", optOutAt: at.toISOString().slice(0, 10) } : c)),
      deliveries: st.deliveries.map((d) => (d.customerId === customerId && d.respondedAt === at.toISOString() ? { ...d, optedOut: true } : d)),
    };
    st = log(st, "Opt-out registrado", `${cust.name} respondeu “${text}” — adicionado à lista de supressão`, "Agente", at);
  }
  return st;
}

export function sendReply(s: DemoState, convId: string, text: string, by: "humano" | "agente", now: Date): DemoState {
  return {
    ...s,
    conversations: s.conversations.map((c) =>
      c.id === convId ? { ...c, unread: 0, messages: [...c.messages, { id: `m${c.messages.length}_${c.customerId}_r${now.getTime()}`, dir: "out", by, at: now.toISOString(), text }] } : c,
    ),
  };
}

export function updateConversation(s: DemoState, convId: string, patch: Partial<Conversation>, auditMsg?: string, now = new Date()): DemoState {
  const st = { ...s, conversations: s.conversations.map((c) => (c.id === convId ? { ...c, ...patch } : c)) };
  return auditMsg ? log(st, auditMsg, s.customers.find((c) => c.id === s.conversations.find((x) => x.id === convId)?.customerId)?.name, ME, now) : st;
}

/** Suggested replies for the inbox (demo: deterministic intent rules; production: LLM with the same guardrails). */
export function suggestReplies(text: string, firstName: string, business: string): { text: string; confident: boolean }[] {
  const t = text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (/errado|reclam|atras|nao chegou|veio (frio|faltando)/.test(t)) return [{ text: `Oi, ${firstName}! Sinto muito pelo problema. Vou verificar seu pedido agora com a equipe e já te retorno.`, confident: false }];
  if (/cancel|alterar|mudar.*pedido/.test(t)) return [{ text: `Oi, ${firstName}! Consigo verificar isso pra você. Pode me confirmar o número do pedido?`, confident: false }];
  if (/entreg|bairro|frete|campeche|centro/.test(t)) return [{ text: `Oi, ${firstName}! Entregamos em toda a Grande Florianópolis. Me diga seu bairro que eu confirmo o frete e o dia de entrega.`, confident: true }];
  if (/cardapio|opcoes|menu|manda/.test(t)) return [{ text: `Claro, ${firstName}! O cardápio desta semana está aqui: [link do cardápio]. Quer que eu monte um kit com seus pratos favoritos?`, confident: true }];
  if (/cupom|desconto/.test(t)) return [{ text: `É só informar o cupom no campo “cupom” ao finalizar o pedido no site, ${firstName}. Se preferir, faço o pedido por aqui com você.`, confident: true }];
  if (/quero|pedir|reserv|repetir|kit/.test(t)) return [{ text: `Que ótimo, ${firstName}! Quantas refeições você quer e para qual dia de entrega?`, confident: true }, { text: `Perfeito! Posso repetir seu último pedido na ${business}?`, confident: true }];
  return [{ text: `Oi, ${firstName}! Obrigado pela mensagem. Como posso te ajudar?`, confident: true }];
}

// ───────────────────────── customers / import / segments ─────────────────────────
export function importCustomers(s: DemoState, valid: Customer[], updates: Customer[], now: Date): DemoState {
  const upd = new Map(updates.map((u) => [u.id, u]));
  const customers = [...s.customers.map((c) => upd.get(c.id) ?? c), ...valid];
  const suppressed = new Set(s.suppressed);
  for (const c of [...valid, ...updates]) if (c.consent === "opt_out") suppressed.add(c.phone);
  return log({ ...s, customers, suppressed: [...suppressed] }, "Importação de clientes", `${valid.length} novos, ${updates.length} atualizados`, ME, now);
}

export function setOptOut(s: DemoState, customerId: string, now: Date): DemoState {
  const c = s.customers.find((x) => x.id === customerId);
  if (!c) return s;
  return log(
    { ...s, customers: s.customers.map((x) => (x.id === customerId ? { ...x, consent: "opt_out", optOutAt: now.toISOString().slice(0, 10) } : x)), suppressed: [...new Set([...s.suppressed, c.phone])] },
    "Opt-out manual", c.name, ME, now,
  );
}

export function deleteCustomer(s: DemoState, customerId: string, now: Date): DemoState {
  const c = s.customers.find((x) => x.id === customerId);
  if (!c) return s;
  return log(
    {
      ...s,
      customers: s.customers.filter((x) => x.id !== customerId),
      orders: s.orders.filter((o) => o.customerId !== customerId),
      conversations: s.conversations.filter((x) => x.customerId !== customerId),
      deliveries: s.deliveries.filter((d) => d.customerId !== customerId),
      suppressed: [...s.suppressed.filter((p) => p !== c.phone), `sha256:${c.id}`],
    },
    "Exclusão de dados (LGPD)", `Cliente ${c.id} excluído; telefone mantido apenas como hash na supressão`, ME, now,
  );
}

export function saveSegment(s: DemoState, seg: Segment, now: Date): DemoState {
  const exists = s.segments.some((x) => x.id === seg.id);
  return log({ ...s, segments: exists ? s.segments.map((x) => (x.id === seg.id ? seg : x)) : [...s.segments, seg] }, exists ? "Segmento atualizado" : "Segmento criado", seg.name, ME, now);
}

// ───────────────────────── automation ─────────────────────────
export function runAutomationCycle(s: DemoState, now: Date): { state: DemoState; created: number; decisions: ReturnType<typeof runAutomations> } {
  const stats = statsFor(s, now);
  const ctx = workspaceContext(s, stats, now);
  const ops = findOpportunities(s.customers, stats, s.products, { rules: s.rules, suppressed: ctx.suppressed, deliveries: s.deliveries, now });
  const decisions = runAutomations({
    mode: s.rules.executionMode,
    rules: s.automations,
    sending: s.rules,
    opportunities: ops.map((o) => ({ objective: o.objective, eligibleSize: o.eligibleSize, estimatedCost: o.estimatedCost })),
    openCampaigns: s.campaigns.map((c) => ({ objective: c.objective, status: c.status, createdBy: c.createdBy })),
    remainingMonthlyBudget: s.rules.monthlyBudget - ctx.committedThisMonth,
    hasCartData: false,
    now,
  });
  let st = s;
  let created = 0;
  for (const d of decisions) {
    if (d.action === "ignorar") continue;
    const op = ops.find((o) => o.objective === d.objective)!;
    const pr = assembleProposal({ objective: d.objective, rule: op.rule, coupon: d.objective === "segunda_compra" ? "SEGUNDA10" : undefined }, workspaceContext(st, stats, now));
    const r = addCampaignFromProposal(st, pr, "automacao", now);
    st = r.state;
    if (d.action === "agendar_automaticamente" && !pr.requiresNewTemplate) {
      st = updateCampaign(st, r.id, { status: "agendada", history: [...st.campaigns.find((c) => c.id === r.id)!.history, { at: now.toISOString(), status: "agendada", note: "Agendada automaticamente (regra autorizada)" }] });
    }
    created++;
  }
  st = { ...st, automations: st.automations.map((a) => (decisions.some((d) => d.ruleId === a.id && d.action !== "ignorar") ? { ...a, lastRunAt: now.toISOString() } : a)) };
  return { state: log(st, "Análise automática executada", `${created} campanha(s) preparada(s) · modo ${s.rules.executionMode}`, "Agente", now), created, decisions };
}

export function setRules(s: DemoState, rules: SendingRules, now: Date, what: string): DemoState {
  return log({ ...s, rules }, "Regras alteradas", what, ME, now);
}

export function setAutomations(s: DemoState, automations: AutomationRule[], now: Date, what: string): DemoState {
  return log({ ...s, automations }, "Automação alterada", what, ME, now);
}

export function logAction(s: DemoState, action: string, detail?: string, now = new Date(), actor = ME): DemoState {
  return log(s, action, detail, actor, now);
}

// ───────────────────────── metrics ─────────────────────────
export function dashboardMetrics(s: DemoState, now: Date) {
  const done = s.campaigns.filter((c) => c.metrics);
  const sum = (f: (c: Campaign) => number) => done.reduce((a, c) => a + f(c), 0);
  const sent = sum((c) => c.metrics!.sent);
  const delivered = sum((c) => c.metrics!.delivered);
  const responded = sum((c) => c.metrics!.responded);
  const conversions = sum((c) => c.metrics!.conversions);
  const attributedRevenue = sum((c) => c.metrics!.attributedRevenue);
  const actual = sum((c) => c.actualCost ?? 0);
  const estimated = sum((c) => c.estimatedCost);
  // reactivated: customers who were inactive (30+ days) when a campaign reached them and then ordered (attributed)
  const attributedOrders = s.orders.filter((o) => o.attributedCampaignId);
  const reactivationIds = new Set(s.campaigns.filter((c) => c.objective === "reativacao").map((c) => c.id));
  const reactivated = new Set(attributedOrders.filter((o) => reactivationIds.has(o.attributedCampaignId!)).map((o) => o.customerId)).size;

  // weekly revenue (last 12 weeks): total vs attributed (simulated)
  const weeks: { label: string; total: number; attributed: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const end = addDays(now, -i * 7);
    const start = addDays(end, -7);
    const inWeek = s.orders.filter((o) => {
      const t = new Date(o.date + "T12:00:00Z").getTime();
      return t > start.getTime() && t <= end.getTime();
    });
    const d = end.toISOString().slice(5, 10).split("-");
    weeks.push({
      label: `${d[1]}/${d[0]}`,
      total: Math.round(inWeek.reduce((a, o) => a + o.total, 0)),
      attributed: Math.round(inWeek.filter((o) => o.attributedCampaignId).reduce((a, o) => a + o.total, 0)),
    });
  }
  return {
    attributedRevenue, reactivated, sent, delivered, responded, conversions,
    responseRate: delivered ? responded / delivered : 0,
    conversionRate: delivered ? conversions / delivered : 0,
    estimatedCost: estimated, actualCost: actual, weeks,
  };
}
