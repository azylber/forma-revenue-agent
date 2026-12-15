import assert from "node:assert/strict";
import { test } from "node:test";
import { DemoProvider, interpretOffline } from "../src/agent/demo-interpreter";
import { handleInstruction, type WorkspaceContext } from "../src/agent/orchestrator";
import { AnthropicProvider, OpenAIProvider, type LlmProvider } from "../src/agent/provider";
import { AgentIntent, draftProblems } from "../src/agent/schema";
import { localParts } from "../src/domain/dates";
import { DEFAULT_RULES } from "../src/domain/eligibility";
import { computeStats } from "../src/domain/stats";
import { generateDemoData } from "../src/demo/seed";

const NOW = new Date("2026-11-26T18:00:00Z"); // Thursday 15:00 São Paulo
const d = generateDemoData(NOW);
const ctx: WorkspaceContext = {
  businessName: "Leve à Mesa", customers: d.customers, stats: computeStats(d.customers, d.orders, d.products, NOW), products: d.products,
  templates: d.templates, rules: DEFAULT_RULES, suppressed: new Set(), deliveries: [], committedThisMonth: 0, now: NOW,
};
const demo = new DemoProvider();

test("offline interpreter covers the example instructions", () => {
  assert.deepEqual(interpretOffline("Quero recuperar clientes que não compram há 30 dias."), { kind: "propor_campanha", objective: "reativacao", audience: { inactiveDaysMin: 30 } });
  const menu = interpretOffline("Divulgue o novo cardápio para clientes que gostam de frango.");
  assert.equal(menu.objective, "cardapio_semana");
  assert.deepEqual((menu.audience as { categories: string[] }).categories, ["frango"]);
  assert.equal(interpretOffline("Quero incentivar a segunda compra dos clientes novos.").objective, "segunda_compra");
  assert.equal(interpretOffline("Quais oportunidades de vendas temos esta semana?").kind, "listar_oportunidades");
  const friday = interpretOffline("Prepare uma campanha para sexta-feira.");
  assert.equal(friday.objective, "auto");
  assert.deepEqual(friday.schedule, { weekday: 5 });
  assert.equal(interpretOffline("bom dia").kind, "esclarecer");
});

test("every example instruction yields a valid, deterministic proposal", async () => {
  const r1 = await handleInstruction("Quero recuperar clientes que não compram há 30 dias.", demo, "", ctx);
  assert.equal(r1.kind, "proposta");
  if (r1.kind !== "proposta") return;
  const p = r1.proposal;
  assert.ok(p.eligibleIds.length > 0 && p.eligibleIds.length <= p.audienceSize);
  for (const id of p.eligibleIds) {
    const c = d.customers.find((x) => x.id === id)!;
    assert.equal(c.consent, "opt_in", "only consented customers are eligible");
    assert.ok((ctx.stats.get(id)!.daysSinceLastPurchase ?? 0) >= 30);
  }
  assert.ok(p.excluded.some((e) => e.code === "sem_consentimento"));
  assert.equal(p.estimatedCost, Math.round(p.eligibleIds.length * 0.3217 * 100) / 100);
  assert.equal(p.requiresNewTemplate, false);
  const at = localParts(new Date(p.scheduledAt));
  assert.ok(at.hour >= 9 && at.hour < 21);

  const r2 = await handleInstruction("Prepare uma campanha para sexta-feira.", demo, "", ctx);
  assert.equal(r2.kind, "proposta");
  if (r2.kind === "proposta") assert.equal(localParts(new Date(r2.proposal.scheduledAt)).weekday, 5);

  const r3 = await handleInstruction("Quero incentivar a segunda compra dos clientes novos.", demo, "", ctx);
  assert.ok(r3.kind === "proposta" && r3.proposal.coupon === "SEGUNDA10" && r3.proposal.variables.includes("cupom"));

  const r4 = await handleInstruction("Quais oportunidades de vendas temos esta semana?", demo, "", ctx);
  assert.ok(r4.kind === "oportunidades" && r4.opportunities.length >= 3);

  const r5 = await handleInstruction("Divulgue o novo cardápio para clientes que gostam de frango.", demo, "", ctx);
  assert.ok(r5.kind === "proposta");
  if (r5.kind === "proposta") for (const id of r5.proposal.eligibleIds) assert.ok(ctx.stats.get(id)!.preferredCategories.includes("frango"));
});

test("discounts use the approved template with a discount variable when one exists", async () => {
  const r = await handleInstruction("Quero mandar 15% de desconto para quem não compra há mais de 30 dias.", demo, "", ctx);
  assert.ok(r.kind === "proposta");
  if (r.kind !== "proposta") return;
  assert.equal(r.proposal.requiresNewTemplate, false);
  assert.equal(r.proposal.discountPercent, 15);
  assert.equal(r.proposal.coupon, "VOLTA15");
  assert.ok(r.proposal.variables.includes("desconto"));
  assert.match(r.text, /^Encontrei [\d.]+ clientes elegíveis e preparei uma campanha/);
});

test("a discount different from a fixed-text approved template requires Meta approval", async () => {
  const r = await handleInstruction("Segunda compra dos clientes novos com 15% de desconto", demo, "", ctx);
  assert.ok(r.kind === "proposta" && r.proposal.requiresNewTemplate && r.proposal.messageBody.includes("15%"));
});

test("follow-up instructions update the open proposal instead of creating another", async () => {
  const first = await handleInstruction("Quero mandar 15% de desconto para quem não compra há mais de 30 dias.", demo, "", ctx);
  assert.ok(first.kind === "proposta");
  if (first.kind !== "proposta") return;
  const r = await handleInstruction("Muda para 20% e manda amanhã", demo, "", ctx, { proposal: first.proposal });
  assert.equal(r.kind, "ajuste");
  if (r.kind !== "ajuste") return;
  assert.equal(r.proposal.discountPercent, 20);
  assert.equal(r.proposal.coupon, "VOLTA20");
  assert.equal(r.proposal.objective, "reativacao");
  assert.deepEqual(r.proposal.rule, first.proposal.rule);
  const before = localParts(new Date(first.proposal.scheduledAt));
  const after = localParts(new Date(r.proposal.scheduledAt));
  const tomorrow = localParts(new Date(NOW.getTime() + 86_400_000));
  assert.equal(after.day, tomorrow.day);
  assert.equal(after.hour, before.hour);
  assert.ok(r.changes.length >= 2);
  // without an open proposal the same sentence is not turned into a new campaign
  assert.notEqual((await handleInstruction("Muda para 20% e manda amanhã", demo, "", ctx)).kind, "proposta");
  // a new, explicit request starts a new proposal even when one is open
  assert.equal((await handleInstruction("Quero incentivar a segunda compra dos clientes novos.", demo, "", ctx, { proposal: first.proposal })).kind, "proposta");
  assert.equal(interpretOffline("Planejar minha semana").kind, "planejar_semana");
  assert.equal(interpretOffline("Como está meu negócio?").kind, "resumo_desempenho");
});

test("malicious or malformed model output is rejected before anything runs", async () => {
  const evil: LlmProvider = {
    name: "openai", model: "x",
    interpret: async () => ({ json: JSON.stringify({ kind: "propor_campanha", objective: "reativacao", audience: {}, sql: "DELETE FROM customers", sendNow: true }), usage: { provider: "openai", model: "x", inputTokens: 1, outputTokens: 1 } }),
  };
  assert.equal((await handleInstruction("x", evil, "", ctx)).kind, "erro");
  const garbage: LlmProvider = { name: "openai", model: "x", interpret: async () => ({ json: "not json", usage: { provider: "openai", model: "x", inputTokens: 0, outputTokens: 0 } }) };
  assert.equal((await handleInstruction("x", garbage, "", ctx)).kind, "erro");
  const failing: LlmProvider = { name: "openai", model: "x", interpret: async () => { throw new Error("timeout"); } };
  assert.equal((await handleInstruction("x", failing, "", ctx)).kind, "erro");
  assert.equal(AgentIntent.safeParse({ kind: "propor_campanha", objective: "reativacao", audience: { inactiveDaysMin: -5 } }).success, false);
});

test("model-written drafts with health claims or links fall back to the approved template", async () => {
  assert.ok(draftProblems("Oi {{primeiro_nome}}, emagreça com nossas marmitas! https://x.co").length >= 2);
  const drafty: LlmProvider = {
    name: "anthropic", model: "x",
    interpret: async () => ({ json: JSON.stringify({ kind: "propor_campanha", objective: "vip", audience: { highValueOnly: true }, messageDraft: "Oi {{primeiro_nome}}! Perca peso com nosso novo cardápio, aproveite." }), usage: { provider: "anthropic", model: "x", inputTokens: 1, outputTokens: 1 } }),
  };
  const r = await handleInstruction("x", drafty, "", ctx);
  assert.ok(r.kind === "proposta" && !r.proposal.requiresNewTemplate && r.proposal.warnings.some((w) => /descartado/.test(w)));
});

test("provider adapters send structured-output requests and parse usage", async () => {
  const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const fake = (payload: unknown) => async (url: string, init: { headers: Record<string, string>; body: string }) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return { ok: true, status: 200, json: async () => payload, text: async () => "" };
  };
  const oa = new OpenAIProvider("sk-test", "gpt-test", fake({ choices: [{ message: { content: '{"kind":"listar_oportunidades"}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
  const r1 = await oa.interpret("sys", "user");
  assert.equal(r1.json, '{"kind":"listar_oportunidades"}');
  assert.equal(r1.usage.inputTokens, 10);
  assert.equal((calls[0].body.response_format as { type: string }).type, "json_schema");
  assert.equal(calls[0].headers.authorization, "Bearer sk-test");
  const an = new AnthropicProvider("ak-test", "claude-test", fake({ content: [{ type: "text", text: '{"kind":"listar_oportunidades"}' }], usage: { input_tokens: 7, output_tokens: 3 } }));
  const r2 = await an.interpret("sys", "user");
  assert.deepEqual(JSON.parse(r2.json), { kind: "listar_oportunidades" });
  assert.equal(calls[1].body.tool_choice, undefined, "modelos atuais não aceitam tool_choice forçado");
  const fmt = (calls[1].body.output_config as { format: { type: string; schema: { additionalProperties: boolean } } }).format;
  assert.equal(fmt.type, "json_schema");
  assert.equal(fmt.schema.additionalProperties, false);
  assert.equal(calls[1].headers["x-api-key"], "ak-test");
});
