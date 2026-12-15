// Catálogo de modelos (fluxos) da Forma. Um modelo é uma receita pronta: o que o agente faz, passo a passo, e
// quais dados da empresa ele precisa. Aplicar um modelo numa empresa guarda SÓ esses dados (workspace_flows),
// sempre ligados àquela empresa. Novos modelos entram aqui, com versão; empresas guardam a versão que usam.
import type { MenuItem } from "./wa-order";

export type ParamType = "text" | "textarea" | "number" | "url" | "choices" | "faq" | "menu";
export interface TemplateParam {
  key: string;
  label: string;
  type: ParamType;
  help?: string;
  placeholder?: string;
  required?: boolean;
  max?: number;
  options?: { value: string; label: string }[];
  default?: unknown;
}
export interface FlowTemplate {
  id: string;
  version: number;
  name: string;
  /** Agente que executa o modelo (precisa estar ativo na empresa). */
  agent: "sales" | "revenue" | "rights" | "contract-intelligence";
  persona: string;
  summary: string;
  steps: { title: string; detail: string }[];
  params: TemplateParam[];
  availability: "live" | "soon";
  /** O que falta depois de aplicar (mostrado na confirmação). */
  next?: string;
}

export const PAYMENT_OPTIONS = [
  { value: "pix", label: "Pix (a equipe manda a chave)" },
  { value: "cartao_entrega", label: "Cartão na entrega (maquininha)" },
  { value: "dinheiro_entrega", label: "Dinheiro na entrega" },
  { value: "link", label: "Link de pagamento" },
  { value: "outro", label: "Outra forma (cliente explica)" },
];

export const TEMPLATES: FlowTemplate[] = [
  {
    id: "atendente-whatsapp", version: 1, name: "Atendente de pedidos no WhatsApp", agent: "sales", persona: "Leo", availability: "live",
    summary: "Responde clientes no WhatsApp oficial da empresa, monta o pedido com os preços do cardápio, pergunta a forma de pagamento e passa para a equipe fechar.",
    steps: [
      { title: "Cliente escreve no WhatsApp", detail: "No número oficial da empresa (conectado em Sales → WhatsApp)." },
      { title: "Agente responde", detail: "Só com as informações deste modelo e o cardápio. Se não souber, pede desculpas e oferece uma pessoa." },
      { title: "Monta o pedido", detail: "Preços e subtotal calculados pelo sistema a partir do cardápio, nunca pela IA." },
      { title: "Fecha os dados", detail: "Nome, endereço e forma de pagamento escolhida." },
      { title: "Passa para a equipe", detail: "A conversa vai para o painel e quem atende recebe o aviso." },
    ],
    params: [
      { key: "businessName", label: "Nome da empresa", type: "text", required: true, max: 80, placeholder: "Ex.: Leve à Mesa" },
      { key: "about", label: "O que a empresa vende (1–3 frases)", type: "textarea", required: true, max: 600, placeholder: "Ex.: Refeições congeladas de 400 g, sem conservantes, entregues no Rio." },
      { key: "payments", label: "Formas de pagamento aceitas", type: "choices", required: true, options: PAYMENT_OPTIONS, default: ["pix", "cartao_entrega"] },
      { key: "delivery", label: "Entrega: áreas, prazos e taxas", type: "textarea", required: true, max: 1200, placeholder: "Ex.: Entregamos no Rio e em Niterói, em até 2 dias úteis. Taxa conforme o CEP." },
      { key: "freeDeliveryFrom", label: "Entrega grátis a partir de (R$)", type: "number", help: "Deixe vazio se não houver.", default: null },
      { key: "hours", label: "Horário de atendimento", type: "text", max: 160, placeholder: "Ex.: Segunda a sexta, 9h às 18h" },
      { key: "humanWhatsapp", label: "WhatsApp principal da empresa (atendimento humano)", type: "text", max: 30, placeholder: "Ex.: (21) 96875-7990", help: "Pedido fechado ou cliente pedindo uma pessoa: o agente manda um botão que abre a conversa com esse número, com o resumo já escrito." },
      { key: "menu", label: "Cardápio (se a empresa não tiver catálogo sincronizado)", type: "menu", max: 20000,
        help: "Um item por linha: Nome | preço | etiquetas. Ex.: Sopa detox | 20,00 | vegano, sem glúten" },
      { key: "faqs", label: "Perguntas frequentes", type: "faq", max: 30, help: "Pergunta e resposta, como a empresa responderia." },
      { key: "teamNote", label: "Regras extras para o agente", type: "textarea", max: 2000, placeholder: "Ex.: Não prometer entrega no mesmo dia." },
    ],
    next: "Depois: conectar o número em Sales → WhatsApp, colocar no modo Teste com o seu celular e conversar antes de ligar para todos.",
  },
  {
    id: "avaliacao-google", version: 1, name: "Pedido de avaliação no Google", agent: "sales", persona: "Leo", availability: "soon",
    summary: "Alguns dias depois do pedido, pede a todos os clientes (sem filtro e sem brinde, regra do Google) uma avaliação no Google.",
    steps: [
      { title: "Pedido entregue", detail: "A partir do pedido fechado no WhatsApp." },
      { title: "Espera alguns dias", detail: "O tempo que a empresa escolher." },
      { title: "Convite para avaliar", detail: "Mesmo texto para todos os clientes, com o link do Google." },
      { title: "Reclamação vai para a equipe", detail: "Sem esconder o link de ninguém." },
    ],
    params: [], next: "Em construção.",
  },
  {
    id: "reativacao-clientes", version: 1, name: "Reativação de clientes parados", agent: "revenue", persona: "Vera", availability: "soon",
    summary: "Encontra quem parou de comprar e prepara campanhas de volta, que só saem com a aprovação do dono.",
    steps: [
      { title: "Base de clientes", detail: "Planilha ou relatório do sistema de vendas." },
      { title: "Quem sumiu", detail: "Clientes sem comprar há X dias." },
      { title: "Campanha para aprovar", detail: "Texto e lista para o dono aprovar." },
      { title: "Envio e resultado", detail: "Só depois do ok; respostas medidas." },
    ],
    params: [], next: "Em construção.",
  },
  {
    id: "monitoramento-fotos", version: 1, name: "Monitoramento de cópias de fotos", agent: "rights", persona: "Ivo", availability: "soon",
    summary: "Procura cópias das fotos da marca na internet toda semana e prepara notificações que só saem com aprovação.",
    steps: [
      { title: "Catálogo da marca", detail: "Fotos e produtos." },
      { title: "Busca semanal", detail: "Com limite de custo mensal." },
      { title: "Revisão humana", detail: "Nada é enviado sem aprovação." },
    ],
    params: [], next: "Em construção.",
  },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);

export type Params = Record<string, unknown>;
export interface Faq { q: string; a: string }

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Confere e limpa os dados antes de salvar. Nunca aceita chaves que o modelo não declara. */
export function validateParams(t: FlowTemplate, input: Params): { ok: boolean; errors: Record<string, string>; clean: Params } {
  const errors: Record<string, string> = {};
  const clean: Params = {};
  for (const p of t.params) {
    const v = input?.[p.key];
    if (p.type === "text" || p.type === "textarea" || p.type === "url" || p.type === "menu") {
      const s = str(v);
      if (p.required && !s) { errors[p.key] = "Obrigatório"; continue; }
      if (p.max && s.length > p.max) { errors[p.key] = `Até ${p.max} caracteres`; continue; }
      if (p.type === "url" && s && !/^https:\/\/\S+$/.test(s)) { errors[p.key] = "Use um link que começa com https://"; continue; }
      if (p.type === "menu" && s) { const { bad } = parseMenu(s); if (bad.length) { errors[p.key] = `Linha ${bad[0]} não está no formato Nome | preço`; continue; } }
      if (s) clean[p.key] = s;
    } else if (p.type === "number") {
      if (v === null || v === undefined || v === "") { if (p.required) errors[p.key] = "Obrigatório"; continue; }
      const n = Number(String(v).replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000) { errors[p.key] = "Número inválido"; continue; }
      clean[p.key] = Math.round(n * 100) / 100;
    } else if (p.type === "choices") {
      const allowed = new Set((p.options ?? []).map((o) => o.value));
      const list = Array.isArray(v) ? [...new Set(v.map(String).filter((x) => allowed.has(x)))] : [];
      if (p.required && !list.length) { errors[p.key] = "Escolha pelo menos uma"; continue; }
      clean[p.key] = list;
    } else if (p.type === "faq") {
      const list = (Array.isArray(v) ? v : []).map((x) => ({ q: str((x as Faq)?.q).slice(0, 300), a: str((x as Faq)?.a).slice(0, 1200) })).filter((x) => x.q && x.a);
      if (p.max && list.length > p.max) { errors[p.key] = `Até ${p.max} perguntas`; continue; }
      clean[p.key] = list;
    }
  }
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

/** "Nome | 32,00 | low carb, vegano" → item do cardápio. */
export function parseMenu(text: string): { items: MenuItem[]; bad: number[] } {
  const items: MenuItem[] = [], bad: number[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [name, price, tags] = line.split("|").map((x) => x.trim());
    const n = Number((price ?? "").replace(/[^\d,.]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
    if (!name || !(n > 0)) { bad.push(i + 1); return; }
    items.push({ name: name.slice(0, 160), price: Math.round(n * 100) / 100, category: "", tags: (tags ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).slice(0, 8) });
  });
  return { items, bad };
}
