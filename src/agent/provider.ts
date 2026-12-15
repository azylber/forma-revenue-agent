// LLM provider abstraction. Each workspace brings its own key (BYOK) so it pays for its own AI usage.
// Keys are decrypted server-side only (see server/crypto.ts) and never sent to the browser.
import { AGENT_INTENT_JSON_SCHEMA } from "./schema";
import { strictSchema } from "./strict-schema";

export interface LlmUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface LlmProvider {
  readonly name: "openai" | "anthropic" | "demo";
  readonly model: string;
  /** Returns raw JSON text; the caller validates it with zod. */
  interpret(system: string, user: string): Promise<{ json: string; usage: LlmUsage }>;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

export class OpenAIProvider implements LlmProvider {
  readonly name = "openai" as const;
  constructor(private apiKey: string, readonly model = "gpt-4.1-mini", private fetchFn: FetchLike = fetch as unknown as FetchLike) {}
  async interpret(system: string, user: string) {
    const res = await this.fetchFn("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.2,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: { name: "agent_intent", schema: AGENT_INTENT_JSON_SCHEMA, strict: false } },
      }),
    });
    if (!res.ok) throw new Error(`OpenAI ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { choices: { message: { content: string } }[]; usage?: { prompt_tokens: number; completion_tokens: number } };
    return {
      json: data.choices[0]?.message?.content ?? "{}",
      usage: { provider: this.name, model: this.model, inputTokens: data.usage?.prompt_tokens ?? 0, outputTokens: data.usage?.completion_tokens ?? 0 },
    };
  }
}

export class AnthropicProvider implements LlmProvider {
  readonly name = "anthropic" as const;
  constructor(private apiKey: string, readonly model = "claude-sonnet-5-5", private fetchFn: FetchLike = fetch as unknown as FetchLike) {}
  async interpret(system: string, user: string) {
    // Saída estruturada (output_config.format): os modelos atuais não aceitam tool_choice forçado.
    const res = await this.fetchFn("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { format: { type: "json_schema", schema: strictSchema(AGENT_INTENT_JSON_SCHEMA) } },
      }),
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { content: { type: string; text?: string }[]; usage?: { input_tokens: number; output_tokens: number } };
    const text = data.content.filter((c) => c.type === "text").map((c) => c.text ?? "").join("").trim();
    return {
      json: text || "{}",
      usage: { provider: this.name, model: this.model, inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 },
    };
  }
}

export function systemPrompt(ctx: { businessName: string; industry: string; brandVoice: string; today: string; newMenuItems: string[] }): string {
  return [
    `Você é o agente de receita da ${ctx.businessName} (${ctx.industry}). Hoje é ${ctx.today}.`,
    "Interprete o pedido do dono do negócio e responda SOMENTE com o JSON do esquema agent_intent.",
    "Você não envia mensagens, não consulta banco de dados e não decide quem recebe: o sistema calcula público, elegibilidade, custos e horários.",
    "Nunca use ou infira dados de saúde, corpo, religião, política ou outros dados sensíveis. Não faça promessas de saúde.",
    `Tom de voz da marca: ${ctx.brandVoice}.`,
    ctx.newMenuItems.length ? `Novidades do cardápio: ${ctx.newMenuItems.join(", ")}.` : "",
    "Se o pedido for ambíguo demais para montar uma campanha, use kind=esclarecer com uma pergunta curta.",
  ].filter(Boolean).join("\n");
}
