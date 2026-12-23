// O cérebro do atendente (docs/cerebro/leve-a-mesa.md) é conferido aqui: cada regra precisa dizer de onde veio, quem a
// garante e qual teste a prova; regra que depende da IA precisa de caso na bateria. Regra sem prova não passa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { LEVE_CASES } from "../src/server/wa-eval";

const doc = readFileSync("docs/cerebro/leve-a-mesa.md", "utf8");
const body = doc.split("## Em aberto")[0];
const entries = body.split(/^### /m).slice(1).map((t) => {
  const field = (k: string) => new RegExp(`^- ${k}: (.+)$`, "m").exec(t)?.[1]?.trim() ?? "";
  return { title: t.split("\n")[0].trim(), regra: field("Regra"), origem: field("Origem"), garante: field("Garante"), teste: /`([^`]+)`/.exec(field("Teste"))?.[1] ?? "", bateria: /`([^`]+)`/.exec(field("Bateria"))?.[1] ?? "" };
});
const tests = readdirSync("tests").filter((f) => f.endsWith(".test.ts") && f !== "brain.test.ts").map((f) => readFileSync(`tests/${f}`, "utf8")).join("\n");

test("cérebro: toda regra tem origem, dono e um teste que existe; regra da IA tem caso na bateria", () => {
  assert.ok(entries.length >= 20, `entradas: ${entries.length}`);
  const ids = new Set(LEVE_CASES.map((c) => c.id));
  for (const e of entries) {
    assert.ok(e.regra.length > 20, `${e.title}: falta a regra`);
    assert.match(e.origem, /\d{1,2}\/\d{2}\/\d{4}/, `${e.title}: a origem precisa de quem pediu e da data`);
    assert.match(e.garante, /^(sistema|IA)$/, `${e.title}: quem garante é "sistema" ou "IA"`);
    assert.ok(e.teste && tests.includes(e.teste), `${e.title}: o teste citado não existe: ${e.teste}`);
    if (e.bateria) assert.ok(ids.has(e.bateria), `${e.title}: caso de bateria inexistente: ${e.bateria}`);
    if (e.garante === "IA") assert.ok(e.bateria, `${e.title}: regra que depende da IA precisa de caso na bateria`);
  }
});

test("cérebro: os títulos são únicos e o arquivo de instruções manda lê-lo", () => {
  const ids = entries.map((e) => e.title.split(" ")[0]);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(readFileSync("CLAUDE.md", "utf8"), /docs\/cerebro\/leve-a-mesa\.md/);
});
