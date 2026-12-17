import { test } from "node:test";
import assert from "node:assert/strict";
import { compareDocs, findingsFor, formatOnly, obligations, parseDoc, parties, serialize, type Pair } from "../src/ci";
import { MAINT_V1, MAINT_V2 } from "./fixtures/ci_maintenance";

const R = serialize(compareDocs(MAINT_V1, MAINT_V2, { side: "supplier", lang: "pt" }));
const byRule = (side: "supplier" | "client" | "neutral", rule: string) => findingsFor(R.pairs, side, "pt").filter((f) => f.rule === rule);

test("known changes are found: addition, removals, modification, renumbering", () => {
  assert.equal(R.stats.added, 1);
  assert.equal(R.stats.removed, 2);
  assert.ok(R.stats.moved >= 5, "sections 6–12 were renumbered");
  const rules = new Set(findingsFor(R.pairs, "supplier", "pt").map((f) => f.rule));
  for (const r of ["payment-longer", "warranty-removed", "liability-down", "new-obligation", "notice-shorter", "penalty-down", "law"]) assert.ok(rules.has(r), r);
});

test("perspective changes interpretation only, never the objective differences", () => {
  const s = findingsFor(R.pairs, "supplier", "pt"), c = findingsFor(R.pairs, "client", "pt"), n = findingsFor(R.pairs, "neutral", "pt");
  assert.deepEqual(s.map((f) => [f.title, f.what, f.refA, f.refB]), c.map((f) => [f.title, f.what, f.refA, f.refB]));
  assert.deepEqual(s.map((f) => f.what), n.map((f) => f.what));
  assert.equal(byRule("supplier", "payment-longer")[0].effect, "unfavorable");
  assert.equal(byRule("client", "payment-longer")[0].effect, "favorable");
  assert.equal(byRule("client", "warranty-removed")[0].effect, "unfavorable");
  assert.equal(byRule("supplier", "new-obligation")[0].effect, "unfavorable", "the new duty is on the Contratada");
  assert.equal(byRule("client", "penalty-down")[0].effect, "favorable", "late-payment penalty is paid by the client");
  assert.ok(n.every((f) => f.effect === "review"), "impartial analysis takes no side");
  assert.match(byRule("neutral", "payment-longer")[0].impact, /Para o fornecedor: .* Para o cliente: /);
});

test("negotiation points only where the change is not favourable", () => {
  assert.equal(byRule("client", "payment-longer")[0].negotiate, null);
  assert.match(byRule("supplier", "payment-longer")[0].negotiate ?? "", /prazo original/);
});

test("source references point to real clauses and pages", () => {
  const f = byRule("supplier", "payment-longer")[0];
  assert.equal(f.numA, "4.1"); assert.equal(f.numB, "4.1"); assert.equal(f.pageA, 2); assert.equal(f.pageB, 2);
  const w = byRule("supplier", "warranty-removed")[0];
  assert.equal(w.numB, null); assert.equal(w.pageB, null);
});

test("obligations and deadlines: only what the text states", () => {
  const ob = obligations(parseDoc(MAINT_V2), "pt");
  const pay = ob.find((o) => o.num === "4.1")!;
  assert.equal(pay.party, "Contratante"); assert.match(pay.deadline!, /60 \(sessenta\) dias/); assert.equal(pay.explicitDate, false);
  assert.ok(ob.some((o) => o.num === "9.2" && o.party === "Ambas as partes" && /30/.test(o.deadline!)));
  assert.ok(ob.some((o) => o.num === "6.2" && /multa de 1%/.test(o.condition ?? "")));
  assert.ok(ob.some((o) => o.num === "8.2" && /2 \(dois\) anos/.test(o.deadline ?? "")));
  assert.equal(ob.find((o) => o.num === "2.2")!.party, null, "no party invented when the sentence has none");
});

test("parties are read only when the contract names both", () => {
  const p = parties(MAINT_V2);
  assert.deepEqual(p.map((x) => [x.role, x.name, x.side]), [["Contratante", "Condomínio Edifício Atlântico Sul", "client"], ["Contratada", "Ilha Serviços Prediais Ltda.", "supplier"]]);
  assert.deepEqual(parties("1.1. A Contratada prestará serviços."), []);
  const lease = parties("LOCADOR: João da Silva, brasileiro. LOCATÁRIO: Maria Souza, brasileira.");
  assert.deepEqual(lease.map((x) => x.side).sort(), ["client", "supplier"]);
});

test("formatting-only edits are not findings", () => {
  const a = "1. Objeto\n1.1. A Contratada prestará os serviços.\n";
  const b = "1. Objeto\n1.1. A contratada prestará os serviços;\n";
  const r = serialize(compareDocs(a, b));
  assert.equal(r.findings.length, 1, "aparece como alteração editorial");
  assert.equal(r.findings[0].material, false);
  assert.ok(formatOnly(r.pairs[0] as Pair));
});
