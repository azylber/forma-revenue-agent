// Copiloto do dono (Revenue Agent): lógica determinística, sem IA.
// O dono conversa com o agente pelo WhatsApp pessoal: escolhe o que quer receber, pergunta quanto vendeu
// e aprova campanhas com botões. Aqui ficam o entendimento dos comandos, os períodos, os números e os textos.
import { brl } from "./costs";

export type Digest = "cada_pedido" | "diario" | "semanal" | "alertas" | "nenhum";
export type Period = "hoje" | "ontem" | "semana" | "semana_passada" | "mes";
export type Decision = "aprovar" | "pular";

export type OwnerCommand =
  | { type: "decision"; decision: Decision; campaignId: string }
  | { type: "view"; campaignId: string }
  | { type: "approve_only" } // "aprovar" sem dizer qual: só vale quando há exatamente uma pendente
  | { type: "digest"; digest: Digest }
  | { type: "sales"; period: Period }
  | { type: "pending" }
  | { type: "help" };

export const DIGEST_LABEL: Record<Digest, string> = {
  cada_pedido: "cada pedido",
  diario: "resumo do dia (às 20h)",
  semanal: "resumo da semana (segunda, às 20h)",
  alertas: "só alertas",
  nenhum: "nada (resumos desligados)",
};

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim();

/** Entende o que o dono mandou. Botões chegam com um `payload` (ex.: "aprovar:<id>"); texto livre vira um comando ou ajuda. */
export function parseOwnerCommand(text: string, payload?: string): OwnerCommand {
  const p = payload?.match(new RegExp(`^(aprovar|pular|ver):(${UUID})$`, "i"));
  if (p) {
    const id = p[2].toLowerCase();
    return p[1].toLowerCase() === "ver" ? { type: "view", campaignId: id } : { type: "decision", decision: p[1].toLowerCase() as Decision, campaignId: id };
  }
  const n = norm(text);
  if (!n) return { type: "help" };
  // preferências
  if (/\b(cada|todo|todos os) pedidos?\b|\bpedido a pedido\b/.test(n)) return { type: "digest", digest: "cada_pedido" };
  if (/\bso (os )?alertas?\b|\bapenas alertas?\b|\bso quando\b/.test(n)) return { type: "digest", digest: "alertas" };
  if (/\b(resumo )?(semanal|da semana|por semana|toda segunda)\b/.test(n) && /\b(resumo|quero|so|manda|receber|semanal)\b/.test(n) && !/\bquanto\b/.test(n)) return { type: "digest", digest: "semanal" };
  if (/\b(resumo )?(diario|do dia|da noite|todo dia|por dia|fim do dia)\b/.test(n) && !/\bquanto\b/.test(n)) return { type: "digest", digest: "diario" };
  if (/\b(desliga|desligar|parar|pare|para|pausa|pausar|nao quero|chega)\b.*\b(resumo|resumos|aviso|avisos|mensagens?)\b|^(parar|pare|desligar|pausar|chega)$/.test(n)) return { type: "digest", digest: "nenhum" };
  // vendas
  if (/\b(quanto|vendas?|vendi|vendemos|faturamento|faturei|faturou|pedidos?|resultado)\b/.test(n)) {
    if (/\bontem\b/.test(n)) return { type: "sales", period: "ontem" };
    if (/\bsemana passada\b|\bultima semana\b/.test(n)) return { type: "sales", period: "semana_passada" };
    if (/\b(semana|7 dias)\b/.test(n)) return { type: "sales", period: "semana" };
    if (/\bmes\b/.test(n)) return { type: "sales", period: "mes" };
    return { type: "sales", period: "hoje" };
  }
  if (/^(aprovar|aprova|aprovado|pode mandar|pode enviar|manda|ok aprovar)$/.test(n)) return { type: "approve_only" };
  if (/\b(pendente|pendentes|campanhas?|aprovar|aprovacao|aprovacoes)\b/.test(n)) return { type: "pending" };
  return { type: "help" };
}

// ───────── períodos (horário de Brasília, UTC−3, sem horário de verão desde 2019) ─────────
const OFFSET_MS = 3 * 3_600_000;
/** Data local (AAAA-MM-DD) em Brasília. */
export function localDate(now: Date): string {
  return new Date(now.getTime() - OFFSET_MS).toISOString().slice(0, 10);
}
const startOfLocalDay = (ymd: string) => new Date(Date.parse(`${ymd}T00:00:00Z`) + OFFSET_MS);
const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** 0 = domingo … 6 = sábado, no horário local. */
export const localWeekday = (now: Date) => new Date(now.getTime() - OFFSET_MS).getUTCDay();

export interface Range { from: Date; to: Date; label: string }
/** Intervalo [from, to) de cada período. A semana começa na segunda. */
export function periodRange(period: Period, now: Date): Range {
  const today = localDate(now);
  const wd = localWeekday(now);
  const monday = addDays(today, -((wd + 6) % 7));
  switch (period) {
    case "hoje": return { from: startOfLocalDay(today), to: now, label: "Hoje" };
    case "ontem": return { from: startOfLocalDay(addDays(today, -1)), to: startOfLocalDay(today), label: "Ontem" };
    case "semana": return { from: startOfLocalDay(monday), to: now, label: "Esta semana" };
    case "semana_passada": return { from: startOfLocalDay(addDays(monday, -7)), to: startOfLocalDay(monday), label: "Semana passada" };
    case "mes": return { from: startOfLocalDay(`${today.slice(0, 7)}-01`), to: now, label: "Este mês" };
  }
}

// ───────── números ─────────
export interface OrderLite { orderedAt: string; total: number }
export interface Sales { orders: number; revenue: number; ticket: number }
export function sales(orders: OrderLite[], from: Date, to: Date): Sales {
  let n = 0, revenue = 0;
  for (const o of orders) {
    const t = Date.parse(o.orderedAt);
    if (t >= from.getTime() && t < to.getTime()) { n++; revenue += o.total; }
  }
  return { orders: n, revenue: Math.round(revenue * 100) / 100, ticket: n ? Math.round((revenue / n) * 100) / 100 : 0 };
}
const pct = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 100) : null);
const signed = (p: number) => `${p > 0 ? "+" : ""}${p}%`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Resposta a "quanto vendi …": compara com o período equivalente anterior quando há base. */
export function salesReply(period: Period, orders: OrderLite[], now: Date, lastOrderAt?: string): string {
  const r = periodRange(period, now);
  const s = sales(orders, r.from, r.to);
  const span = r.to.getTime() - r.from.getTime();
  const prevFrom = period === "mes" ? new Date(Date.parse(`${addMonths(localDate(now), -1)}T00:00:00Z`) + OFFSET_MS) : new Date(r.from.getTime() - 7 * 86_400_000);
  const prevTo = new Date(prevFrom.getTime() + span);
  const p = sales(orders, prevFrom, prevTo);
  const cmpLabel = period === "hoje" || period === "ontem" ? "mesmo dia da semana passada" : period === "mes" ? "mesmo ponto do mês passado" : "semana anterior";
  const lines = [`*${r.label}*: ${plural(s.orders, "pedido", "pedidos")} · ${brl(s.revenue)}`];
  if (s.orders) lines.push(`Ticket médio: ${brl(s.ticket)}`);
  const d = pct(s.revenue, p.revenue);
  if (d !== null && p.orders >= 3) lines.push(`${signed(d)} vs ${cmpLabel} (${brl(p.revenue)})`);
  lines.push(...freshness(lastOrderAt, now));
  return lines.join("\n");
}
function addMonths(ymd: string, n: number): string {
  const [y, m] = ymd.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

/** Os pedidos chegam pelos relatórios importados; avisa quando os dados estão atrasados. */
export function freshness(lastOrderAt: string | undefined, now: Date): string[] {
  if (!lastOrderAt) return ["_Ainda não tenho pedidos importados. Me manda o relatório do seu sistema de vendas._"];
  const days = Math.floor((now.getTime() - Date.parse(lastOrderAt)) / 86_400_000);
  if (days >= 2) return [`_Último pedido que tenho é de ${days} dias atrás. Me manda o relatório mais recente pra eu atualizar._`];
  return [];
}

/** Resumo do dia (às 20h): hoje vs mesmo dia da semana passada. */
export function dailyDigest(orders: OrderLite[], now: Date, ownerName?: string | null, lastOrderAt?: string, pending = 0): string {
  const today = periodRange("hoje", now);
  const s = sales(orders, today.from, today.to);
  const p = sales(orders, new Date(today.from.getTime() - 7 * 86_400_000), new Date(today.to.getTime() - 7 * 86_400_000));
  const lines = [`${ownerName ? `Oi, ${ownerName}! ` : ""}Resumo de hoje 📊`, `${plural(s.orders, "pedido", "pedidos")} · ${brl(s.revenue)}${s.orders ? ` · ticket ${brl(s.ticket)}` : ""}`];
  const d = pct(s.revenue, p.revenue);
  if (d !== null && p.orders >= 3) lines.push(`${signed(d)} vs mesmo dia da semana passada`);
  if (pending) lines.push(`\n${plural(pending, "campanha esperando", "campanhas esperando")} sua aprovação. Responda *pendentes* pra ver.`);
  lines.push(...freshness(lastOrderAt, now));
  return lines.join("\n");
}

/** Resumo da semana (segunda): semana passada vs a anterior, melhor dia. */
export function weeklyDigest(orders: OrderLite[], now: Date, ownerName?: string | null, lastOrderAt?: string): string {
  const w = periodRange("semana_passada", now);
  const s = sales(orders, w.from, w.to);
  const p = sales(orders, new Date(w.from.getTime() - 7 * 86_400_000), w.from);
  const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  let best = { day: -1, revenue: 0 };
  for (let i = 0; i < 7; i++) {
    const f = new Date(w.from.getTime() + i * 86_400_000);
    const r = sales(orders, f, new Date(f.getTime() + 86_400_000)).revenue;
    if (r > best.revenue) best = { day: (1 + i) % 7, revenue: r };
  }
  const lines = [`${ownerName ? `Oi, ${ownerName}! ` : ""}Resumo da semana passada 📈`, `${plural(s.orders, "pedido", "pedidos")} · ${brl(s.revenue)}${s.orders ? ` · ticket ${brl(s.ticket)}` : ""}`];
  const d = pct(s.revenue, p.revenue);
  if (d !== null && p.orders >= 3) lines.push(`${signed(d)} vs semana anterior (${brl(p.revenue)})`);
  if (best.day >= 0) lines.push(`Melhor dia: ${DAYS[best.day]} (${brl(best.revenue)})`);
  lines.push(...freshness(lastOrderAt, now));
  return lines.join("\n");
}

/**
 * Alertas: só quando há algo a fazer. Hoje bem abaixo da média do mesmo dia da semana (4 semanas), com base
 * suficiente, e campanhas paradas esperando aprovação.
 */
export function alerts(orders: OrderLite[], now: Date, pending: number): string[] {
  const out: string[] = [];
  const today = periodRange("hoje", now);
  const s = sales(orders, today.from, today.to);
  const past = [1, 2, 3, 4].map((k) => sales(orders, new Date(today.from.getTime() - k * 7 * 86_400_000), new Date(today.to.getTime() - k * 7 * 86_400_000)));
  const withData = past.filter((x) => x.orders > 0);
  if (withData.length >= 3) {
    const avg = withData.reduce((n, x) => n + x.revenue, 0) / withData.length;
    const d = pct(s.revenue, avg);
    if (d !== null && d <= -30 && avg >= 100) out.push(`⚠️ Hoje está ${Math.abs(d)}% abaixo do normal pra este dia (${brl(s.revenue)} vs média de ${brl(avg)}).`);
  }
  if (pending) out.push(`🕒 ${plural(pending, "campanha esperando", "campanhas esperando")} sua aprovação. Responda *pendentes* pra ver.`);
  return out;
}

// ───────── aprovação ─────────
export interface PendingCampaign { id: string; name: string; message: string; coupon?: string | null; scheduledAt?: string | null; estimatedCost?: number | null; audience?: number | null }
export interface Button { id: string; title: string } // título até 20 caracteres (regra da Meta)

export function approvalRequest(c: PendingCampaign): { body: string; buttons: Button[] } {
  const when = c.scheduledAt ? new Date(Date.parse(c.scheduledAt) - OFFSET_MS).toISOString().replace(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d).*/, "$3/$2 às $4:$5") : null;
  const lines = [`*Campanha pra aprovar:* ${c.name}`];
  if (c.audience) lines.push(`Para: ${plural(c.audience, "cliente", "clientes")}`);
  if (when) lines.push(`Quando: ${when}`);
  if (c.coupon) lines.push(`Cupom: ${c.coupon}`);
  if (c.estimatedCost) lines.push(`Custo estimado: ${brl(c.estimatedCost)}`);
  return {
    body: lines.join("\n").slice(0, 1024),
    buttons: [{ id: `aprovar:${c.id}`, title: "Aprovar" }, { id: `ver:${c.id}`, title: "Ver mensagem" }, { id: `pular:${c.id}`, title: "Pular" }],
  };
}

export function viewMessage(c: PendingCampaign): { body: string; buttons: Button[] } {
  return {
    body: `*${c.name}*\n\n${c.message}`.slice(0, 1024),
    buttons: [{ id: `aprovar:${c.id}`, title: "Aprovar" }, { id: `pular:${c.id}`, title: "Pular" }],
  };
}

export function decisionReply(name: string, decision: Decision, result: { ok: boolean; reason?: string; status?: string }): string {
  if (result.ok) {
    if (decision === "pular") return `Ok, deixei *${name}* de lado (voltou pra rascunho no painel).`;
    return result.status === "aguardando_meta"
      ? `Aprovada ✅ *${name}*. A mensagem ainda precisa ser aprovada pela Meta; sai assim que liberar.`
      : `Aprovada ✅ *${name}*. Vai sair no horário programado.`;
  }
  switch (result.reason) {
    case "already_decided": return `*${name}* já foi decidida antes (está "${result.status ?? "fora da fila"}").`;
    case "real_sending_off": return `Não consegui aprovar *${name}*: o envio real ainda está desligado neste espaço. A Forma libera isso com você antes do primeiro disparo.`;
    case "not_found": return "Não achei essa campanha. Ela pode ter sido apagada no painel.";
    default: return "Não consegui registrar sua decisão. Tenta pelo painel, por favor.";
  }
}

export function helpText(digest: Digest, ownerName?: string | null): string {
  return [
    `${ownerName ? `Oi, ${ownerName}! ` : ""}Sou o copiloto da Forma 👋`,
    `Hoje você recebe: *${DIGEST_LABEL[digest]}*.`,
    "",
    "Você pode me mandar:",
    "• *quanto vendi hoje* (ou ontem, essa semana, semana passada, esse mês)",
    "• *pendentes* — campanhas esperando sua aprovação",
    "• *resumo diário*, *resumo semanal*, *só alertas* ou *parar resumos*",
  ].join("\n");
}

export function digestChanged(d: Digest): string {
  if (d === "cada_pedido") return "Combinado: vou te avisar a cada pedido assim que os pedidos chegarem aqui em tempo real. Até lá, mando o resumo do dia às 20h.";
  if (d === "nenhum") return "Ok, desliguei os resumos. Campanhas pra aprovar continuam chegando. Pra voltar, manda *resumo diário*.";
  return `Combinado: a partir de agora você recebe *${DIGEST_LABEL[d]}*.`;
}

/** O que mandar na rodada diária (cron às 20h de Brasília). `cada_pedido` usa o diário até os pedidos chegarem em tempo real. */
export function dueDigest(digest: Digest, now: Date, last: { daily?: string | null; weekly?: string | null }): "diario" | "semanal" | "alertas" | null {
  const today = localDate(now);
  if (digest === "nenhum") return null;
  if (digest === "semanal") return localWeekday(now) === 1 && last.weekly !== today ? "semanal" : null;
  if (last.daily === today) return null;
  return digest === "alertas" ? "alertas" : "diario";
}

/** Texto curto para o modelo de utilidade (fora da janela de 24h): uma linha, sem quebras. */
export function noticeLine(text: string): string {
  return text.replace(/[*_]/g, "").replace(/\s*\n+\s*/g, " · ").replace(/\s{2,}/g, " ").trim().slice(0, 900);
}
