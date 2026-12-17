import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptAi, aiRequest, analyze, compareDocs, countsOf, legacyIncomplete, parseDoc, serialize, summaryIssues, withKeys, findingsFor, type AiReading } from "../src/ci";
import { contextOf, factChanges, factsIn } from "../src/ci/context";
import { EMERG_V1, EMERG_V2 } from "./fixtures/ci_emergency";

const R = serialize(compareDocs(EMERG_V1, EMERG_V2, { side: "supplier", lang: "pt" }));
const A = analyze(R.pairs, "supplier", "pt");
const find = (key: string, a = A) => a.findings.find((f) => f.key === key);
const doc = (body: string) => `1. CLÁUSULA PRIMEIRA – CONDIÇÕES\n\n${body}\n`;
const one = (a: string, b: string, side: "supplier" | "client" = "supplier") => analyze(serialize(compareDocs(doc(a), doc(b), { lang: "pt" })).pairs, side, "pt").findings[0];

test("prazo de rescisão não é prazo de pagamento, mesmo com pagamento citado ao lado", () => {
  const f = find("6.2>6.2")!;
  assert.equal(f.rule, "notice-longer");
  assert.equal(f.headline, "Antecedência para rescisão aumentou de 15 para 30 dias");
  assert.doesNotMatch(`${f.impact} ${f.negotiate ?? ""}`, /pagamento|receb|capital de giro|antecipa/i, "nenhum impacto financeiro inventado");
  assert.equal(f.effect, "favorable", "quem precisa avisar com mais antecedência é a contratante");
  assert.equal(analyze(R.pairs, "client", "pt").findings.find((x) => x.key === "6.2>6.2")!.effect, "unfavorable");
  assert.ok(!A.findings.some((x) => x.rule?.startsWith("payment-")), "nenhum prazo de pagamento mudou neste contrato");
  // o mesmo texto numa cláusula só (subcláusula colada pelo leitor de PDF) continua sendo rescisão
  const glued = one("1.1. A CONTRATANTE poderá rescindir o contrato com antecedência de 15 (quinze) dias. Rescindido o contrato, o pagamento dos serviços será feito pelos serviços executados.",
    "1.1. A CONTRATANTE poderá rescindir o contrato com antecedência de 30 (trinta) dias. Rescindido o contrato, o pagamento dos serviços será feito pelos serviços executados.");
  assert.equal(glued.rule, "notice-longer");
});

test("cada número é lido na própria frase: pagamento, atraso tolerado, vigência, garantia e multa", () => {
  const pay = one("1.1. A CONTRATANTE pagará em até 30 (trinta) dias após a emissão da nota fiscal.", "1.1. A CONTRATANTE pagará em até 60 (sessenta) dias após a emissão da nota fiscal.");
  assert.equal(pay.rule, "payment-longer"); assert.equal(pay.effect, "unfavorable");
  const delay = one("1.1. A CONTRATADA poderá suspender os serviços caso o atraso de pagamento seja superior a 45 dias.", "1.1. A CONTRATADA poderá suspender os serviços caso o atraso de pagamento seja superior a 60 dias.");
  assert.equal(delay.rule, "delay-longer", "tolerância de atraso não é prazo de pagamento");
  assert.equal(one("1.1. O contrato terá vigência de 12 meses.", "1.1. O contrato terá vigência de 24 meses.").rule, "term-longer");
  assert.equal(one("1.1. A CONTRATADA oferece garantia de 90 dias para os serviços.", "1.1. A CONTRATADA oferece garantia de 30 dias para os serviços.").rule, "warranty-shorter");
  assert.equal(one("1.1. Em caso de atraso no pagamento incidirá multa de 2% sobre o valor.", "1.1. Em caso de atraso no pagamento incidirá multa de 10% sobre o valor.").rule, "penalty-up");
  const price = one("1.1. O valor total do contrato é de R$ 100.000,00.", "1.1. O valor total do contrato é de R$ 80.000,00.");
  assert.equal(price.rule, "price-down"); assert.equal(price.effect, "unfavorable");
  assert.deepEqual([price.changes![0].fromN, price.changes![0].toN], [100000, 80000]);
});

test("número sem contexto claro vira 'Requer verificação', sem conclusão de impacto", () => {
  const f = one("1.1. Fica estabelecido o período de 10 dias.", "1.1. Fica estabelecido o período de 20 dias.");
  assert.equal(f.rule, "verify"); assert.equal(f.verify, true); assert.equal(f.effect, "review");
  assert.match(f.impact, /Não foi possível determinar/);
  // um número novo no meio da cláusula não faz os seguintes parecerem alterados
  const ch = factChanges("pagará em 30 dias, com multa de 2%", "pagará em 30 dias, após 5 dias de conferência, com multa de 2%");
  assert.deepEqual(ch.map((c) => [c.from?.raw ?? null, c.to?.raw ?? null]), [[null, "5 dias"]]);
  const t = "A CONTRATANTE poderá rescindir com antecedência de 15 (quinze) dias. O pagamento ocorrerá normalmente.";
  assert.equal(contextOf(t, factsIn(t)[0]).cat, "notice");
});

test("cláusula idêntica não aparece como nova nem como removida; comentários e rodapés não são texto do contrato", () => {
  const d = parseDoc(EMERG_V1) as unknown as { comments: { text: string }[]; clauses: { num: string; text: string }[] };
  assert.equal(d.comments.length, 2);
  assert.doesNotMatch(d.clauses.find((c) => c.num === "7.3")!.text, /Comentado|Contrato de Prestação|R\$ 500/);
  assert.ok(d.clauses.some((c) => c.num === "6.2.1"), "subcláusula vira cláusula própria");
  assert.doesNotMatch(d.clauses.find((c) => c.num === "6.2")!.text, /pagamento/);
  assert.ok(!R.pairs.some((p) => p.a?.num === "7.3" || p.b?.num === "7.3"), "7.3 é igual nas duas versões");
  assert.ok(!A.findings.some((f) => /7\.3/.test(f.key)));
  // a mesma cláusula com sujeira só de um lado continua pareada
  const noisy = serialize(compareDocs("1. Objeto\n1.1. A CONTRATADA deverá manter vigentes todas as licenças necessárias para execução dos serviços contratados e os seguros exigidos por lei. Observação interna colada pelo leitor.\n",
    "1. Objeto\n1.1. A CONTRATADA deverá manter vigentes todas as licenças necessárias para execução dos serviços contratados e os seguros exigidos por lei.\n"));
  assert.deepEqual(noisy.pairs.map((p) => p.kind), ["modified"]);
});

test("mesmo número reescrito vira uma alteração só; marcador vazio não conta como remoção", () => {
  assert.equal(R.stats.added, 0, "nenhuma cláusula realmente nova");
  const contact = find("8.1>8.1")!;
  assert.equal(contact.kind, "modified");
  const filled = find("1.2>1.2")!;
  assert.equal(filled.kind, "added"); assert.equal(filled.rule, "new-obligation"); assert.equal(filled.holder, "client");
  assert.match(filled.impact, /outra parte/);
  const slot = find("1.3>-")!;
  assert.equal(slot.material, false); assert.equal(slot.rule, "placeholder");
  assert.equal(find("9.2>-")!.rule, "removed", "cláusula de exclusividade realmente saiu");
});

test("renumeração sem mudança de texto não é alteração; formatação e grafia são editoriais", () => {
  assert.equal(R.stats.moved, 1);
  assert.ok(!A.findings.some((f) => f.key === "9.3>9.2"), "9.3 só virou 9.2");
  assert.deepEqual(A.findings.filter((f) => !f.material).map((f) => f.rule).sort(), ["editorial", "editorial", "placeholder"]);
  const sp = one("1.1. A CONTRATADA manterá o equipamento disponível para atendimento.", "1.1. A CONTRATADA manterá o equipamemto disponível para atendimento.");
  assert.equal(sp.rule, "spelling"); assert.equal(sp.material, false);
});

test("negação e parte responsável são mudanças materiais, nunca editoriais", () => {
  const neg = find("6.3>6.3")!;
  assert.equal(neg.rule, "meaning"); assert.equal(neg.material, true); assert.match(neg.headline, /Negação removida/);
  const party = find("7.4>7.4")!;
  assert.match(party.headline, /Parte responsável alterada/); assert.equal(party.material, true);
  assert.equal(one("1.1. A CONTRATADA poderá emitir relatórios mensais.", "1.1. A CONTRATADA deverá emitir relatórios mensais.").headline, "Faculdade virou obrigação · §1.1");
});

test("uma única fonte para contadores, resumo e lista", () => {
  for (const side of ["supplier", "client", "neutral"] as const) {
    const a = analyze(R.pairs, side, "pt"), c = a.counts;
    assert.equal(c.total, a.findings.length);
    assert.equal(c.material + c.editorial, c.total);
    assert.equal(c.risks + c.favorable + c.attention + c.verify, c.material, `${side}: todo achado relevante está em exatamente um grupo`);
    assert.match(a.summary, new RegExp(`Encontrei ${c.total} alterações: ${c.material} relevantes e ${c.editorial} editoriais`));
    assert.deepEqual(summaryIssues(a.summary, a.findings), []);
  }
  assert.equal(A.counts.favorable, 2, "benefícios identificados entram no contador de favoráveis");
  assert.deepEqual(countsOf(A.findings), A.counts);
});

const keys = withKeys(findingsFor(R.pairs, "supplier", "pt"));
const reading = (items: AiReading["items"], summary = "A antecedência para rescisão dobrou e há uma nova obrigação de pagamento para a contratante."): AiReading => ({ v: 2, summary, top: ["6.2>6.2"], items, model: "test" });

test("leitura da IA só vale com citação do próprio texto e números que existem nele", () => {
  const good = analyze(R.pairs, "supplier", "pt", reading([{ id: "8.1>8.1", category: "parties", effect: "review", headline: "Contato da contratante foi trocado", impact: "As notificações passam a ir para outra pessoa.", action: "Atualize seus cadastros.", quote: "Beltrano de Souza, brasileiro, engenheiro" }]));
  const f = good.findings.find((x) => x.key === "8.1>8.1")!;
  assert.equal(f.basis, "ai"); assert.equal(f.headline, "Contato da contratante foi trocado");
  assert.equal(good.summaryBasis, "ai");
  const invented = analyze(R.pairs, "supplier", "pt", reading([
    { id: "8.1>8.1", category: "parties", effect: "review", headline: "Contato trocado", impact: "x", action: null, quote: "texto que não está no contrato" },
    { id: "6.3>6.3", category: "scope", effect: "unfavorable", headline: "Multa de 50% foi criada", impact: "Você paga 50%.", action: null, quote: "poderá subcontratar os serviços" },
  ]));
  assert.equal(invented.dropped, 2);
  assert.equal(invented.findings.find((x) => x.key === "6.3>6.3")!.basis, "rules");
});

test("IA que contradiz as regras não vira conclusão: o achado passa a 'Requer verificação'", () => {
  const wrongSubject = analyze(R.pairs, "supplier", "pt", reading([{ id: "6.2>6.2", category: "payment", effect: "unfavorable", headline: "Prazo de pagamento aumentou", impact: "Você recebe mais tarde.", action: "Negocie antecipação.", quote: "com antecedência de 30 (trinta) dias" }]));
  const f = wrongSubject.findings.find((x) => x.key === "6.2>6.2")!;
  assert.equal(f.verify, true); assert.equal(f.effect, "review");
  assert.equal(f.headline, "Antecedência para rescisão aumentou de 15 para 30 dias", "o texto por regras é mantido");
  assert.equal(wrongSubject.conflicts.length, 1);
  assert.equal(wrongSubject.counts.verify, 1);
  const wrongSide = analyze(R.pairs, "supplier", "pt", reading([{ id: "6.2>6.2", category: "termination", effect: "unfavorable", headline: "Aviso de rescisão maior", impact: "Ruim para você.", action: null, quote: "com antecedência de 30 (trinta) dias" }]));
  assert.equal(wrongSide.findings.find((x) => x.key === "6.2>6.2")!.verify, true);
  const c = wrongSide.counts;
  assert.equal(c.risks + c.favorable + c.attention + c.verify, c.material);
});

test("resposta incompleta da IA é recusada e nunca aparece como concluída", () => {
  const req = aiRequest(keys, "supplier", "pt");
  assert.deepEqual(req.expected.sort(), keys.filter((k) => k.material).map((k) => k.key).sort());
  assert.doesNotMatch(req.user, /Comentado \[MZ/, "comentários de revisão não vão para a IA como contrato");
  const item = (id: string) => ({ id, category: "other", effect: "review", headline: "h", impact: "i", action: null, quote: "q" });
  assert.throws(() => acceptAi({ summary: "A antecedência aumentou e o valor do contrato", top: [], items: req.expected.map(item) }, req.expected, "m"), /incomplete/);
  assert.throws(() => acceptAi({ summary: "Resumo completo e coerente.", top: [], items: [item(req.expected[0])] }, req.expected, "m"), /too few/);
  assert.throws(() => acceptAi({ items: [] }, req.expected, "m"), /unexpected shape/);
  const ok = acceptAi({ summary: "Resumo completo e coerente.", top: ["nope", req.expected[0]], items: [...req.expected.map(item), item("inventado")] }, req.expected, "m");
  assert.equal(ok.items.length, req.expected.length); assert.deepEqual(ok.top, [req.expected[0]]);
  // resumos antigos em texto livre
  assert.equal(legacyIncomplete("- Vale pedir o mesmo prazo nas duas cláusulas.\n- **Valor do contrato"), true);
  assert.equal(legacyIncomplete("## Resumo\nO prazo mudou. **Importante:** confira a multa."), false);
  assert.ok(summaryIssues("O prazo passou para 999 dias.", A.findings).includes("unknown-number"));
  assert.ok(summaryIssues("**Resumo** do contrato.", A.findings).includes("markdown"));
  const bad = analyze(R.pairs, "supplier", "pt", reading([], "O prazo passou para 999 dias."));
  assert.equal(bad.summaryBasis, "rules", "resumo com número que não existe nos achados é trocado pelo resumo por regras");
});

test("tabela de números: uma linha por número alterado, vinda dos mesmos achados", async () => {
  const { numberRows } = await import("../src/ci");
  const rows = numberRows(A.findings);
  const notice = rows.find((r) => r.finding.key === "6.2>6.2")!;
  assert.equal(notice.cat, "notice"); assert.equal(notice.direction, "up");
  assert.match(notice.from ?? "", /15/); assert.match(notice.to ?? "", /30/);
  assert.ok(rows.every((r) => r.finding.material), "alterações editoriais não entram");
  assert.ok(rows.every((r) => A.findings.includes(r.finding)), "nenhuma linha fora da análise única");
  for (const r of rows) {
    const n = (r.finding.changes ?? []).length;
    if (n > 1) assert.equal(r.effect, null, "com vários números na mesma cláusula, não se afirma efeito por número");
    if (r.cat === "other") assert.ok(r.verify && r.effect === null, "número sem contexto claro pede verificação");
  }
  const pay = numberRows([one("1.1. A CONTRATANTE pagará em até 30 (trinta) dias após a emissão da nota fiscal.", "1.1. A CONTRATANTE pagará em até 60 (sessenta) dias após a emissão da nota fiscal.") as never]);
  assert.equal(pay.length, 1); assert.equal(pay[0].cat, "payment"); assert.equal(pay[0].effect, "unfavorable"); assert.equal(pay[0].verify, false);
});

test("rascunho de negociação: só dos pontos escolhidos, e nenhum número de fora do contrato", async () => {
  const { acceptNegotiation, negotiable, negotiationRequest } = await import("../src/ci");
  const { negotiate } = await import("../src/api/ci/compare");
  const pts = negotiable(A.findings);
  assert.ok(pts.length >= 1 && pts.every((f) => f.material && f.effect !== "favorable" && f.negotiate));
  const req = negotiationRequest(pts.slice(0, 1), "supplier", "pt", { tone: "firm", channel: "whatsapp" });
  assert.match(req.system, /WhatsApp/); assert.match(req.system, /firm/);
  assert.ok(req.user.includes(pts[0].negotiate!) && !req.user.includes("Point 2"), "só o ponto escolhido vai para a IA");
  const good = `Olá, tudo bem?\n\nRevisamos a nova versão do contrato e gostaríamos de conversar sobre a cláusula ${pts[0].numB ?? pts[0].numA}. ${pts[0].negotiate}\n\nFicamos à disposição.\n[seu nome]`;
  assert.equal(acceptNegotiation({ subject: "Ajustes", message: good }, pts.slice(0, 1), "whatsapp").subject, "", "WhatsApp não tem assunto");
  assert.throws(() => acceptNegotiation({ subject: "x", message: `${good} Propomos multa de 37% sobre o valor.` }, pts.slice(0, 1)), /number/);
  assert.throws(() => acceptNegotiation({ subject: "x", message: good.slice(0, 120) + " e também" }, pts.slice(0, 1)), /incomplete/);
  assert.throws(() => acceptNegotiation({ subject: "x", message: "Curto." }, pts.slice(0, 1)), /short/);
  // Server: a bad first draft is retried; favourable or unknown keys never reach the AI; nothing is stored.
  const calls: string[] = []; const writes: string[] = [];
  const db = { rpc: async () => [], select: async () => [], one: async () => ({}), insert: async (t: string) => { writes.push(t); return [{}]; }, update: async (t: string) => { writes.push(t); } } as never;
  let n = 0;
  const fake = (async (_u: string, init: { body: string }) => { calls.push(init.body); n++; const message = n === 1 ? `${good} Multa de 37%.` : good;
    return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify({ subject: "Ajustes no contrato", message }) }], usage: { input_tokens: 10, output_tokens: 10 }, stop_reason: "end_turn" }), { status: 200 }); }) as never;
  process.env.ANTHROPIC_API_KEY ??= "test";
  const fav = A.findings.find((f) => f.effect === "favorable")!;
  const out = await negotiate({ db, ws: "w" }, R, "supplier", null, [pts[0].key, fav.key, "nao-existe"], { channel: "email" }, fake);
  assert.equal(n, 2, "rascunho com número inventado é refeito"); assert.deepEqual(out.points, [pts[0].key]);
  assert.ok(!calls[0].includes(fav.negotiate ?? "§§") || !fav.negotiate, "ponto favorável não vai para a IA");
  assert.ok(!writes.includes("ci_comparisons"), "nada é gravado na análise");
  await assert.rejects(() => negotiate({ db, ws: "w" }, R, "supplier", null, [fav.key], {}, fake), /Escolha pelo menos um ponto/);
});
