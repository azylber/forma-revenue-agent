// The ONLY shape an LLM is allowed to return. Validated with zod before anything else happens.
// The model cannot send messages, run queries or touch the database: it only fills this intent.
import { z } from "zod";

export const ObjectiveEnum = z.enum(["reativacao", "segunda_compra", "vip", "recomendacao", "cardapio_semana", "carrinho_abandonado"]);
export const CategoryEnum = z.enum(["frango", "carne", "peixe", "vegetariano", "massas", "sopas"]);

export const AudienceSpec = z
  .object({
    inactiveDaysMin: z.number().int().min(1).max(730).optional(),
    inactiveDaysMax: z.number().int().min(1).max(730).optional(),
    purchasesExact: z.number().int().min(1).max(500).optional(),
    purchasesMin: z.number().int().min(1).max(500).optional(),
    minLifetimeSpend: z.number().min(0).max(1_000_000).optional(),
    categories: z.array(CategoryEnum).max(6).optional(),
    highValueOnly: z.boolean().optional(),
    activeOnly: z.boolean().optional(),
  })
  .strict();

export const ScheduleSpec = z
  .object({
    weekday: z.number().int().min(0).max(6).optional(), // 0 = domingo
    relativeDays: z.number().int().min(0).max(30).optional(),
    hour: z.number().int().min(0).max(23).optional(),
    minute: z.number().int().min(0).max(59).optional(),
  })
  .strict();

export const AgentIntent = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("propor_campanha"),
      objective: ObjectiveEnum,
      audience: AudienceSpec.default({}),
      schedule: ScheduleSpec.optional(),
      coupon: z.string().regex(/^[A-Z0-9]{3,15}$/).optional(),
      discountPercent: z.number().int().min(5).max(30).optional(),
      messageDraft: z.string().min(20).max(700).optional(),
      rationale: z.string().max(400).optional(),
    })
    .strict(),
  z
    .object({
      // Follow-up that changes the proposal already on screen (never creates a second campaign).
      kind: z.literal("ajustar_proposta"),
      audience: AudienceSpec.optional(),
      schedule: ScheduleSpec.optional(),
      coupon: z.string().regex(/^[A-Z0-9]{3,15}$/).optional(),
      discountPercent: z.number().int().min(5).max(30).optional(),
    })
    .strict(),
  z.object({ kind: z.literal("listar_oportunidades") }).strict(),
  z.object({ kind: z.literal("planejar_semana") }).strict(),
  z.object({ kind: z.literal("resumo_desempenho") }).strict(),
  z.object({ kind: z.literal("esclarecer"), question: z.string().min(5).max(300) }).strict(),
]);
export type AgentIntent = z.infer<typeof AgentIntent>;

/** JSON Schema given to providers that support structured outputs (kept in sync by hand; zod remains the gate). */
export const AGENT_INTENT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind"],
  properties: {
    kind: { type: "string", enum: ["propor_campanha", "ajustar_proposta", "listar_oportunidades", "planejar_semana", "resumo_desempenho", "esclarecer"] },
    objective: { type: "string", enum: ObjectiveEnum.options },
    audience: {
      type: "object",
      additionalProperties: false,
      properties: {
        inactiveDaysMin: { type: "integer" }, inactiveDaysMax: { type: "integer" }, purchasesExact: { type: "integer" },
        purchasesMin: { type: "integer" }, minLifetimeSpend: { type: "number" },
        categories: { type: "array", items: { type: "string", enum: CategoryEnum.options } },
        highValueOnly: { type: "boolean" }, activeOnly: { type: "boolean" },
      },
    },
    schedule: {
      type: "object", additionalProperties: false,
      properties: { weekday: { type: "integer" }, relativeDays: { type: "integer" }, hour: { type: "integer" }, minute: { type: "integer" } },
    },
    coupon: { type: "string" },
    discountPercent: { type: "integer" },
    messageDraft: { type: "string", description: "Use {{primeiro_nome}}, {{prato_favorito}}, {{cupom}}, {{nome_negocio}}, {{dia_entrega}}, {{desconto}} only." },
    rationale: { type: "string" },
    question: { type: "string" },
  },
} as const;

// Content rules for model-written drafts. Health/body claims and sensitive inferences are not allowed.
const BLOCKED = [/emagre[cç]/i, /(perder|perca|perda de|reduzir o) peso|quilos/i, /\bdieta\b/i, /diab[eé]t/i, /doen[çc]a/i, /gr[aá]vida|gesta/i, /colesterol/i, /hipertens/i, /\bcura\b/i];

export function draftProblems(draft: string): string[] {
  const p: string[] = [];
  if (/https?:\/\/|www\./i.test(draft)) p.push("Links não são permitidos em rascunhos gerados pela IA");
  if (/\+?\d[\d\s().-]{8,}\d/.test(draft)) p.push("Números de telefone não são permitidos no texto");
  for (const r of BLOCKED) if (r.test(draft)) p.push("O texto menciona saúde ou corpo — não usamos esse tipo de apelo nem dados sensíveis");
  const tokens = [...draft.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]);
  const allowed = ["primeiro_nome", "prato_favorito", "cupom", "nome_negocio", "dia_entrega", "desconto"];
  for (const t of tokens) if (!allowed.includes(t)) p.push(`Variável desconhecida: {{${t}}}`);
  return [...new Set(p)];
}
