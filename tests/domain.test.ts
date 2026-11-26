import assert from "node:assert/strict";
import { test } from "node:test";
import { attributeOrders } from "../src/domain/attribution";
import { allowedActions, duplicateCampaign, planDeliveries, transition, TransitionError } from "../src/domain/campaigns";
import { fromNamed, toNamed } from "../src/domain/catalog";
import { estimateCost } from "../src/domain/costs";
import { parseCsv } from "../src/domain/csv";
import { checkBudget, checkEligibility, DEFAULT_RULES, isQuietTime, nextAllowedSlot } from "../src/domain/eligibility";
import { autoMapColumns, buildImport, parseConsent, parseDate, parseMoney } from "../src/domain/import";
import { normalizeBrazilPhone } from "../src/domain/phone";
import { evaluateSegment } from "../src/domain/segments";
import { simulateSend } from "../src/domain/simulate";
import { computeStats, lifecycleFor } from "../src/domain/stats";
import { renderMessage, validateTemplateBody, needsNewTemplate } from "../src/domain/templates";
import { localParts } from "../src/domain/dates";
import { runAutomations, DEFAULT_AUTOMATIONS } from "../src/domain/automation";
import type { Campaign, Customer, DeliveryRecord } from "../src/domain/types";
import { generateDemoData } from "../src/demo/seed";

const NOW = new Date("2026-11-26T18:00:00Z"); // 15:00 in São Paulo, Thursday

const cust = (id: string, extra: Partial<Customer> = {}): Customer => ({
  id, name: "Maria Souza", phone: `+5548990000${id.padStart(3, "0").slice(-3)}`, consent: "opt_in", consentSource: "checkout_site", tags: [], createdAt: "2026-01-01", ...extra,
});

test("phone: normalizes common Brazilian formats", () => {
  const cases: [string, string][] = [
    ["(48) 99812-3456", "+5548998123456"],
    ["48998123456", "+5548998123456"],
    ["+55 48 99812-3456", "+5548998123456"],
    ["0 21 48 99812-3456", "+5548998123456"],
    ["048998123456", "+5548998123456"],
    ["5548998123456", "+5548998123456"],
  ];
  for (const [raw, e164] of cases) {
    const r = normalizeBrazilPhone(raw);
    assert.ok(r.ok, raw);
    assert.equal(r.ok && r.e164, e164, raw);
  }
  const old = normalizeBrazilPhone("(48) 9812-3456");
  assert.ok(old.ok && old.e164 === "+5548998123456" && old.corrected);
  const fixo = normalizeBrazilPhone("(48) 3222-1234");
  assert.ok(fixo.ok && fixo.kind === "fixo" && fixo.warning);
  for (const bad of ["", "123", "(20) 99812-3456", "+1 415 555 0100", "(48) 99999-9999"]) assert.equal(normalizeBrazilPhone(bad).ok, false, bad);
});

test("csv: handles ; delimiter, quotes, BOM and CRLF", () => {
  const rows = parseCsv('﻿nome;telefone;obs\r\n"Silva; Ana";48998123456;"disse ""oi"""\r\n\r\nJoão;48998123457;\n');
  assert.deepEqual(rows, [["nome", "telefone", "obs"], ["Silva; Ana", "48998123456", 'disse "oi"'], ["João", "48998123457", ""]]);
});

test("import: auto-maps headers, validates and detects duplicates", () => {
  const rows = parseCsv(
    "Nome do cliente;Celular;Aceita WhatsApp;Última compra;Pedidos;Valor total\n" +
      "Ana Lima;(48) 99812-3456;sim;10/10/2026;3;R$ 450,90\n" +
      "Ana L.;48998123456;sim;;;\n" + // duplicate phone
      "Bruno;123;sim;;;\n" + // invalid phone
      ";48998123499;sim;;;\n" + // missing name
      "Carla;48998123460;não;31/02/2026;1;abc\n" + // explicit no, invalid date + money
      "Diego;48998123470;;2026-11-01;2;300\n",
  );
  const mapping = autoMapColumns(rows[0]);
  assert.deepEqual(mapping, ["nome", "telefone", "consentimento", "ultima_compra", "total_compras", "gasto_total"]);
  const existing = [cust("x", { id: "c_existing", phone: "+5548998123470", consent: "opt_out", optOutAt: "2026-05-01" })];
  const r = buildImport(rows, mapping, existing, { now: NOW });
  assert.equal(r.totalRows, 6);
  assert.equal(r.valid.length, 2); // Ana, Carla
  assert.equal(r.updates.length, 1); // Diego matches existing phone
  assert.equal(r.duplicatesInFile, 1);
  assert.equal(r.skipped, 3);
  const ana = r.valid.find((c) => c.name === "Ana Lima")!;
  assert.equal(ana.consent, "opt_in");
  assert.deepEqual(ana.importedStats, { lastPurchase: "2026-10-10", totalPurchases: 3, lifetimeSpend: 450.9 });
  assert.equal(r.valid.find((c) => c.name === "Carla")!.consent, "opt_out");
  assert.equal(r.updates[0].consent, "opt_out", "import must never revive an opt-out");
  assert.ok(r.issues.some((i) => i.row === 4 && i.severity === "erro"));
  assert.ok(r.issues.some((i) => i.message.includes("Data inválida")));
});

test("import: requires name and phone mapping", () => {
  const r = buildImport([["a", "b"], ["x", "y"]], ["ignorar", "ignorar"], [], { now: NOW });
  assert.equal(r.valid.length, 0);
  assert.match(r.issues[0].message, /obrigatórias/);
});

test("parsers: consent, dates, money", () => {
  assert.equal(parseConsent("Sim"), "opt_in");
  assert.equal(parseConsent("NÃO"), "opt_out");
  assert.equal(parseConsent("talvez"), "unknown");
  assert.equal(parseDate("05/03/26"), "2026-03-05");
  assert.equal(parseDate("46000"), "2025-12-09"); // Excel serial
  assert.equal(parseDate("2026-13-01"), undefined);
  assert.equal(parseMoney("R$ 1.234,56"), 1234.56);
  assert.equal(parseMoney("1,234.56"), 1234.56);
});

test("stats + segments: lifecycle, RFM and preference-based segments", () => {
  assert.equal(lifecycleFor(1, 10), "novo");
  assert.equal(lifecycleFor(5, 45), "em_risco");
  assert.equal(lifecycleFor(0, undefined), "sem_compra");
  const d = generateDemoData(NOW, 200, 7);
  const stats = computeStats(d.customers, d.orders, d.products, NOW);
  const inactive = evaluateSegment({ match: "all", conditions: [{ field: "dias_sem_compra", op: "gte", value: 30 }] }, d.customers, stats);
  assert.ok(inactive.length > 0);
  assert.ok(inactive.every((c) => (stats.get(c.id)!.daysSinceLastPurchase ?? 0) >= 30));
  const chicken = evaluateSegment({ match: "all", conditions: [{ field: "categoria_preferida", op: "in", value: ["frango"] }] }, d.customers, stats);
  assert.ok(chicken.every((c) => stats.get(c.id)!.preferredCategories.includes("frango")));
  assert.equal(evaluateSegment({ match: "all", conditions: [] }, d.customers, stats).length, 0, "empty rule never selects everyone");
});

test("eligibility: consent, opt-out, suppression, frequency cap, manual exclusion", () => {
  const audience = [
    cust("1"),
    cust("2", { consent: "unknown" }),
    cust("3", { consent: "opt_out" }),
    cust("4"),
    cust("5"),
    cust("6"),
    cust("7", { phone: "123" }),
  ];
  const deliveries: DeliveryRecord[] = [1, 2].map((i) => ({
    idempotencyKey: `old${i}:5`, campaignId: `old${i}`, customerId: "5", status: "entregue", sentAt: "2026-11-24T14:00:00Z", cost: 0.32, simulated: true,
  }));
  const r = checkEligibility({ audience, rules: DEFAULT_RULES, suppressed: new Set([audience[3].phone]), deliveries, manuallyExcluded: new Set(["6"]), now: NOW });
  assert.deepEqual(r.eligible.map((c) => c.id), ["1"]);
  assert.equal(r.byReason.sem_consentimento, 1);
  assert.equal(r.byReason.opt_out, 1);
  assert.equal(r.byReason.lista_supressao, 1);
  assert.equal(r.byReason.limite_frequencia, 1);
  assert.equal(r.byReason.removido_manualmente, 1);
  assert.equal(r.byReason.telefone_invalido, 1);
});

test("quiet hours and Sundays push sends to the next allowed slot", () => {
  const late = new Date("2026-11-26T23:30:00-03:00"); // Thu 23:30
  assert.ok(isQuietTime(late, DEFAULT_RULES));
  const next = localParts(nextAllowedSlot(late, DEFAULT_RULES));
  assert.deepEqual([next.day, next.hour], [27, 9]);
  const early = localParts(nextAllowedSlot(new Date("2026-11-27T06:00:00-03:00"), DEFAULT_RULES));
  assert.deepEqual([early.day, early.hour], [27, 9]);
  const sunday = localParts(nextAllowedSlot(new Date("2026-11-29T11:00:00-03:00"), DEFAULT_RULES)); // Sunday
  assert.deepEqual([sunday.weekday, sunday.hour], [1, 9]);
  assert.ok(!isQuietTime(new Date("2026-11-27T11:00:00-03:00"), DEFAULT_RULES));
});

test("budget: per-campaign and monthly limits", () => {
  assert.ok(checkBudget(100, DEFAULT_RULES, 0).ok);
  assert.equal(checkBudget(300, DEFAULT_RULES, 0).problems.length, 1);
  assert.equal(checkBudget(200, DEFAULT_RULES, 500).problems.length, 1);
  assert.equal(estimateCost(100), 32.17);
});

const campaign = (status: Campaign["status"]): Campaign => ({
  id: "cmp1", name: "Teste", objective: "reativacao", status, createdAt: NOW.toISOString(), createdBy: "agente",
  segment: { match: "all", conditions: [] }, excludedCustomerIds: [], templateId: "tpl_reativacao", messageBody: "x", variables: [],
  estimatedCost: 1, audienceSize: 1, simulated: true, history: [],
});

test("campaign state machine: approval routes through Meta when template is not approved", () => {
  const ctx = { templateApproved: true, emergencyStop: false, now: NOW };
  assert.equal(transition(campaign("aguardando_aprovacao"), "aprovar", ctx).status, "agendada");
  assert.equal(transition(campaign("aguardando_aprovacao"), "aprovar", { ...ctx, templateApproved: false }).status, "aguardando_meta");
  assert.equal(transition(campaign("aguardando_meta"), "meta_aprovou", ctx).status, "agendada");
  assert.equal(transition(campaign("em_andamento"), "pausar", ctx).status, "pausada");
  assert.throws(() => transition(campaign("concluida"), "cancelar", ctx), TransitionError);
  assert.throws(() => transition(campaign("agendada"), "iniciar", { ...ctx, emergencyStop: true }), /emergência/);
  assert.deepEqual(allowedActions("concluida"), []);
  const copy = duplicateCampaign(campaign("concluida"), "cmp2", NOW);
  assert.equal(copy.status, "rascunho");
  assert.equal(copy.metrics, undefined);
});

test("idempotency: re-planning never re-sends to the same customer", () => {
  const first = planDeliveries("cmp1", ["a", "b", "b", "c"], new Map(), 0.32, true);
  assert.equal(first.toSend.length, 3);
  const existing = new Map(first.toSend.map((d) => [d.idempotencyKey, { ...d, status: d.customerId === "c" ? ("pendente" as const) : ("entregue" as const) }]));
  const second = planDeliveries("cmp1", ["a", "b", "c", "d"], existing, 0.32, true);
  assert.deepEqual(second.toSend.map((d) => d.customerId), ["c", "d"]);
  assert.equal(second.alreadyHandled, 2);
});

test("simulation is deterministic and attribution respects the window", () => {
  const d = generateDemoData(NOW, 120, 3);
  const stats = computeStats(d.customers, d.orders, d.products, NOW);
  const pending = planDeliveries("cmpX", d.customers.map((c) => c.id), new Map(), 0.32, true).toSend;
  const cmap = new Map(d.customers.map((c) => [c.id, c]));
  const a = simulateSend("cmpX", "reativacao", pending, cmap, stats, d.products, NOW);
  const b = simulateSend("cmpX", "reativacao", pending, cmap, stats, d.products, NOW);
  assert.deepEqual(a, b);
  assert.ok(a.deliveries.some((x) => x.status === "falhou"));
  assert.ok(a.orders.every((o) => o.simulated && o.attributedCampaignId === "cmpX"));
  const attributed = attributeOrders(
    [
      { id: "in", customerId: "z", date: "2026-11-28", total: 100, items: [] },
      { id: "late", customerId: "z", date: "2026-12-10", total: 100, items: [] },
      { id: "before", customerId: "z", date: "2026-11-20", total: 100, items: [] },
    ],
    [{ idempotencyKey: "k", campaignId: "cmpZ", customerId: "z", status: "lida", sentAt: "2026-11-26T14:00:00Z", cost: 0.32, simulated: true }],
  );
  assert.deepEqual([...attributed.entries()], [["in", "cmpZ"]]);
});

test("templates: deterministic personalization and Meta-style checks", () => {
  const d = generateDemoData(NOW, 50, 5);
  const stats = computeStats(d.customers, d.orders, d.products, NOW);
  const c = { ...d.customers[0], name: "ANA MARIA lima" };
  const msg = renderMessage("Oi, {{1}}! Use {{2}}.", ["primeiro_nome", "cupom"], c, stats.get(c.id), { businessName: "Leve", coupon: "VOLTA10", products: d.products });
  assert.equal(msg, "Oi, Ana! Use VOLTA10.");
  assert.ok(validateTemplateBody("{{1}} oi", ["primeiro_nome"]).warnings.some((w) => /começam/.test(w)));
  assert.ok(validateTemplateBody("Oi {{2}}", ["primeiro_nome"]).errors.length > 0);
  const named = fromNamed("Oi {{primeiro_nome}}, use {{cupom}}. {{primeiro_nome}}!");
  assert.equal(named.body, "Oi {{1}}, use {{2}}. {{1}}!");
  assert.deepEqual(named.variables, ["primeiro_nome", "cupom"]);
  assert.equal(toNamed(named.body, named.variables), "Oi {{primeiro_nome}}, use {{cupom}}. {{primeiro_nome}}!");
  assert.ok(needsNewTemplate("texto novo", d.templates[0]));
  assert.ok(!needsNewTemplate(d.templates[0].body, d.templates[0]));
});

test("automation: assisted by default, automatic only for authorized rules within budget", () => {
  const ops = [{ objective: "reativacao" as const, eligibleSize: 100, estimatedCost: 32 }, { objective: "vip" as const, eligibleSize: 40, estimatedCost: 13 }];
  const base = { rules: DEFAULT_AUTOMATIONS, sending: DEFAULT_RULES, opportunities: ops, openCampaigns: [], remainingMonthlyBudget: 600, hasCartData: false, now: NOW };
  assert.ok(runAutomations({ ...base, mode: "manual" }).every((d) => d.action === "ignorar"));
  const assisted = runAutomations({ ...base, mode: "assistido" });
  assert.deepEqual(assisted.filter((d) => d.action !== "ignorar").map((d) => d.action), ["preparar_para_aprovacao", "preparar_para_aprovacao"]);
  const authorized = DEFAULT_AUTOMATIONS.map((r) => (r.id === "auto_vip" ? { ...r, authorizedForAutomatic: true } : r));
  const auto = runAutomations({ ...base, rules: authorized, mode: "automatico" });
  assert.equal(auto.find((d) => d.ruleId === "auto_vip")!.action, "agendar_automaticamente");
  assert.equal(auto.find((d) => d.ruleId === "auto_reativacao")!.action, "preparar_para_aprovacao");
  const stopped = runAutomations({ ...base, rules: authorized, mode: "automatico", sending: { ...DEFAULT_RULES, emergencyStop: true } });
  assert.equal(stopped.find((d) => d.ruleId === "auto_vip")!.action, "preparar_para_aprovacao");
  const withOpen = runAutomations({ ...base, mode: "assistido", openCampaigns: [{ objective: "reativacao", status: "agendada", createdBy: "agente" }] });
  assert.equal(withOpen.find((d) => d.ruleId === "auto_reativacao")!.action, "ignorar");
  assert.match((runAutomations({ ...base, mode: "assistido" }).find((d) => d.ruleId === "auto_carrinho") as { reason: string }).reason, /desativada|carrinho/);
});
