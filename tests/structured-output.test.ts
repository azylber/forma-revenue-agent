import assert from "node:assert/strict";
import { test } from "node:test";
import { strictSchema } from "../src/agent/strict-schema";
import { structuredTurn } from "../src/server/agents/claude";
import { TOOL } from "../src/server/wa-agent";

test("esquema do atendente vira saída estruturada válida: objetos fechados, sem enum com null nem limites numéricos", () => {
  const s = strictSchema(TOOL.input_schema) as Record<string, any>;
  assert.equal(s.additionalProperties, false);
  assert.equal(s.properties.cart.items.additionalProperties, false);
  assert.equal(s.properties.cart.items.properties.qty.minimum, undefined);
  assert.match(s.properties.cart.items.properties.qty.description ?? "", /minimum: 1/);
  assert.equal(s.properties.payment.enum, undefined);
  assert.match(s.properties.payment.description, /"pix", "cartao_entrega", "outro", null/);
  assert.deepEqual(s.properties.stage.enum, ["conversa", "montando", "confirmado"], "enum sem null continua");
  assert.deepEqual(s.required, ["reply", "cart", "stage", "handoff", "photos", "ask_category", "menu_filter", "suggest_pack", "health_goal", "check_place", "offer_repeat", "ask"]);
  assert.equal((TOOL.input_schema as any).properties.payment.enum.length, 4, "não altera o esquema original");
});

test("structuredTurn: pede output_config.format, sem tool_choice, e lê o JSON do bloco de texto", async () => {
  process.env.ANTHROPIC_API_KEY = "k";
  let sent: any;
  const f = (async (_u: string, init?: RequestInit) => {
    sent = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ content: [{ type: "text", text: '{"reply":"Oi!","cart":[],"stage":"conversa","handoff":false}' }], usage: { input_tokens: 5, output_tokens: 3 } }), { status: 200 });
  }) as typeof fetch;
  const r = await structuredTurn<{ reply: string }>({ system: "s", messages: [{ role: "user", content: "oi" }], tool: TOOL }, f);
  assert.equal(r.data.reply, "Oi!");
  assert.equal(sent.tool_choice, undefined);
  assert.equal(sent.tools, undefined);
  assert.equal(sent.output_config.format.type, "json_schema");
  assert.equal(sent.output_config.format.schema.additionalProperties, false);
});

test("structuredTurn: erro da Anthropic traz o motivo; texto que não é JSON vira erro", async () => {
  process.env.ANTHROPIC_API_KEY = "k";
  const bad = (async () => new Response(JSON.stringify({ error: { type: "invalid_request_error", message: "nope" } }), { status: 400 })) as typeof fetch;
  await assert.rejects(structuredTurn({ system: "s", messages: [{ role: "user", content: "oi" }], tool: TOOL }, bad), /400 \(invalid_request_error: nope\)/);
  const notJson = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: "olá" }] }), { status: 200 })) as typeof fetch;
  await assert.rejects(structuredTurn({ system: "s", messages: [{ role: "user", content: "oi" }], tool: TOOL }, notJson), /invalid JSON/);
  const cut = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: '{"reply":"Nosso card' }], stop_reason: "max_tokens" }), { status: 200 })) as typeof fetch;
  await assert.rejects(structuredTurn({ system: "s", messages: [{ role: "user", content: "oi" }], tool: TOOL }, cut), /max_tokens/);
  const fenced = (async () => new Response(JSON.stringify({ content: [{ type: "text", text: '```json\n{"reply":"Oi","cart":[],"stage":"conversa","handoff":false}\n```' }], stop_reason: "end_turn" }), { status: 200 })) as typeof fetch;
  assert.equal((await structuredTurn<{ reply: string }>({ system: "s", messages: [{ role: "user", content: "oi" }], tool: TOOL }, fenced)).data.reply, "Oi");
});
