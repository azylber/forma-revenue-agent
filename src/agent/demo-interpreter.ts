// Offline interpreter used in demo mode (no AI key connected). It produces the SAME structured intent
// an LLM would, and goes through the same zod validation and deterministic pipeline.
import type { LlmProvider } from "./provider";

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const CATS: [RegExp, string][] = [
  [/frango/, "frango"], [/carne|bife|boi/, "carne"], [/peixe|salmao|tilapia/, "peixe"],
  [/vegetarian|vegan|sem carne/, "vegetariano"], [/massa|macarr|lasanha/, "massas"], [/sopa|caldo/, "sopas"],
];

export function interpretOffline(message: string): Record<string, unknown> {
  const t = norm(message);
  if (/oportunidade|o que (temos|tem|da) (pra|para) vender|o que voce sugere|o que fazer esta semana|como (posso )?vender mais/.test(t) && !/prepar|cri(e|ar)|monte/.test(t)) {
    return { kind: "listar_oportunidades" };
  }
  const categories = CATS.filter(([r]) => r.test(t)).map(([, c]) => c);
  let objective: string | undefined;
  if (/carrinho/.test(t)) objective = "carrinho_abandonado";
  else if (/segunda compra|clientes novos|novos clientes|primeira compra|compraram (so )?uma vez/.test(t)) objective = "segunda_compra";
  else if (/vip|melhores clientes|alto valor|mais gast|clientes fieis|especiais/.test(t)) objective = "vip";
  else if (/recuper|reativ|nao compram|sem comprar|sumiram|inativ|voltar a comprar|parados/.test(t)) objective = "reativacao";
  else if (/cardapio|menu|novo prato|novos pratos|lancamento|novidade/.test(t)) objective = "cardapio_semana";
  else if (categories.length || /recomend|sugest/.test(t)) objective = "recomendacao";
  else if (/campanha|promoc|mensagem|divulg/.test(t)) objective = "auto"; // let the system pick the best opportunity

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

  const out: Record<string, unknown> = { kind: "propor_campanha", objective, audience };
  if (Object.keys(schedule).length) out.schedule = schedule;
  const coupon = /cupom\s+([a-z0-9]{3,15})/.exec(t);
  if (coupon) out.coupon = coupon[1].toUpperCase();
  const pct = /(\d{1,2})\s*%/.exec(t);
  if (pct) out.discountPercent = Number(pct[1]);
  return out;
}

export class DemoProvider implements LlmProvider {
  readonly name = "demo" as const;
  readonly model = "interpretador-local";
  async interpret(_system: string, user: string) {
    const json = JSON.stringify(interpretOffline(user));
    return { json, usage: { provider: this.name, model: this.model, inputTokens: 0, outputTokens: 0 } };
  }
}
