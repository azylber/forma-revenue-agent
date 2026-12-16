import { test } from "node:test";
import assert from "node:assert/strict";
import { crc16, pixCopiaECola } from "../src/domain/pix";
import { pixFor } from "../src/server/wa-agent";
import type { OrderData } from "../src/domain/wa-order";

function parse(s: string) { const out: Record<string, string> = {}; for (let i = 0; i < s.length;) { const id = s.slice(i, i + 2), n = Number(s.slice(i + 2, i + 4)); out[id] = s.slice(i + 4, i + 4 + n); i += 4 + n; } return out; }

test("pix: CRC16/CCITT-FALSE confere com o vetor padrão", () => { assert.equal(crc16("123456789"), "29B1"); });
test("pix: copia e cola tem chave, valor, moeda, país, nome, cidade e CRC válido", () => {
  const code = pixCopiaECola({ key: "23828632000143", name: "Leve à Mesa", city: "Rio de Janeiro", amount: 291.6, txid: "LEVE#A1B2" });
  const f = parse(code);
  assert.equal(f["00"], "01");
  assert.deepEqual(parse(f["26"]), { "00": "br.gov.bcb.pix", "01": "23828632000143" });
  assert.equal(f["53"], "986"); assert.equal(f["54"], "291.60"); assert.equal(f["58"], "BR");
  assert.equal(f["59"], "LEVE A MESA"); assert.equal(f["60"], "RIO DE JANEIRO");
  assert.equal(parse(f["62"])["05"], "LEVEA1B2");
  assert.equal(code.slice(-4), crc16(code.slice(0, -4)));
  assert.throws(() => pixCopiaECola({ key: "x", name: "a", city: "b", amount: 0 }));
});
test("pix automático: só com Pix, entrega grátis, sem cupom e na Leve à Mesa", () => {
  const o = (x: Partial<OrderData>): OrderData => ({ lines: [{ id: "F1", name: "X", qty: 7, unit: 32, total: 224 }], subtotal: 224, freeDelivery: true, payment: "pix", name: "Ana", address: "Rua A", ...x });
  const s = { catalogClient: "leveamesa", flow: null };
  const p = pixFor(o({}), s, "#AB12")!;
  assert.match(p.text, /Valor: \*R\$\s?224,00\*[\s\S]*CNPJ 23\.828\.632\/0001-43/);
  assert.match(p.code, /^000201.*5406224\.00.*6304[0-9A-F]{4}$/);
  assert.equal(pixFor(o({ freeDelivery: false }), s, "#A"), null, "taxa de entrega ainda não confirmada");
  assert.equal(pixFor(o({ payment: "cartao_entrega" }), s, "#A"), null);
  assert.equal(pixFor(o({ notes: "cupom PEDIDO1" }), s, "#A"), null, "com o cupom de primeira compra a equipe confirma o total");
  assert.ok(pixFor(o({ notes: "cupom PACOTE10" }), s, "#A"), "desconto por quantidade já está no valor");
  assert.equal(pixFor(o({}), { catalogClient: null, flow: null }, "#A"), null);
});
