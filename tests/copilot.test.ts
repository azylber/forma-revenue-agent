import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { alerts, dailyDigest, dueDigest, parseOwnerCommand, periodRange, sales, salesReply, weeklyDigest, type Digest, type OrderLite, type PendingCampaign } from "../src/domain/copilot";
import { handleOwnerMessages, ownerPhoneOf, runCopilotCron, say, type CopilotRepo, type CopilotSettings, type Decided, type Sender } from "../src/server/copilot";
import { handleEvent } from "../src/server/whatsapp/route";
import { parseWebhook, type WebhookEvent } from "../src/server/whatsapp/webhook";

const C1 = "11111111-2222-3333-4444-555555555555";
const C2 = "aaaaaaaa-2222-3333-4444-555555555555";

test("copiloto: entende os comandos do dono", () => {
  assert.deepEqual(parseOwnerCommand("Aprovar", `aprovar:${C1}`), { type: "decision", decision: "aprovar", campaignId: C1 });
  assert.deepEqual(parseOwnerCommand("Pular", `pular:${C1}`), { type: "decision", decision: "pular", campaignId: C1 });
  assert.deepEqual(parseOwnerCommand("Ver mensagem", `ver:${C1}`), { type: "view", campaignId: C1 });
  assert.deepEqual(parseOwnerCommand("quanto vendi hoje?"), { type: "sales", period: "hoje" });
  assert.deepEqual(parseOwnerCommand("Quanto a gente vendeu ontem"), { type: "sales", period: "ontem" });
  assert.deepEqual(parseOwnerCommand("faturamento da semana passada"), { type: "sales", period: "semana_passada" });
  assert.deepEqual(parseOwnerCommand("vendas essa semana"), { type: "sales", period: "semana" });
  assert.deepEqual(parseOwnerCommand("e o mês?  quanto vendi"), { type: "sales", period: "mes" });
  assert.deepEqual(parseOwnerCommand("agora só quero o resumo da noite"), { type: "digest", digest: "diario" });
  assert.deepEqual(parseOwnerCommand("resumo semanal"), { type: "digest", digest: "semanal" });
  assert.deepEqual(parseOwnerCommand("só alertas"), { type: "digest", digest: "alertas" });
  assert.deepEqual(parseOwnerCommand("me avisa a cada pedido"), { type: "digest", digest: "cada_pedido" });
  assert.deepEqual(parseOwnerCommand("parar resumos"), { type: "digest", digest: "nenhum" });
  assert.deepEqual(parseOwnerCommand("pendentes"), { type: "pending" });
  assert.deepEqual(parseOwnerCommand("aprovar"), { type: "approve_only" });
  assert.deepEqual(parseOwnerCommand("oi"), { type: "help" });
  assert.deepEqual(parseOwnerCommand("x", "aprovar:not-a-uuid"), { type: "help" }, "payload estranho não vira decisão");
});

// 2026-12-01 (terça) 21:00 em Brasília = 2026-12-02T00:00Z
const NOW = new Date("2026-12-02T00:00:00Z");
const at = (localYmdHm: string) => new Date(Date.parse(`${localYmdHm}:00Z`) + 3 * 3_600_000).toISOString();

test("copiloto: períodos no horário de Brasília e números", () => {
  const hoje = periodRange("hoje", NOW);
  assert.equal(hoje.from.toISOString(), "2026-12-01T03:00:00.000Z");
  const sem = periodRange("semana", NOW);
  assert.equal(sem.from.toISOString(), "2026-11-30T03:00:00.000Z", "a semana começa na segunda");
  const passada = periodRange("semana_passada", NOW);
  assert.equal(passada.from.toISOString(), "2026-11-23T03:00:00.000Z");
  assert.equal(passada.to.toISOString(), "2026-11-30T03:00:00.000Z");
  const orders: OrderLite[] = [
    { orderedAt: at("2026-12-01T00:30"), total: 100 }, { orderedAt: at("2026-12-01T12:00"), total: 50 },
    { orderedAt: at("2026-11-30T23:59"), total: 999 }, // ontem
  ];
  assert.deepEqual(sales(orders, hoje.from, hoje.to), { orders: 2, revenue: 150, ticket: 75 });
  const r = salesReply("hoje", orders, NOW, orders[1].orderedAt);
  assert.match(r, /Hoje\*: 2 pedidos · R\$\s?150,00/);
  assert.match(r, /Ticket médio: R\$\s?75,00/);
});

const history = (): OrderLite[] => {
  const out: OrderLite[] = [];
  // 5 terças anteriores com ~R$ 600, hoje R$ 200
  for (let k = 1; k <= 5; k++) for (let i = 0; i < 4; i++) out.push({ orderedAt: new Date(Date.parse(at("2026-12-01T11:00")) - k * 7 * 86_400_000 + i * 60_000).toISOString(), total: 150 });
  out.push({ orderedAt: at("2026-12-01T11:00"), total: 120 }, { orderedAt: at("2026-12-01T12:00"), total: 80 });
  return out;
};

test("copiloto: resumo do dia, da semana e alertas", () => {
  const o = history();
  const d = dailyDigest(o, NOW, "Marcos", o.at(-1)!.orderedAt, 2);
  assert.match(d, /^Oi, Marcos!/);
  assert.match(d, /2 pedidos · R\$\s?200,00/);
  assert.match(d, /-67% vs mesmo dia da semana passada/);
  assert.match(d, /2 campanhas esperando sua aprovação/);
  const a = alerts(o, NOW, 0);
  assert.equal(a.length, 1);
  assert.match(a[0], /67% abaixo do normal/);
  assert.deepEqual(alerts(o.slice(-2), NOW, 0), [], "sem histórico, sem alarme falso");
  const w = weeklyDigest(o, new Date("2026-12-07T23:00:00Z"), null, o.at(-1)!.orderedAt);
  assert.match(w, /Resumo da semana passada/);
  assert.match(w, /Melhor dia: terça/);
  assert.match(dailyDigest([], NOW, null, undefined), /Ainda não tenho pedidos importados/);
  assert.match(dailyDigest(o, NOW, null, "2026-11-20T12:00:00Z"), /Último pedido que tenho é de 11 dias atrás/);
});

test("copiloto: o que mandar em cada rodada", () => {
  const ter = NOW, seg = new Date("2026-12-07T23:00:00Z");
  assert.equal(dueDigest("diario", ter, {}), "diario");
  assert.equal(dueDigest("diario", ter, { daily: "2026-12-01" }), null, "uma vez por dia");
  assert.equal(dueDigest("cada_pedido", ter, {}), "diario");
  assert.equal(dueDigest("semanal", ter, {}), null);
  assert.equal(dueDigest("semanal", seg, {}), "semanal");
  assert.equal(dueDigest("semanal", seg, { weekly: "2026-12-07" }), null);
  assert.equal(dueDigest("alertas", ter, {}), "alertas");
  assert.equal(dueDigest("nenhum", ter, {}), null);
});

test("copiloto: wa_id antigo sem o 9 casa com o número cadastrado", () => {
  assert.equal(ownerPhoneOf("554899990000"), "+5548999990000");
  assert.equal(ownerPhoneOf("5548999990000"), "+5548999990000");
});

// ───────── servidor com repositório em memória ─────────
function fakes(over: Partial<CopilotSettings> = {}) {
  const sent: { kind: "text" | "buttons" | "template"; to: string; body: string; buttons?: string[]; params?: string[] }[] = [];
  let n = 0;
  const sender: Sender = {
    async sendText(to, body) { sent.push({ kind: "text", to, body }); return { wamid: `w${++n}` }; },
    async sendButtons(to, body, buttons) { sent.push({ kind: "buttons", to, body, buttons: buttons.map((b) => b.id) }); return { wamid: `w${++n}` }; },
    async sendTemplate(i) { sent.push({ kind: "template", to: i.toWaId, body: i.templateName, params: i.bodyParams }); return { wamid: `w${++n}` }; },
  };
  const settings: CopilotSettings = {
    workspaceId: "WS", enabled: true, ownerName: "Marcos", ownerPhone: "+5548999990000", digest: "diario", approvals: true,
    noticeTemplate: null, noticeLanguage: "pt_BR", lastInboundAt: null, lastDailyOn: null, lastWeeklyOn: null, ...over,
  };
  const campaigns: (PendingCampaign & { status: string })[] = [
    { id: C1, name: "Volta, sumido", message: "Oi {{1}}, sentimos sua falta! 10% com VOLTA10", coupon: "VOLTA10", estimatedCost: 12.5, status: "aguardando_aprovacao" },
  ];
  const seen = new Set<string>(), notified = new Set<string>(), log: string[] = [], decisions: string[] = [];
  const repo: CopilotRepo = {
    async workspaceForPhoneNumber(p) { return p === "PN1" ? "WS" : null; },
    async settings() { return settings; },
    async enabledWorkspaces() { return settings.enabled ? [settings] : []; },
    async sender() { return sender; },
    async logInbound(_ws, wamid) { if (seen.has(wamid)) return false; seen.add(wamid); return true; },
    async logOutbound(_ws, kind) { log.push(kind); },
    async touchInbound(_ws, a) { settings.lastInboundAt = a; },
    async orders() { return history(); },
    async lastOrderAt() { return at("2026-12-01T12:00"); },
    async pending() { return campaigns.filter((c) => c.status === "aguardando_aprovacao"); },
    async notified() { return new Set(notified); },
    async markNotified(_ws, ids) { ids.forEach((i) => notified.add(i)); },
    async campaign(_ws, id) { return campaigns.find((c) => c.id === id) ?? null; },
    async decide(_ws, id, phone, decision): Promise<Decided> {
      decisions.push(`${decision}:${id}:${phone}`);
      const c = campaigns.find((x) => x.id === id)!;
      if (c.status !== "aguardando_aprovacao") return { ok: false, reason: "already_decided", status: c.status };
      c.status = decision === "aprovar" ? "agendada" : "rascunho";
      return { ok: true, status: c.status };
    },
    async setDigest(_ws, _p, d: Digest) { settings.digest = d; return true; },
    async markDigest(_ws, field, date) { if (field === "last_daily_on") settings.lastDailyOn = date; else settings.lastWeeklyOn = date; },
  };
  return { repo, sent, settings, campaigns, notified, log, decisions };
}
type Msg = Extract<WebhookEvent, { type: "message" }>;
const msg = (from: string, text: string, wamid: string, payload?: string): Msg =>
  ({ type: "message", phoneNumberId: "PN1", from, wamid, at: new Date(NOW.getTime() - 60_000).toISOString(), text, kind: payload ? "interactive" : "text", ...(payload ? { payload } : {}) });

test("copiloto: só o dono cadastrado conversa com o copiloto", async () => {
  const f = fakes();
  assert.deepEqual(await handleOwnerMessages([msg("5521965652329", "quanto vendi hoje", "a1")], f.repo, NOW), ["ignored"], "cliente comum");
  assert.deepEqual(await handleOwnerMessages([{ ...msg("5548999990000", "oi", "a2"), phoneNumberId: "OUTRO" }], f.repo, NOW), ["ignored"], "outro número de empresa");
  assert.equal(f.sent.length, 0);
  const off = fakes({ enabled: false });
  assert.deepEqual(await handleOwnerMessages([msg("5548999990000", "oi", "a3")], off.repo, NOW), ["ignored"], "copiloto desligado");
});

test("copiloto: dono pergunta vendas, muda o resumo e aprova pelo botão", async () => {
  const f = fakes();
  assert.deepEqual(await handleOwnerMessages([msg("554899990000", "quanto vendi hoje?", "b1")], f.repo, NOW), ["handled"]);
  assert.equal(f.sent[0].kind, "text");
  assert.equal(f.sent[0].to, "5548999990000");
  assert.match(f.sent[0].body, /2 pedidos · R\$\s?200,00/);
  assert.deepEqual(await handleOwnerMessages([msg("5548999990000", "quanto vendi hoje?", "b1")], f.repo, NOW), ["duplicate"], "a Meta reenviou: não responde de novo");
  await handleOwnerMessages([msg("5548999990000", "só alertas", "b2")], f.repo, NOW);
  assert.equal(f.settings.digest, "alertas");
  assert.match(f.sent.at(-1)!.body, /só alertas/);
  await handleOwnerMessages([msg("5548999990000", "pendentes", "b3")], f.repo, NOW);
  assert.equal(f.sent.at(-1)!.kind, "buttons");
  assert.deepEqual(f.sent.at(-1)!.buttons, [`aprovar:${C1}`, `ver:${C1}`, `pular:${C1}`]);
  assert.ok(f.notified.has(C1));
  await handleOwnerMessages([msg("5548999990000", "Ver mensagem", "b4", `ver:${C1}`)], f.repo, NOW);
  assert.match(f.sent.at(-1)!.body, /sentimos sua falta/);
  await handleOwnerMessages([msg("5548999990000", "Aprovar", "b5", `aprovar:${C1}`)], f.repo, NOW);
  assert.deepEqual(f.decisions, [`aprovar:${C1}:+5548999990000`]);
  assert.match(f.sent.at(-1)!.body, /Aprovada ✅ \*Volta, sumido\*/);
  await handleOwnerMessages([msg("5548999990000", "Aprovar", "b6", `aprovar:${C1}`)], f.repo, NOW);
  assert.match(f.sent.at(-1)!.body, /já foi decidida/);
  await handleOwnerMessages([msg("5548999990000", "Aprovar", "b7", `aprovar:${C2}`)], f.repo, NOW);
  assert.match(f.sent.at(-1)!.body, /Não achei essa campanha/);
});

test("copiloto: \"aprovar\" sozinho só vale com uma campanha pendente; aprovações desligadas não aprovam", async () => {
  const f = fakes();
  await handleOwnerMessages([msg("5548999990000", "aprovar", "c1")], f.repo, NOW);
  assert.equal(f.campaigns[0].status, "agendada");
  const g = fakes({ approvals: false });
  await handleOwnerMessages([msg("5548999990000", "Aprovar", "c2", `aprovar:${C1}`)], g.repo, NOW);
  assert.equal(g.decisions.length, 0);
  assert.match(g.sent.at(-1)!.body, /aprovações pelo WhatsApp estão desligadas/);
});

test("copiloto: fora da janela de 24h usa o modelo aprovado ou espera", async () => {
  const f = fakes({ lastInboundAt: "2026-11-20T10:00:00Z" });
  assert.equal(await say(f.repo, f.settings, (await f.repo.sender("WS"))!, NOW, "resumo_diario", "Resumo *de hoje*\n2 pedidos"), false);
  assert.equal(f.sent.length, 0);
  assert.deepEqual(f.log, ["resumo_diario:aguardando_janela"]);
  const g = fakes({ lastInboundAt: "2026-11-20T10:00:00Z", noticeTemplate: "forma_copiloto_aviso" });
  assert.equal(await say(g.repo, g.settings, (await g.repo.sender("WS"))!, NOW, "resumo_diario", "Resumo *de hoje*\n2 pedidos"), true);
  assert.deepEqual(g.sent[0], { kind: "template", to: "5548999990000", body: "forma_copiloto_aviso", params: ["Marcos", "Resumo de hoje · 2 pedidos"] });
});

test("copiloto: rodada diária manda aprovação uma vez e o resumo uma vez por dia", async () => {
  const f = fakes({ lastInboundAt: new Date(NOW.getTime() - 3_600_000).toISOString() });
  const r1 = await runCopilotCron(f.repo, NOW);
  assert.deepEqual(r1, [{ workspace: "WS", sent: ["aprovacao:1", "diario"] }]);
  assert.equal(f.sent[0].kind, "buttons");
  assert.match(f.sent[1].body, /Resumo de hoje/);
  assert.equal(f.settings.lastDailyOn, "2026-12-01");
  const r2 = await runCopilotCron(f.repo, new Date(NOW.getTime() + 60_000));
  assert.deepEqual(r2, [{ workspace: "WS", sent: [] }], "nada repetido na mesma noite");
  const g = fakes({ lastInboundAt: null, noticeTemplate: "forma_copiloto_aviso" });
  const r3 = await runCopilotCron(g.repo, NOW);
  assert.deepEqual(r3[0].sent, ["aviso_aprovacao", "diario"]);
  assert.match(g.sent[0].params![1], /Volta, sumido\. Responda pendentes/);
  assert.equal(g.notified.size, 0, "botões só quando o dono responder");
});

test("webhook: botões trazem o id e o copiloto recebe as mensagens depois de guardar", async () => {
  const body = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ id: "W", changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN1" }, messages: [
      { from: "5548999990000", id: "wamid.B1", timestamp: "1795800000", type: "interactive", interactive: { type: "button_reply", button_reply: { id: `aprovar:${C1}`, title: "Aprovar" } } },
      { from: "5548999990000", id: "wamid.B2", timestamp: "1795800001", type: "button", button: { text: "Ver", payload: "pendentes" } },
    ] } }] }],
  });
  const ev = parseWebhook(JSON.parse(body));
  assert.equal((ev[0] as Extract<WebhookEvent, { type: "message" }>).payload, `aprovar:${C1}`);
  assert.equal((ev[1] as Extract<WebhookEvent, { type: "message" }>).payload, "pendentes");
  const order: string[] = [];
  const sig = `sha256=${createHmac("sha256", "s").update(body).digest("hex")}`;
  const res = await handleEvent(new Request("https://x.test/w", { method: "POST", body, headers: { "x-hub-signature-256": sig } }), { META_APP_SECRET: "s" },
    async () => { order.push("store"); }, async (m) => { order.push(`copilot:${m.length}`); });
  assert.equal(res.status, 200);
  assert.deepEqual(order, ["store", "copilot:2"]);
  const failing = await handleEvent(new Request("https://x.test/w", { method: "POST", body, headers: { "x-hub-signature-256": sig } }), { META_APP_SECRET: "s" },
    async () => { order.push("store"); }, async () => { throw new Error("boom"); });
  assert.equal(failing.status, 200, "erro do copiloto não faz a Meta reenviar");
});
