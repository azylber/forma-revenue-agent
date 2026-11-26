// WhatsApp template handling: deterministic personalization (no LLM per message) and
// pre-submission checks that mirror common Meta rejection reasons.
import { CATEGORY_LABEL } from "./segments";
import type { Customer, CustomerStats, MessageTemplate, Product, TemplateVariable } from "./types";

export const VARIABLE_LABEL: Record<TemplateVariable, string> = {
  primeiro_nome: "Primeiro nome",
  prato_favorito: "Prato favorito",
  cupom: "Cupom",
  nome_negocio: "Nome do negócio",
  dia_entrega: "Dia de entrega",
  desconto: "Desconto",
};

export function firstName(full: string): string {
  const t = full.trim().split(/\s+/)[0] ?? "";
  return t ? t[0].toLocaleUpperCase("pt-BR") + t.slice(1).toLocaleLowerCase("pt-BR") : "";
}

export interface RenderContext {
  businessName: string;
  coupon?: string;
  discountPercent?: number;
  deliveryDay?: string;
  products: Product[];
}

export function variableValue(v: TemplateVariable, c: Customer, s: CustomerStats | undefined, ctx: RenderContext): string {
  switch (v) {
    case "primeiro_nome":
      return firstName(c.name) || "cliente";
    case "prato_favorito": {
      const cat = s?.preferredCategories[0];
      const p = cat ? ctx.products.find((x) => x.category === cat && x.isNew) ?? ctx.products.find((x) => x.category === cat) : undefined;
      return p ? p.name : cat ? CATEGORY_LABEL[cat] : "nossos pratos da semana";
    }
    case "cupom":
      return ctx.coupon ?? "";
    case "nome_negocio":
      return ctx.businessName;
    case "dia_entrega":
      return ctx.deliveryDay ?? "esta semana";
    case "desconto":
      return `${ctx.discountPercent ?? 10}%`;
  }
}

/** Replaces {{n}} placeholders with per-customer values. */
export function renderMessage(body: string, variables: TemplateVariable[], c: Customer, s: CustomerStats | undefined, ctx: RenderContext): string {
  return body.replace(/\{\{(\d+)\}\}/g, (_, n) => {
    const v = variables[Number(n) - 1];
    return v ? variableValue(v, c, s, ctx) : "";
  });
}

/** Meta template parameters for the Cloud API send call, in placeholder order. */
export function templateParameters(variables: TemplateVariable[], c: Customer, s: CustomerStats | undefined, ctx: RenderContext) {
  return variables.map((v) => ({ type: "text" as const, text: variableValue(v, c, s, ctx) }));
}

export interface TemplateCheck {
  errors: string[];
  warnings: string[];
}

export function validateTemplateBody(body: string, variables: TemplateVariable[], footer = ""): TemplateCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const placeholders = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
  const unique = [...new Set(placeholders)].sort((a, b) => a - b);
  if (!body.trim()) errors.push("A mensagem está vazia");
  if (body.length > 1024) errors.push("A mensagem passa de 1.024 caracteres (limite da Meta)");
  unique.forEach((n, i) => {
    if (n !== i + 1) errors.push("As variáveis devem ser numeradas em sequência: {{1}}, {{2}}…");
  });
  if (unique.length !== variables.length) errors.push("Cada variável {{n}} precisa de um campo de personalização");
  if (/^\s*\{\{\d+\}\}/.test(body) || /\{\{\d+\}\}\s*[.!?]?\s*$/.test(body))
    warnings.push("A Meta costuma rejeitar modelos que começam ou terminam com uma variável");
  if (/\n{3,}/.test(body)) warnings.push("Evite mais de duas quebras de linha seguidas");
  if (/https?:\/\//.test(body) && !/https:\/\//.test(body)) warnings.push("Use links com https://");
  if (!/parar|sair/i.test(body + " " + footer)) warnings.push("Inclua como parar de receber (ex.: “Responda SAIR para não receber mais”)");
  return { errors: [...new Set(errors)], warnings };
}

/** An edited message needs a new Meta-approved template; an unchanged one can reuse the approved template. */
export function needsNewTemplate(body: string, template: MessageTemplate | undefined): boolean {
  return !template || template.status !== "aprovado" || template.body.trim() !== body.trim();
}
