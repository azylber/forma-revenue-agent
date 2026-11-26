// Offline interpreter used in demo mode (no AI key connected). It produces the SAME structured intent
// an LLM would, and goes through the same zod validation and deterministic pipeline.
import type { LlmProvider } from "./provider";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const CATS: [RegExp, string][] = [
  [/frango/, "frango"], [/carne|bife|boi/, "carne"], [/peixe|salmao|tilapia/, "peixe"],
  [/vegetarian|vegan|sem carne/, "vegetariano"], [/massa|macarr|lasanha/, "massas"], [/sopa|caldo/, "sopas"],
];

const FOLLOW_UP_VERB = /^(e |entao |agora |ok,? |beleza,? |perfeito,? )?(muda|mude|altera|altere|troca|troque|ajusta|ajuste|coloca|coloque|aumenta|aumente|diminui|diminua|tira|tire|remove|remova|manda|mande|envia|envie|deixa|deixe|faz|faca|so para|somente|apenas|em vez|pode ser|melhor)\b/;

export function interpretOffline(message: string): Record<string, unknown> {
  // The orchestrator appends the proposal on screen as context; follow-ups adjust it instead of starting over.
  const marker = message.indexOf("[Proposta atual:");
  const hasProposal = marker >= 0;
  const t = norm(hasProposal ? message.slice(0, marker) : message).trim();
  if (/planej|minha semana|agenda da semana|plano da semana|o que (vai|esta) (sair|programado)/.test(t)) return { kind: "planejar_semana" };
  if (/como (esta|vai|foi)|desempenho|resultado|resumo|quanto (vendi|vendemos|faturei)|meus numeros|performance/.test(t) && !/prepar|cri(e|ar)|monte|campanha para/.test(t)) {
    return { kind: "resumo_desempenho" };
  }
  if (/oportunidade|o que (temos|tem|da) (pra|para) vender|o que voce sugere|o que fazer esta semana|como (posso )?vender mais/.test(t) && !/prepar|cri(e|ar)|monte/.test(t)) {
    return { kind: "listar_oportunidades" };
  }
  const categories = CATS.filter(([r]) => r.test(t)).map(([, c]) => c);
  let objective: string | undefined;
  if (/carrinho/.test(t)) objective = "carrinho_abandonado";
  else if (/segunda compra|clientes novos|novos clientes|primeira compra|compraram (so )?uma vez/.test(t)) objective = "segunda_compra";
  else if (/vip|melhores clientes|alto valor|mais gast|clientes fieis|especiais/.test(t)) objective = "vip";
  else if (/recuper|reativ|nao compra|sem comprar|sumiram|inativ|voltar a comprar|parados|sentimos (sua|a sua) falta/.test(t)) objective = "reativacao";
  else if (/cardapio|menu|novo prato|novos pratos|lancamento|novidade/.test(t)) objective = "cardapio_semana";
  else if (categories.length || /recomend|sugest/.test(t)) objective = "recomendacao";
  else if (/campanha|promoc|mensagem|divulg/.test(t)) objective = "auto"; // let the system pick the best opportunity

  const followUp = hasProposal && (FOLLOW_UP_VERB.test(t) || !objective || objective === "auto") && !/\b(nova|outra) (campanha|promoc)/.test(t);
  if (followUp) {
    const adj: Record<string, unknown> = { kind: "ajustar_proposta" };
    const pct = /(\d{1,2})\s*%/.exec(t);
    if (pct) adj.discountPercent = Number(pct[1]);
    const sch = scheduleOf(t);
    if (Object.keys(sch).length) adj.schedule = sch;
    const cp = /cupom\s+([a-z0-9]{3,15})/.exec(t);
    if (cp) adj.coupon = cp[1].toUpperCase();
    const aud: Record<string, unknown> = {};
    const dd = /(\d{1,3})\s*dias/.exec(t);
    if (dd) aud.inactiveDaysMin = Number(dd[1]);
    const cats = CATS.filter(([r]) => r.test(t)).map(([, c]) => c);
    if (cats.length) aud.categories = cats;
    if (Object.keys(aud).length) adj.audience = aud;
    if (Object.keys(adj).length > 1) return adj;
    return { kind: "esclarecer", question: "O que você quer mudar na proposta? Por exemplo: o desconto, o dia de envio ou o público." };
  }

  if (!objective) {
    return { kind: "esclarecer", question: "Qual é o objetivo? Por exemplo: recuperar clientes inativos, divulgar o cardápio ou incentivar a segunda compra." };
  }

  const audience: Record<string, unknown> = {};
  const days = /(\d{1,3})\s*dias/.exec(t);
  if (days && objective === "reativacao") audience.inactiveDaysMin = Number(days[1]);
  const months = /(\d{1,2})\s*mes(es)?/.exec(t);
  if (months && objective === "reativacao") audience.inactiveDaysMin = Number(months[1]) * 30;
  if (categories.length) audience.categories = categories;
  if (objective === "vip") audience.highValueOnly = true;

  const schedule = scheduleOf(t);

  const out: Record<string, unknown> = { kind: "propor_campanha", objective, audience };
  if (Object.keys(schedule).length) out.schedule = schedule;
  const coupon = /cupom\s+([a-z0-9]{3,15})/.exec(t);
  if (coupon) out.coupon = coupon[1].toUpperCase();
  const pct = /(\d{1,2})\s*%/.exec(t);
  if (pct) out.discountPercent = Number(pct[1]);
  return out;
}

function scheduleOf(t: string): Record<string, number> {
  const schedule: Record<string, number> = {};
  const wd = WEEKDAYS.findIndex((w) => new RegExp(`\\b${w}`).test(t));
  if (wd >= 0) schedule.weekday = wd;
  if (/\bamanha\b/.test(t)) schedule.relativeDays = 1;
  if (/\bhoje\b/.test(t)) schedule.relativeDays = 0;
  const hour = /\b(?:as|às)?\s*(\d{1,2})(?:h|:(\d{2}))\b/.exec(t);
  if (hour && Number(hour[1]) <= 23) {
    schedule.hour = Number(hour[1]);
    if (hour[2]) schedule.minute = Number(hour[2]);
  }
  return schedule;
}

export class DemoProvider implements LlmProvider {
  readonly name = "demo" as const;
  readonly model = "interpretador-local";
  async interpret(_system: string, user: string) {
    const json = JSON.stringify(interpretOffline(user));
    return { json, usage: { provider: this.name, model: this.model, inputTokens: 0, outputTokens: 0 } };
  }
}

/** Local parser for automation sentences, e.g. "Toda segunda-feira às 10h, preparar uma campanha para
 *  clientes que não compram há mais de 30 dias". With an AI provider the same fields come from the model
 *  and go through the same validation before anything is saved. */
export function parseAutomationText(text: string): {
  weekday?: number; hour?: number; minute?: number; objective?: string; segmentId?: string; inactiveDays?: number; discountPercent?: number; automatic?: boolean; understood: string[];
} {
  const t = norm(text);
  const out: ReturnType<typeof parseAutomationText> = { understood: [] };
  const wd = /(?:tod[ao]s?|toda|todo|as|aos|nas|na|no|de|cada)\s+(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?(?:-feira)?/.exec(t) ?? /^(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:-feira)?\b/.exec(t);
  if (wd) { out.weekday = WEEKDAYS.indexOf(wd[1]); out.understood.push("dia da semana"); }
  const hr = /\b(\d{1,2})(?:h|:(\d{2}))(\d{2})?\b/.exec(t);
  if (hr && Number(hr[1]) <= 23) { out.hour = Number(hr[1]); out.minute = Number(hr[2] ?? hr[3] ?? 0); out.understood.push("horário"); }
  const days = /(\d{1,3})\s*dias/.exec(t);
  if (days) out.inactiveDays = Number(days[1]);
  const pct = /(\d{1,2})\s*%/.exec(t);
  if (pct) { out.discountPercent = Number(pct[1]); out.understood.push("desconto"); }
  const body = wd ? t.replace(wd[0], " ") : t;
  if (/vip|melhores clientes|mais gast|alto valor/.test(body)) { out.objective = "vip"; out.segmentId = "seg_vip"; }
  else if (/recorrent|fieis|frequentes/.test(body)) { out.objective = /cardapio|menu|novidade/.test(body) ? "cardapio_semana" : "cardapio_semana"; out.segmentId = "seg_recorrentes"; }
  else if (/risco|abandon/.test(body)) { out.objective = "reativacao"; out.segmentId = "seg_risco"; }
  else if (/uma (unica )?vez|segunda compra|primeira compra/.test(body)) { out.objective = "segunda_compra"; out.segmentId = "seg_uma_compra"; }
  else if (/novos clientes|clientes novos/.test(body)) { out.objective = "segunda_compra"; out.segmentId = "seg_novos"; }
  else if (/nao compra|inativ|sem comprar|sumiram|reativ|recuper/.test(body)) { out.objective = "reativacao"; out.segmentId = "seg_inativos_30"; }
  else if (/prefer|recomend|historico/.test(body)) { out.objective = "recomendacao"; out.segmentId = "seg_preferencias"; }
  else if (/cardapio|menu|novidade/.test(body)) { out.objective = "cardapio_semana"; out.segmentId = "seg_recorrentes"; }
  if (out.segmentId) out.understood.push("público");
  if (/automaticamente|sem (minha )?aprovacao|enviar sozinho/.test(t)) out.automatic = true;
  return out;
}
