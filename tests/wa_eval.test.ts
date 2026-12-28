import { test } from "node:test";
import assert from "node:assert/strict";
import { casesFor, judge, LEVE_CASES, runBattery, runCase, type EvalCase } from "../src/server/wa-eval";
import type { Brain, Turn, WaRepo, WaSettings } from "../src/server/wa-agent";

const S: WaSettings = { workspaceId: "ws", mode: "test", testNumbers: [], catalogClient: "leveamesa", teamNote: null };
const turn = (t: Partial<Turn>): Turn => ({ reply: "", cart: [], stage: "duvida", handoff: false, photos: [], ask_category: false, menu_filter: null, suggest_pack: false, check_place: null, offer_repeat: false, ask: null, ...t } as Turn);
const brainSaying = (t: Partial<Turn>, seen: string[] = []): Brain => async (i) => { seen.push(i.messages.at(-1)!.content); return { data: turn(t), usage: { input: 10, output: 5 } }; };
function realRepo() {
  const touched: string[] = [];
  const no = (name: string) => async () => { touched.push(name); throw new Error(`a bateria não pode usar ${name}`); };
  const repo = {
    workspaceForPhoneNumber: no("workspaceForPhoneNumber"), settings: no("settings"), copilotOwnerPhone: no("copilotOwnerPhone"), conversation: no("conversation"),
    logInbound: no("logInbound"), history: no("history"), logOutbound: no("logOutbound"), update: no("update"), sender: no("sender"), budgetOk: no("budgetOk"), notifyTeam: no("notifyTeam"),
    menu: async () => [{ name: "Sopa Detox", price: 20, category: "cremes_sopas", tags: ["vegano"] }],
    recordUsage: async () => { touched.push("recordUsage"); },
    locate: async (a: string) => (/matoso/i.test(a) ? { ok: true as const, point: { lat: -22.913, lng: -43.213 }, label: "" } : { ok: false as const, why: "not_found" as const }),
    locateArea: async () => ({ ok: true as const, point: { lat: -22.913 + 3 / 111.195, lng: -43.213 }, label: "Tijuca", kind: "bairro" as const }),
  } as unknown as WaRepo;
  return { repo, touched };
}

test("julgamento: o que falta, o que não podia dizer e o repasse indevido para a equipe", () => {
  const c: EvalCase = { id: "x", group: "g", ask: "aceita green card?", must: ["sim|aceitamos"], mustNot: ["não tenho essa informação"], handoff: false, why: "" };
  assert.deepEqual(judge(c, "Aceitamos todos os vales!", "replied"), []);
  assert.deepEqual(judge(c, "Green Card eu não tenho essa informação aqui.", "replied"), ["faltou: sim|aceitamos", 'não podia dizer: "não tenho essa informação"']);
  assert.deepEqual(judge(c, "Sim!", "handoff"), ["passou para a equipe sem precisar"]);
  assert.deepEqual(judge({ ...c, must: [], mustNot: [], handoff: true }, "ok", "replied"), ["devia ter passado para a equipe"]);
});

test("a bateria roda no atendente real numa conversa de mentira: não envia, não grava e não avisa a equipe", async () => {
  const { repo, touched } = realRepo();
  const seen: string[] = [];
  const area = LEVE_CASES.find((c) => c.id === "area-tijuca")!;
  const r = await runCase(area, repo, S, brainSaying({ reply: "Olha só 😊", check_place: "Tijuca" }, seen));
  assert.equal(r.ok, true, r.failed.join("; "));
  assert.match(r.reply, /^Entregamos sim em \*Tijuca\*!.*R\$\s?6,90/s);
  assert.deepEqual(touched, ["recordUsage"], "só o gasto do modelo é registrado de verdade");
  // resposta que empurra para a equipe: reprova, com o motivo
  const bad = await runCase(area, repo, S, brainSaying({ reply: "Sobre entrega na Tijuca, não tenho essa informação aqui, então a equipe confirma." }));
  assert.equal(bad.ok, false);
  assert.ok(bad.failed.some((f) => /faltou: entregamos sim em/.test(f)) && bad.failed.some((f) => /não podia dizer/.test(f)));
  // cliente que volta: o estado diz que o cupom não vale
  const back: string[] = [];
  await runCase(LEVE_CASES.find((c) => c.id === "cupom-repetido")!, repo, S, brainSaying({ reply: "O PEDIDO1 vale só para a primeira compra." }, back));
  assert.match(back[0], /cupom PEDIDO1: indisponível/);
});

test("bateria: uma por empresa, ids únicos, expressões válidas; uma falha ao rodar vira reprovação, não derruba o resto", async () => {
  assert.ok(casesFor(S).length >= 40);
  assert.equal(casesFor({ catalogClient: null, flow: null }).length, 0, "empresa sem bateria definida");
  assert.equal(new Set(LEVE_CASES.map((c) => c.id)).size, LEVE_CASES.length);
  for (const c of LEVE_CASES) for (const m of [...(c.must ?? []), ...(c.mustNot ?? [])]) assert.doesNotThrow(() => new RegExp(m, "is"), `${c.id}: ${m}`);
  const { repo } = realRepo();
  let n = 0;
  const flaky: Brain = async () => { if (++n === 2) throw new Error("modelo fora do ar"); return { data: turn({ reply: "Aceitamos todos os vales, sim!" }), usage: { input: 1, output: 1 } }; };
  const rs = await runBattery(LEVE_CASES.filter((c) => ["green-card", "alelo", "saudacao"].includes(c.id)), repo, S, flaky, 1);
  assert.deepEqual(rs.map((r) => r.ok), [true, false, true]);
  assert.ok(rs[1].failed.length > 0);
});

test("disparo por chave: sem chave, chave errada ou revogada não roda nada", async () => {
  const { panelGET } = await import("../src/server/wa-panel");
  const { createHash } = await import("node:crypto");
  const WS = "73033b62-616f-4a97-a2cc-4e4a09358e80", KEY = "k".repeat(48);
  const old = { fetch: globalThis.fetch, url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
  process.env.SUPABASE_URL = "https://db.test"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service";
  const asked: string[] = [];
  let rows: unknown[] = [{ key_hash: createHash("sha256").update(KEY).digest("hex") }];
  globalThis.fetch = (async (u: string) => { asked.push(String(u)); return { ok: true, status: 200, json: async () => (String(u).includes("wa_eval_keys") ? rows : []) }; }) as unknown as typeof fetch;
  try {
    const get = (qs: string) => panelGET(new Request(`https://app.test/api/whatsapp/eval-run?${qs}`), "eval-run");
    assert.equal((await get(`ws=${WS}`)).status, 403);
    assert.equal((await get(`ws=${WS}&key=${"x".repeat(48)}`)).status, 403);
    assert.equal((await get(`ws=not-a-uuid&key=${KEY}`)).status, 403);
    assert.ok(!asked.some((u) => u.includes("wa_eval_runs")), "nenhuma rodada é aberta sem a chave certa");
    assert.match(asked.find((u) => u.includes("wa_eval_keys"))!, /revoked_at=is\.null/, "chave revogada não é lida");
    rows = [];
    assert.equal((await get(`ws=${WS}&key=${KEY}`)).status, 403, "workspace sem chave");
  } finally { globalThis.fetch = old.fetch; process.env.SUPABASE_URL = old.url; process.env.SUPABASE_SERVICE_ROLE_KEY = old.key; }
});

test("fonte única: o atendente lê os fatos gravados para a empresa; sem nenhum gravado, valem os de partida", async () => {
  const { factsOf, LEVE_FACTS, systemPrompt, systemRules } = await import("../src/server/wa-agent");
  const base = { catalogClient: "leveamesa", teamNote: null, flow: null } as const;
  assert.equal(factsOf(base), LEVE_FACTS);
  assert.match(systemPrompt([], base), /- Vales: Aceitamos TODOS os vales/);
  const mine = [{ topic: "Vales", body: "Não aceitamos mais vale-refeição.", source: "Vinicius, 02/01/2027" }];
  const p = systemPrompt([], { ...base, facts: mine });
  assert.match(p, /- Vales: Não aceitamos mais vale-refeição\./);
  assert.ok(!/TODOS os vales/.test(p), "o que foi gravado substitui o texto de partida, sem sobrar regra antiga");
  assert.deepEqual(factsOf({ catalogClient: null, flow: null }), []);
  const rules = systemRules(base).map((r) => `${r.topic}: ${r.body}`).join("\n");
  assert.match(rules, /Taxa de entrega: .*até 6 km R\$\s?6,90; de 6 a 10 km R\$\s?9,90; de 10 a 20 km sem taxa; acima de 20 km a equipe decide\. Grátis em pedidos a partir de R\$\s?200,00\./);
  assert.match(rules, /Pedido mínimo: R\$\s?35,00 até 10 km; R\$\s?300,00 de 10 a 20 km/);
  assert.match(rules, /Desconto por quantidade: 10 pratos ou mais: 10%; 15 pratos ou mais: 15%/);
  assert.deepEqual(systemRules({ catalogClient: null, flow: null }).map((r) => r.topic), ["Entrega grátis"]);
});

test("'Quero este' abre o cardápio com o prato marcado: link, página e formato do cartão", async () => {
  const { menuLinkWith, carouselIntro } = await import("../src/server/wa-agent");
  const { initialCart } = await import("../src/menu-page/logic");
  const { WhatsAppCloudClient } = await import("../src/server/whatsapp/client");
  const page = "https://app.agentsbyforma.com/cardapio.html";
  assert.equal(menuLinkWith(page, "c98"), `${page}?add=C98`);
  assert.equal(menuLinkWith(page, "C7", [{ id: "C99", qty: 2 }, { id: "C7", qty: 3 }]), `${page}?add=C7:3,C99:2`, "o prato tocado vem primeiro e o que já estava no pedido continua");
  const products = [{ key: "k0", code: "C99" }, { key: "k1", code: "c98" }, { key: "k2", code: "C7" }];
  assert.deepEqual(initialCart("?add=C98", products), [{ key: "k1", qty: 1 }]);
  assert.deepEqual(initialCart("?add=C7:3,C99:2,ZZ9,C7", products), [{ key: "k2", qty: 3 }, { key: "k0", qty: 2 }], "código que não existe é ignorado; repetido conta uma vez");
  assert.deepEqual(initialCart("?tag=low_carb", products), []);
  assert.deepEqual(initialCart("?add=<script>,C99:999", products), []);
  assert.equal(carouselIntro("Temos sim!", { layout: true, count: 3, frozen: "❄️ Pratos congelados · Entrega em até 2 dias úteis." }), "Temos sim!\n\n❄️ Pratos congelados · Entrega em até 2 dias úteis.\n\n👇 Confira as opções abaixo!");
  assert.equal(carouselIntro("Separei opções de frango 👇"), "Separei opções de frango 👇\nToque em *Quero este* ou me peça o cardápio completo.", "outros clientes seguem com o texto de antes");
  assert.equal(menuLinkWith(page, null), page);
  assert.equal(menuLinkWith(page, null, [{ id: "C99", qty: 2 }]), `${page}?add=C99:2`);
  let sent: any = null;
  const f = (async (_u: string, i?: RequestInit) => { sent = JSON.parse(String(i?.body)); return new Response(JSON.stringify({ messages: [{ id: "w" }] }), { status: 200 }); }) as unknown as typeof fetch;
  const c = new WhatsAppCloudClient({ phoneNumberId: "1", wabaId: "2", accessToken: "t" }, f as never);
  await c.sendCarousel("5521999999999", "Opções", [{ image: "https://x/a.jpg", body: "A", buttonId: "add:C1", buttonTitle: "Quero este", url: `${page}?add=C1` }, { image: "https://x/b.jpg", body: "B", buttonId: "add:C2", buttonTitle: "Quero este", url: `${page}?add=C2` }]);
  assert.deepEqual(sent.interactive.action.cards.map((k: any) => k.action), [{ name: "cta_url", parameters: { display_text: "Quero este", url: `${page}?add=C1` } }, { name: "cta_url", parameters: { display_text: "Quero este", url: `${page}?add=C2` } }]);
  await c.sendCarousel("5521999999999", "Opções", [{ image: "https://x/a.jpg", body: "A", buttonId: "add:C1", buttonTitle: "Quero este", url: `${page}?add=C1` }, { image: "https://x/b.jpg", body: "B", buttonId: "add:C2", buttonTitle: "Quero este" }]);
  assert.ok(sent.interactive.action.cards.every((k: any) => k.action.buttons?.[0]?.type === "quick_reply"), "um cartão sem link: todos vão como botão de resposta (a Meta exige o mesmo tipo)");
});

test("horário de atendimento da Leve à Mesa: o sistema diz à IA se está dentro ou fora do horário", async () => {
  const { openStatus, LEVE_HOURS, stateLine, hoursOf } = await import("../src/server/wa-agent");
  const at = (iso: string) => openStatus(LEVE_HOURS, new Date(iso)).text;
  // 20/12/2026 é domingo; horários em Brasília (UTC−3)
  assert.equal(at("2026-12-21T00:14:00Z"), "FORA do horário de atendimento (hoje foi das 11h às 17h; reabre amanhã às 9h)", "domingo 21h14, o caso do Vinicius");
  assert.equal(at("2026-12-20T18:00:00Z"), "DENTRO do horário de atendimento (hoje até as 17h)", "domingo 15h");
  assert.equal(at("2026-12-20T20:00:00Z"), "FORA do horário de atendimento (hoje foi das 11h às 17h; reabre amanhã às 9h)", "domingo 17h em ponto já fechou");
  assert.equal(at("2026-12-20T12:30:00Z"), "FORA do horário de atendimento (hoje abre às 11h e vai até as 17h)", "domingo 9h30");
  assert.equal(at("2026-12-22T00:30:00Z"), "DENTRO do horário de atendimento (hoje até as 22h)", "segunda 21h30");
  assert.equal(at("2026-12-25T21:00:00Z"), "FORA do horário de atendimento (hoje foi das 9h às 17h; reabre amanhã às 11h)", "sexta 18h");
  assert.match(stateLine(null, [], null, null, true, LEVE_HOURS), /agora: .*(DENTRO|FORA) do horário de atendimento/);
  assert.doesNotMatch(stateLine(null, []), /horário de atendimento/, "outros clientes não recebem essa linha");
  assert.equal(hoursOf({ catalogClient: "outra", flow: null } as never), null);
});

test("bateria automática: uma rodada por versão publicada, sem rodar na versão antiga e com limite por dia", async () => {
  const { autoPlan, panelGET } = await import("../src/server/wa-panel");
  const now = Date.parse("2026-12-24T22:00:00Z");
  const ago = (min: number) => new Date(now - min * 60_000).toISOString();
  assert.deepEqual(autoPlan(null, [], now), { kind: "no_build" });
  assert.deepEqual(autoPlan("abc1234", [], now), { kind: "start" });
  assert.deepEqual(autoPlan("abc1234", [{ id: "r1", created_at: ago(5), finished_at: ago(2), build: "abc1234" }], now), { kind: "done", id: "r1" }, "versão que já rodou só devolve o placar");
  assert.deepEqual(autoPlan("abc1234", [{ id: "r2", created_at: ago(3), finished_at: null, build: "abc1234" }], now), { kind: "continue", id: "r2" });
  assert.deepEqual(autoPlan("abc1234", [{ id: "r3", created_at: ago(90), finished_at: null, build: "abc1234" }], now), { kind: "start" }, "rodada parada há mais de 30 minutos é refeita");
  assert.deepEqual(autoPlan("new5678", [{ id: "r1", created_at: ago(5), finished_at: ago(2), build: "abc1234" }], now), { kind: "start" }, "versão nova, rodada nova");
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `x${i}`, created_at: ago(10 + i), finished_at: ago(5 + i), build: `old${i}` }));
  assert.deepEqual(autoPlan("new5678", many, now), { kind: "limit" });
  assert.deepEqual(autoPlan("new5678", many.slice(0, 19), now), { kind: "start" }, "limite de 20 por dia desde 28/12/2026");
  // o servidor não roda nada quando quem chama espera outra versão, nem com workspace inválido
  const old = { fetch: globalThis.fetch, url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, sha: process.env.VERCEL_GIT_COMMIT_SHA };
  process.env.SUPABASE_URL = "https://db.test"; process.env.SUPABASE_SERVICE_ROLE_KEY = "service"; process.env.VERCEL_GIT_COMMIT_SHA = "abc1234def";
  const asked: string[] = [];
  globalThis.fetch = (async (u: string) => { asked.push(String(u)); return { ok: true, status: 200, json: async () => [] }; }) as unknown as typeof fetch;
  try {
    const get = (qs: string) => panelGET(new Request(`https://app.test/api/whatsapp/eval-auto?${qs}`), "eval-auto");
    const wait = await get("ws=73033b62-616f-4a97-a2cc-4e4a09358e80&build=fff0000");
    assert.equal(wait.status, 409);
    assert.deepEqual(await wait.json(), { build: "abc1234", waiting: true });
    assert.equal((await get("ws=nao-e-uuid")).status, 403);
    assert.equal(asked.length, 0, "nada é consultado nem rodado nesses casos");
  } finally { globalThis.fetch = old.fetch; process.env.SUPABASE_URL = old.url; process.env.SUPABASE_SERVICE_ROLE_KEY = old.key; if (old.sha === undefined) delete process.env.VERCEL_GIT_COMMIT_SHA; else process.env.VERCEL_GIT_COMMIT_SHA = old.sha; }
});
