// O cérebro da Forma (docs/cerebro) é conferido aqui, para não virar texto que ninguém cumpre:
// - toda entrada diz a regra, a origem (com data) e onde está no código, e esse arquivo precisa existir;
// - todo teste citado precisa existir;
// - na Leve à Mesa, toda entrada diz quem garante (sistema ou IA) e tem teste; regra da IA tem caso na bateria.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { LEVE_CASES } from "../src/server/wa-eval";

const DIR = "docs/cerebro";
const files = readdirSync(DIR).filter((f) => f.endsWith(".md") && f !== "README.md");
const tests = readdirSync("tests").filter((f) => f.endsWith(".test.ts") && f !== "brain.test.ts").map((f) => readFileSync(`tests/${f}`, "utf8")).join("\n");
const ticks = (s: string) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

const entriesOf = (file: string) => readFileSync(`${DIR}/${file}`, "utf8").split("## Em aberto")[0].split(/^### /m).slice(1).map((t) => {
  const field = (k: string) => new RegExp(`^- ${k}: (.+)$`, "m").exec(t)?.[1]?.trim() ?? "";
  return { file, title: t.split("\n")[0].trim(), regra: field("Regra"), origem: field("Origem"), onde: ticks(field("Onde")), garante: field("Garante"), teste: ticks(field("Teste"))[0] ?? "", bateria: ticks(field("Bateria"))[0] ?? "" };
});
const all = files.flatMap(entriesOf);

test("cérebro: cobre a empresa, os quatro agentes no ar e a Leve à Mesa", () => {
  for (const f of ["forma.md", "sales.md", "leve-a-mesa.md", "rights.md", "contracts.md", "revenue.md"]) assert.ok(files.includes(f), `falta ${f}`);
  assert.ok(all.length >= 110, `entradas: ${all.length}`);
  for (const f of files) assert.match(readFileSync(`${DIR}/${f}`, "utf8"), /^## Em aberto$/m, `${f}: falta a seção do que está em aberto`);
});

test("cérebro: toda entrada tem regra, origem com data e identificador único; todo teste citado existe", () => {
  const ids = new Set<string>();
  for (const e of all) {
    const where = `${e.file} / ${e.title}`;
    const id = e.title.split(" ")[0];
    assert.match(e.title, /^[A-Z]+\d+ — \S/, `${where}: título fora do formato`);
    assert.ok(!ids.has(id), `${where}: identificador repetido`);
    ids.add(id);
    assert.ok(e.regra.length > 20, `${where}: falta a regra`);
    assert.match(e.origem, /\d{1,2}\/\d{2}\/\d{4}/, `${where}: a origem precisa de quem decidiu e da data`);
    if (e.teste) assert.ok(tests.includes(e.teste), `${where}: o teste citado não existe: ${e.teste}`);
  }
});

test("cérebro: o lugar no código citado em cada entrada existe", () => {
  for (const e of all.filter((x) => x.file !== "leve-a-mesa.md")) {
    assert.ok(e.onde.length > 0, `${e.file} / ${e.title}: falta dizer onde está no código`);
    for (const p of e.onde) assert.ok(existsSync(p), `${e.file} / ${e.title}: não existe ${p}`);
  }
});

test("cérebro da Leve à Mesa: toda regra tem dono e teste; regra que depende da IA tem caso na bateria", () => {
  const ids = new Set(LEVE_CASES.map((c) => c.id));
  const leve = all.filter((e) => e.file === "leve-a-mesa.md");
  assert.ok(leve.length >= 30, `entradas: ${leve.length}`);
  for (const e of leve) {
    assert.match(e.garante, /^(sistema|IA)$/, `${e.title}: quem garante é "sistema" ou "IA"`);
    assert.ok(e.teste, `${e.title}: falta o teste`);
    if (e.bateria) assert.ok(ids.has(e.bateria), `${e.title}: caso de bateria inexistente: ${e.bateria}`);
    if (e.garante === "IA") assert.ok(e.bateria, `${e.title}: regra que depende da IA precisa de caso na bateria`);
  }
});

test("cérebro: o arquivo de instruções do repositório manda lê-lo", () => {
  const c = readFileSync("CLAUDE.md", "utf8");
  assert.match(c, /docs\/cerebro\/README\.md/);
  assert.match(c, /docs\/cerebro\/leve-a-mesa\.md/);
});
