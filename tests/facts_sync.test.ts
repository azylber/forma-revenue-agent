import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { LEVE_FACTS, LEVE_HOURS, LEVE_WINDOWS, windowsForDay } from "../src/server/wa-agent";

// As regras do atendente da Leve à Mesa ficam no banco (wa_facts) e têm uma cópia padrão no código. As duas precisam
// dizer a mesma coisa: quando uma regra mudar no banco, a cópia e a impressão digital abaixo mudam juntas.
const IN_DATABASE: Record<string, string> = {
  "Área de entrega": "31c8c9ee3e332aca5b6df40b31ac619b", "Como armazenar": "542a3133065a052141487528e6179bb0", "Como esquentar": "7b3c73a7a00c4bb56f35dd25bd6fcca7",
  "Entrega para hoje": "e2c94e650390ef6962685877d545648c", "Fim de semana": "837583a349f62a70ef4d5f296922be51", "Glúten e lactose": "38a3a69da3d1ef5c32cee126ed41acb3",
  "Horário das entregas": "2c7d691d4b23532ab580b19fed8484a6", "Horário de atendimento": "bfb659bf1af40da7f07de7d13afd2c18", "Janelas de entrega": "87a9fe0d78c3a4f1ff46c705168225c3",
  "Pacotes": "85d78f83c149321f60eb504c2c4c1b37", "Pratos personalizados": "d902c355f72b55cb6494a614ec09debb", "Pratos prontos": "2d4a2816763696722f80308d0385512a",
  "Prazo": "b70ff993dbac2b1ef57b1a09cb598b91", "Troca de prato em pacote": "ac2addd3405fcc6b5b3e9935eb9721a1", "Trocas e cancelamentos": "fd841b64b4458b117f434d2889561321",
  "Troco": "a2a4be15d53bf7c01c64293f7c3aaf1f", "Vales": "b7514e53e00c248b39ce7a213a93dcc5",
};

test("regras do atendente: a cópia no código é igual ao que está no banco (conferido em 22/12/2026)", () => {
  const mine = Object.fromEntries(LEVE_FACTS.map((f) => [f.topic, createHash("md5").update(f.body).digest("hex")]));
  assert.deepEqual(mine, IN_DATABASE);
});

test("regras do atendente não se contradizem: horários por dia, janelas e troca em pacote", () => {
  const body = (t: string) => LEVE_FACTS.find((f) => f.topic === t)!.body;
  const week = "de segunda a quinta, das 9h às 22h; sexta, das 9h às 17h; sábado e domingo, das 11h às 17h";
  // o mesmo horário em todo lugar que fala dele, e igual ao que o sistema usa para calcular
  assert.ok(body("Horário de atendimento").toLowerCase().includes(week));
  assert.ok(body("Horário das entregas").toLowerCase().includes(week));
  assert.match(body("Janelas de entrega"), /de segunda a quinta, das 9h às 22h \(todas as janelas\); sexta, das 9h às 17h .*; sábado e domingo, das 11h às 17h/);
  assert.deepEqual(LEVE_HOURS, { 0: [11, 17], 1: [9, 22], 2: [9, 22], 3: [9, 22], 4: [9, 22], 5: [9, 17], 6: [11, 17] });
  // nenhuma janela oferecida passa do horário do dia
  for (const d of [0, 1, 2, 3, 4, 5, 6]) for (const w of windowsForDay(LEVE_WINDOWS, LEVE_HOURS[d])) {
    const [a, b] = w.id.split("-").map(Number);
    assert.ok(a >= LEVE_HOURS[d][0] && b <= LEVE_HOURS[d][1], `dia ${d}: ${w.title}`);
  }
  // nenhuma regra promete horário livre nem manda o cliente à equipe para trocar prato de pacote
  for (const f of LEVE_FACTS) {
    assert.doesNotMatch(f.body, /no horário que você escolher/, f.topic);
    if (f.topic !== "Troca de prato em pacote") assert.doesNotMatch(f.body, /trocar algum prato do pacote, fale com a equipe/i, f.topic);
    assert.doesNotMatch(f.body, /\b10 ?km\b/, `${f.topic}: o cliente não ouve a distância do fim de semana`);
  }
});
