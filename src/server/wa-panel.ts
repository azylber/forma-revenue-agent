// Painel Sales → WhatsApp (servidor). Toda chamada confere o usuário e o papel no workspace.
// - status / conversations / messages: qualquer membro com o agente Sales ativo;
// - connect / disconnect / settings: owner ou admin (o token do System User é criptografado aqui e nunca volta ao navegador);
// - reply / conversation: owner, admin ou operator. Resposta da equipe só dentro da janela de 24h do cliente.
import { createHash, timingSafeEqual } from "node:crypto";
import { authorize, body, Db, env, HttpError, handle, json, type Ctx } from "./agents/http";
import { encryptSecret } from "./crypto";
import { mapTemplateStatus, MetaApiError, WhatsAppCloudClient } from "./whatsapp/client";
import { decryptSecret } from "./crypto";
import { normalizeBrazilPhone } from "../domain/phone";
import { attendantFlowOf, catalogClientOf, chunks, claudeBrain, LEVE_FACTS, orderLinkSig, systemRules, waRepoFromEnv, type ConvStatus } from "./wa-agent";
import { casesFor, runBattery, VOICE_CASES, type EvalResult } from "./wa-eval";
import { parseVoice } from "../domain/voice";
import { parseMenu } from "../domain/flow-templates";
import { copilotRepoFromEnv } from "./copilot";

const WINDOW_MS = 24 * 3_600_000 - 5 * 60_000;
const MANAGE = ["owner", "admin"];
const OPERATE = ["owner", "admin", "operator"];
const need = (c: Ctx, roles: string[]) => { if (!roles.includes(c.role)) throw new HttpError(403, "your role can't do this"); };
const isId = (s: unknown) => typeof s === "string" && /^\d{5,25}$/.test(s);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const audit = (c: Ctx, action: string, data: Record<string, unknown> = {}) =>
  c.db.insert("audit_logs", { workspace_id: c.ws, actor_id: c.userId, actor_type: "user", action, target: "whatsapp", data }).catch(() => undefined);

interface IntegrationRow { status: string; config: { phone_number_id?: string; waba_id?: string; display_phone?: string; verified_name?: string; quality?: string }; last_checked_at: string | null; last_error: string | null }
interface SettingsRow { mode: "off" | "test" | "live"; test_numbers: string[]; team_note: string | null; catalog_client: string | null; team_phone: string | null; team_template: string | null; team_template_status: string | null }

export const TEAM_TEMPLATE = "aviso_atendimento_forma";
export const teamTemplateBody = (business: string) => `${business.slice(0, 60)}: novo aviso do atendimento no WhatsApp, {{1}}. Responda pelo painel da Forma.`;

/** Cliente da Meta com o token guardado (só no servidor). */
async function metaClient(c: Ctx, f: typeof fetch = fetch) {
  const [i] = await c.db.select<{ status: string; config: { phone_number_id?: string; waba_id?: string; verified_name?: string }; secret_ciphertext: string | null }>(`integrations?workspace_id=eq.${c.ws}&provider=eq.whatsapp&select=status,config,secret_ciphertext`);
  if (i?.status !== "conectado" || !i.secret_ciphertext || !i.config.phone_number_id || !i.config.waba_id) throw new HttpError(400, "Conecte o WhatsApp primeiro.");
  return { client: new WhatsAppCloudClient({ phoneNumberId: i.config.phone_number_id, wabaId: i.config.waba_id, accessToken: decryptSecret(i.secret_ciphertext, c.ws).trim() }, f as never), business: i.config.verified_name || "Atendimento" };
}

async function settingsOf(c: Ctx): Promise<SettingsRow> {
  const [r] = await c.db.select<SettingsRow>(`wa_agent_settings?workspace_id=eq.${c.ws}&select=mode,test_numbers,team_note,catalog_client,team_phone,team_template,team_template_status`);
  return r ?? { mode: "off", test_numbers: [], team_note: null, catalog_client: null, team_phone: null, team_template: null, team_template_status: null };
}

async function hasFlowMenu(c: Ctx) {
  const f = await attendantFlowOf(c.db, c.ws);
  return f?.status === "active" && typeof f.params.menu === "string" && parseMenu(f.params.menu).items.length > 0;
}

/** A bateria de perguntas gasta chamadas do modelo e mostra o que ainda falha: só a equipe da Forma roda e vê. */
async function needStaff(c: Ctx) {
  const rows = await c.db.select<{ role: string }>(`agency_staff?user_id=eq.${c.userId}&select=role`);
  if (!rows.length) throw new HttpError(403, "Só a equipe da Forma roda a bateria de perguntas.");
}
interface FactRow { id: string; topic: string; body: string; source: string | null; decided_on: string | null; active: boolean; position: number; updated_at: string }
const FACT_COLS = "id,topic,body,source,decided_on,active,position,updated_at";
interface EvalRun { id: string; created_at: string; finished_at: string | null; total: number; done: number; passed: number; results: EvalResult[]; build: string | null }
const EVAL_BATCH = 5;
const RUN_COLS = "id,created_at,finished_at,total,done,passed,results,build";

/** Um passo da bateria: roda o próximo lote de perguntas da rodada (ou abre uma rodada nova) e guarda o resultado. */
async function evalStep(db: Db, ws: string, by: string | null, runId: string | null, batchSize: number, f: typeof fetch = fetch) {
  const repo = waRepoFromEnv(process.env, f);
  const s = repo ? await repo.settings(ws) : null;
  if (!repo || !s) throw new HttpError(400, "O atendente do WhatsApp não está configurado neste workspace.");
  const cases = casesFor(s);
  if (!cases.length) throw new HttpError(400, "Ainda não há bateria de perguntas para esta empresa.");
  let run: EvalRun;
  if (runId) run = await db.one<EvalRun>(`wa_eval_runs?workspace_id=eq.${ws}&id=eq.${runId}&select=${RUN_COLS}`);
  else [run] = await db.insert<EvalRun>("wa_eval_runs", { workspace_id: ws, created_by: by, total: cases.length, build: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null });
  // Uma rodada é feita em lotes pequenos, um por chamada, para caber no tempo de uma função.
  const batch = cases.slice(run.done, run.done + batchSize);
  const fresh = batch.length ? await runBattery(batch, repo, s, claudeBrain, 4) : [];
  const results = [...(run.results ?? []), ...fresh];
  const done = results.length, passed = results.filter((r) => r.ok).length;
  await db.update("wa_eval_runs", `id=eq.${run.id}`, { results, done, passed, ...(done >= run.total ? { finished_at: new Date().toISOString() } : {}) });
  return { run: run.id, total: run.total, done, passed, results: fresh };
}

/** Botão "Enviar para a equipe": registra que o cliente tocou e abre o WhatsApp da equipe com a mensagem pronta.
 *  O endereço é assinado pelo servidor e só leva ao link guardado para aquela conversa (nunca a um destino livre). */
async function orderGo(q: URLSearchParams, ua: string): Promise<Response> {
  const id = q.get("c") ?? "", sig = q.get("s") ?? "";
  const e = env();
  const want = orderLinkSig(id, e.service);
  if (!UUID.test(id) || sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) throw new HttpError(404, "not found");
  const db = new Db(e.url, e.service);
  const [c] = await db.select<{ order_link: string | null; order_sent_at: string | null }>(`wa_conversations?id=eq.${id}&select=order_link,order_sent_at`);
  if (!c?.order_link || !/^https:\/\/wa\.me\/\d{8,15}\?text=/.test(c.order_link)) throw new HttpError(404, "not found");
  // Robôs que abrem o link para montar prévia (os da própria Meta, por exemplo) não são o cliente tocando no botão.
  const robot = !ua || /facebookexternalhit|facebot|whatsapp|bot\b|crawler|spider|preview|curl|python|node-fetch/i.test(ua);
  if (!c.order_sent_at && !robot) await db.update("wa_conversations", `id=eq.${id}`, { order_sent_at: new Date().toISOString() });
  return new Response(null, { status: 302, headers: { location: c.order_link, "cache-control": "no-store" } });
}

/** Disparo da bateria por chave (sem login), para rodar logo depois de uma publicação. A chave só serve para isto:
 *  rodar as perguntas e saber quantas passaram. Fica guardada só como hash, vale para um workspace e tem limite
 *  de rodadas por dia. As respostas em si só saem pelo painel (equipe da Forma) ou pelo banco. */
const EVAL_RUNS_PER_DAY = 8;
async function evalByKey(q: URLSearchParams): Promise<Response> {
  const ws = q.get("ws") ?? "", key = q.get("key") ?? "";
  if (!UUID.test(ws) || key.length < 40 || key.length > 200) throw new HttpError(403, "forbidden");
  const e = env();
  const db = new Db(e.url, e.service);
  const [row] = await db.select<{ key_hash: string }>(`wa_eval_keys?workspace_id=eq.${ws}&revoked_at=is.null&select=key_hash`);
  const got = createHash("sha256").update(key).digest(), want = Buffer.from(row?.key_hash ?? "", "hex");
  if (!row || want.length !== got.length || !timingSafeEqual(got, want)) throw new HttpError(403, "forbidden");
  // Continua a rodada aberta há pouco; senão abre outra, dentro do limite do dia.
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const recent = await db.select<{ id: string; created_at: string; finished_at: string | null }>(`wa_eval_runs?workspace_id=eq.${ws}&created_at=gte.${since}&select=id,created_at,finished_at&order=created_at.desc`);
  const open = recent.find((r) => !r.finished_at && Date.now() - Date.parse(r.created_at) < 30 * 60_000);
  if (!open && recent.length >= EVAL_RUNS_PER_DAY) throw new HttpError(429, "limite de rodadas por dia atingido");
  const r = await evalStep(db, ws, null, open?.id ?? null, 8);
  return json({ run: r.run, total: r.total, done: r.done, passed: r.passed, finished: r.done >= r.total });
}

/**
 * Bateria automática depois de cada publicação (Adriano, 24/12/2026): uma rodada por versão publicada, e só uma.
 * Não precisa de chave porque não dá para abusar: a versão que já tem rodada só devolve o placar (custo zero), e há um
 * limite de rodadas por dia. Devolve só o placar e os nomes das perguntas que falharam; as respostas ficam no painel.
 */
/** 20 desde 28/12/2026 (Adriano): num dia de muitos ajustes as 12 acabaram e uma correção ficou esperando. */
const AUTO_RUNS_PER_DAY = 20;
type AutoRun = { id: string; created_at: string; finished_at: string | null; build: string | null };
export function autoPlan(build: string | null, runs: AutoRun[], now = Date.now()): { kind: "no_build" | "limit" | "start" } | { kind: "done" | "continue"; id: string } {
  if (!build) return { kind: "no_build" };
  const mine = runs.filter((r) => r.build === build);
  const done = mine.find((r) => r.finished_at);
  if (done) return { kind: "done", id: done.id };
  const open = mine.find((r) => now - Date.parse(r.created_at) < 30 * 60_000);
  if (open) return { kind: "continue", id: open.id };
  // As rodadas de comparação de voz (versão terminada em ":voz-…") têm limite próprio e não gastam as da bateria.
  return runs.filter((r) => !(r.build ?? "").includes(":voz-") && now - Date.parse(r.created_at) < 24 * 3_600_000).length >= AUTO_RUNS_PER_DAY ? { kind: "limit" } : { kind: "start" };
}
async function evalAuto(q: URLSearchParams): Promise<Response> {
  const ws = q.get("ws") ?? "";
  if (!UUID.test(ws)) throw new HttpError(403, "forbidden");
  const e = env();
  const db = new Db(e.url, e.service);
  const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;
  // Quem chama diz qual versão espera: enquanto a publicação nova não está no ar, nada roda (e nada é cobrado) na antiga.
  const want = q.get("build");
  if (want && want.slice(0, 7) !== build) return json({ build, waiting: true }, 409);
  const runs = await db.select<AutoRun>(`wa_eval_runs?workspace_id=eq.${ws}&select=id,created_at,finished_at,build&order=created_at.desc&limit=40`);
  const plan = autoPlan(build, runs);
  if (plan.kind === "no_build") throw new HttpError(400, "versão publicada desconhecida");
  if (plan.kind === "limit") throw new HttpError(429, "limite de rodadas por dia atingido");
  if (plan.kind !== "done") await evalStep(db, ws, null, plan.kind === "continue" ? plan.id : null, 8);
  const [run] = plan.kind === "done"
    ? await db.select<EvalRun>(`wa_eval_runs?id=eq.${plan.id}&select=${RUN_COLS}`)
    : await db.select<EvalRun>(`wa_eval_runs?workspace_id=eq.${ws}&build=eq.${build}&select=${RUN_COLS}&order=created_at.desc&limit=1`);
  return json({ build, run: run.id, total: run.total, done: run.done, passed: run.passed, finished: run.done >= run.total, failed: (run.results ?? []).filter((r) => !r.ok).map((r) => r.id) });
}

/** Comparação do jeito de falar: as mesmas 50 conversas simuladas com a ficha de voz desligada (mode=off) e ligada
 *  (mode=on), sem tocar em conversa de cliente e sem ligar a ficha. Uma rodada de cada por versão publicada, em lotes;
 *  no máximo 6 rodadas de voz por dia. Sem chave, como a bateria automática: só roda na versão que quem chama espera. */
const VOICE_RUNS_PER_DAY = 10;
const LEVE_TOTAL = casesFor({ catalogClient: "leveamesa", flow: null } as never).length;
async function evalVoice(q: URLSearchParams): Promise<Response> {
  const ws = q.get("ws") ?? "", mode = q.get("mode") === "on" ? "on" : "off";
  if (!UUID.test(ws)) throw new HttpError(403, "forbidden");
  const e = env();
  const db = new Db(e.url, e.service);
  const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null;
  if (!build) throw new HttpError(400, "versão publicada desconhecida");
  const want = q.get("build");
  if (!want || want.slice(0, 7) !== build) return json({ build, waiting: true }, 409);
  // suite=regras: a bateria de regras inteira com a ficha de voz ligada, antes de ligar a ficha para os clientes.
  const rules = q.get("suite") === "regras";
  const label = rules ? `${build}:voz-regras` : `${build}:voz-${mode}`;
  const runs = await db.select<AutoRun>(`wa_eval_runs?workspace_id=eq.${ws}&select=id,created_at,finished_at,build&order=created_at.desc&limit=60`);
  let run = (await db.select<EvalRun>(`wa_eval_runs?workspace_id=eq.${ws}&build=eq.${encodeURIComponent(label)}&select=${RUN_COLS}&order=created_at.desc&limit=1`))[0];
  if (!run) {
    if (runs.filter((r) => (r.build ?? "").includes(":voz-") && Date.now() - Date.parse(r.created_at) < 24 * 3_600_000).length >= VOICE_RUNS_PER_DAY) throw new HttpError(429, "limite de comparações de voz por dia atingido");
    [run] = await db.insert<EvalRun>("wa_eval_runs", { workspace_id: ws, created_by: null, total: rules ? LEVE_TOTAL : VOICE_CASES.length, build: label });
  }
  if (run.done < run.total) {
    const repo = waRepoFromEnv(process.env);
    const s0 = repo ? await repo.settings(ws) : null;
    if (!repo || !s0) throw new HttpError(400, "O atendente do WhatsApp não está configurado neste workspace.");
    const [row] = mode === "on" || rules ? await db.select<{ card: unknown }>(`agent_voice?workspace_id=eq.${ws}&agent_id=eq.sales&select=card&limit=1`) : [];
    const voice = mode === "on" || rules ? parseVoice(row?.card) : null;
    if ((mode === "on" || rules) && !voice) throw new HttpError(400, "Não há ficha de voz gravada para este atendente.");
    const fresh = await runBattery((rules ? casesFor(s0) : VOICE_CASES).slice(run.done, run.done + 10), repo, { ...s0, voice }, claudeBrain, 5);
    const results = [...(run.results ?? []), ...fresh];
    await db.update("wa_eval_runs", `id=eq.${run.id}`, { results, done: results.length, passed: results.filter((r) => r.ok).length, ...(results.length >= run.total ? { finished_at: new Date().toISOString() } : {}) });
    run = { ...run, results, done: results.length };
  }
  return json({ build, mode, run: run.id, total: run.total, done: run.done, finished: run.done >= run.total });
}

export function panelGET(req: Request, action: string): Promise<Response> {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    if (action === "eval-run") return evalByKey(q);
    if (action === "eval-auto") return evalAuto(q);
    if (action === "eval-voice") return evalVoice(q);
    if (action === "go") return orderGo(q, req.headers.get("user-agent") ?? "");
    const c = await authorize(req, q.get("ws"), "sales", false);
    if (action === "facts") {
      // Fonte única do atendente: o que ele sabe (editável) e as regras que o sistema aplica com conta (só leitura).
      const rows = await c.db.select<FactRow>(`wa_facts?workspace_id=eq.${c.ws}&select=${FACT_COLS}&order=active.desc,position.asc,created_at.asc`);
      const s = await settingsOf(c);
      const client = s.catalog_client ?? await catalogClientOf(c.db, c.ws);
      return json({ facts: rows, rules: systemRules({ catalogClient: client, flow: await attendantFlowOf(c.db, c.ws) }), seedable: !rows.length && client === "leveamesa" ? LEVE_FACTS.length : 0, role: c.role });
    }
    if (action === "eval") {
      await needStaff(c);
      const [run] = await c.db.select<EvalRun>(`wa_eval_runs?workspace_id=eq.${c.ws}&select=${RUN_COLS}&order=created_at.desc&limit=1`);
      const repo = waRepoFromEnv(process.env);
      const s = repo ? await repo.settings(c.ws) : null;
      return json({ available: s ? casesFor(s).length : 0, run: run ?? null });
    }
    if (action === "status") {
      const [i] = await c.db.select<IntegrationRow>(`integrations?workspace_id=eq.${c.ws}&provider=eq.whatsapp&select=status,config,last_checked_at,last_error`);
      const s = await settingsOf(c);
      const catalog = s.catalog_client ?? await catalogClientOf(c.db, c.ws) ?? (await hasFlowMenu(c) ? "modelo" : null);
      // Modelo do aviso esperando a Meta: confere o status (falha aqui não impede o painel de abrir).
      if (s.team_template && s.team_template_status === "pendente") {
        try {
          const { client } = await metaClient(c);
          const t = (await client.listTemplates()).find((x) => x.name === s.team_template);
          if (t) { s.team_template_status = mapTemplateStatus(t.status); await c.db.update("wa_agent_settings", `workspace_id=eq.${c.ws}`, { team_template_status: s.team_template_status }); }
        } catch { /* fica pendente */ }
      }
      const copilot = await copilotRepoFromEnv({ ...process.env, COPILOT: "on" })?.settings(c.ws).catch(() => null);
      return json({
        role: c.role,
        connection: i ? { status: i.status, phoneNumberId: i.config.phone_number_id ?? null, wabaId: i.config.waba_id ?? null, displayPhone: i.config.display_phone ?? null, verifiedName: i.config.verified_name ?? null, quality: i.config.quality ?? null, lastCheckedAt: i.last_checked_at, lastError: i.last_error } : { status: "desconectado" },
        settings: { mode: s.mode, testNumbers: s.test_numbers, teamNote: s.team_note, catalog: Boolean(catalog), teamPhone: s.team_phone, teamTemplate: s.team_template, teamTemplateStatus: s.team_template_status },
        notifyOwner: Boolean(copilot?.enabled && copilot.ownerPhone),
      });
    }
    if (action === "conversations") {
      const rows = await c.db.select(`wa_conversations?workspace_id=eq.${c.ws}&select=id,wa_id,contact_name,status,order_data,order_status,handoff_reason,handoff_at,last_inbound_at,last_message_at&order=last_message_at.desc&limit=60`);
      return json({ conversations: rows });
    }
    if (action === "messages") {
      const conv = q.get("conv");
      if (!conv || !UUID.test(conv)) throw new HttpError(400, "invalid conversation");
      const rows = await c.db.select(`wa_messages?workspace_id=eq.${c.ws}&conversation_id=eq.${conv}&select=id,direction,author,body,kind,at&order=at.asc,id.asc&limit=300`);
      return json({ messages: rows });
    }
    throw new HttpError(404, "not found");
  });
}

export function panelPOST(req: Request, action: string, f: typeof fetch = fetch): Promise<Response> {
  return handle(async () => {
    const b = await body<Record<string, unknown>>(req);
    const c = await authorize(req, b.ws, "sales", true, f);

    if (action === "connect") {
      need(c, MANAGE);
      const token = typeof b.token === "string" ? b.token.trim() : "";
      const pin = typeof b.pin === "string" ? b.pin.trim() : "";
      const pnidIn = typeof b.phoneNumberId === "string" ? b.phoneNumberId.trim() : "";
      if (!isId(b.wabaId) || (pnidIn && !isId(pnidIn))) throw new HttpError(400, "O ID da conta do WhatsApp (e o Phone Number ID, se informado) são só números.");
      if (token.length < 30 || token.length > 1000 || /\s/.test(token)) throw new HttpError(400, "Token inválido. Cole o token gerado para o usuário do sistema.");
      if (pin && !/^\d{6}$/.test(pin)) throw new HttpError(400, "O PIN tem 6 dígitos.");
      const wabaId = b.wabaId as string;
      const fail = async (step: string, e: unknown): Promise<never> => {
        const m = e instanceof MetaApiError ? e.full : "não consegui falar com a Meta";
        await audit(c, "whatsapp_connect_failed", { step, reason: m.slice(0, 600) });
        throw new HttpError(400, `A Meta recusou (${step}): ${m.slice(0, 500)}`);
      };
      // 1) Acha o número na conta (o cliente não precisa procurar o Phone Number ID).
      let numbers: Awaited<ReturnType<WhatsAppCloudClient["listPhoneNumbers"]>> = [];
      try { numbers = await new WhatsAppCloudClient({ phoneNumberId: pnidIn, wabaId, accessToken: token }, f as never).listPhoneNumbers(); }
      catch (e) { await fail("ler os números da conta", e); }
      const num = pnidIn ? numbers.find((n) => n.id === pnidIn) : numbers.length === 1 ? numbers[0] : undefined;
      if (!num) {
        if (!numbers.length) throw new HttpError(400, "Essa conta do WhatsApp não tem nenhum número. Confira o ID da conta.");
        throw new HttpError(400, pnidIn ? "Esse Phone Number ID não é dessa conta do WhatsApp." : `Essa conta tem ${numbers.length} números. Informe o Phone Number ID de qual usar: ${numbers.map((n) => `${n.display_phone_number} (${n.id})`).join(", ").slice(0, 300)}`);
      }
      const client = new WhatsAppCloudClient({ phoneNumberId: num.id, wabaId, accessToken: token }, f as never);
      const numStatus = await client.numberStatus().catch(() => undefined);
      // 2) Registra o número na Cloud API. Sem PIN só segue se a Meta já mostra o número conectado.
      let registered = false;
      if (pin) {
        try { await client.registerNumber(pin); registered = true; }
        catch (e) { if (numStatus !== "CONNECTED") await fail("registrar o número", e); }
      } else if (numStatus !== "CONNECTED") {
        throw new HttpError(400, "Esse número ainda não está registrado na API. Informe um PIN de 6 dígitos para registrar.");
      }
      // 3) Liga a conta ao app, para as mensagens chegarem no webhook.
      try { await client.subscribeApp(); } catch (e) { await fail("ligar a conta ao app", e); }
      const row = {
        workspace_id: c.ws, provider: "whatsapp", status: "conectado", secret_ciphertext: encryptSecret(token, c.ws),
        config: { phone_number_id: num.id, waba_id: wabaId, display_phone: num.display_phone_number, verified_name: num.verified_name, quality: num.quality_rating ?? null },
        last_checked_at: new Date().toISOString(), last_error: null,
      };
      const [cur] = await c.db.select<{ workspace_id: string }>(`integrations?workspace_id=eq.${c.ws}&provider=eq.whatsapp&select=workspace_id`);
      if (cur) await c.db.update("integrations", `workspace_id=eq.${c.ws}&provider=eq.whatsapp`, row); else await c.db.insert("integrations", row);
      const [s] = await c.db.select(`wa_agent_settings?workspace_id=eq.${c.ws}&select=workspace_id`);
      if (!s) await c.db.insert("wa_agent_settings", { workspace_id: c.ws, mode: "off", updated_by: c.userId });
      await audit(c, "whatsapp_connected", { phone: num.display_phone_number, registered });
      return json({ ok: true, displayPhone: num.display_phone_number, verifiedName: num.verified_name, registered });
    }

    if (action === "disconnect") {
      need(c, MANAGE);
      await c.db.update("integrations", `workspace_id=eq.${c.ws}&provider=eq.whatsapp`, { status: "desconectado", secret_ciphertext: null, last_checked_at: new Date().toISOString() });
      await c.db.update("wa_agent_settings", `workspace_id=eq.${c.ws}`, { mode: "off", updated_at: new Date().toISOString(), updated_by: c.userId });
      await audit(c, "whatsapp_disconnected");
      return json({ ok: true });
    }

    if (action === "settings") {
      need(c, MANAGE);
      const mode = b.mode;
      if (mode !== "off" && mode !== "test" && mode !== "live") throw new HttpError(400, "invalid mode");
      const raw = Array.isArray(b.testNumbers) ? b.testNumbers : [];
      if (raw.length > 10) throw new HttpError(400, "No máximo 10 números de teste.");
      const nums: string[] = [];
      for (const x of raw) {
        const p = normalizeBrazilPhone(String(x));
        if (!p.ok) throw new HttpError(400, `Número de teste inválido: ${String(x).slice(0, 30)}`);
        if (!nums.includes(p.e164)) nums.push(p.e164);
      }
      if (mode === "test" && !nums.length) throw new HttpError(400, "Inclua pelo menos um número de teste.");
      if (mode !== "off") {
        const [i] = await c.db.select<{ status: string }>(`integrations?workspace_id=eq.${c.ws}&provider=eq.whatsapp&select=status`);
        if (i?.status !== "conectado") throw new HttpError(400, "Conecte o WhatsApp antes de ligar o atendimento.");
        if (!(await catalogClientOf(c.db, c.ws)) && !(await hasFlowMenu(c))) throw new HttpError(400, "Este workspace ainda não tem cardápio: sincronize o do site ou preencha no modelo de atendente.");
      }
      const note = typeof b.teamNote === "string" ? b.teamNote.trim().slice(0, 2000) || null : null;
      let teamPhone: string | null = null;
      if (typeof b.teamPhone === "string" && b.teamPhone.trim()) {
        const p = normalizeBrazilPhone(b.teamPhone);
        if (!p.ok) throw new HttpError(400, `WhatsApp de quem atende inválido: ${b.teamPhone.slice(0, 30)}`);
        teamPhone = p.e164;
      }
      const row = { mode, test_numbers: nums, team_note: note, team_phone: teamPhone, updated_at: new Date().toISOString(), updated_by: c.userId };
      const [cur] = await c.db.select(`wa_agent_settings?workspace_id=eq.${c.ws}&select=workspace_id`);
      if (cur) await c.db.update("wa_agent_settings", `workspace_id=eq.${c.ws}`, row); else await c.db.insert("wa_agent_settings", { workspace_id: c.ws, ...row });
      await audit(c, "whatsapp_agent_settings", { mode, test_numbers: nums.length });
      return json({ ok: true, mode, testNumbers: nums, teamNote: note, teamPhone });
    }

    if (action === "team-template") {
      need(c, MANAGE);
      const { client, business } = await metaClient(c, f);
      let status: string;
      try {
        const r = await client.submitTemplate({ id: TEAM_TEMPLATE, name: TEAM_TEMPLATE, language: "pt_BR", category: "utility", status: "pendente", body: teamTemplateBody(business), variables: [] }, ["pedido de Ana, R$ 64,00"]);
        status = mapTemplateStatus(r.status ?? "PENDING");
      } catch (e) {
        // Já existe na conta: usa o status de lá.
        const t = (await client.listTemplates().catch(() => [])).find((x) => x.name === TEAM_TEMPLATE);
        if (!t) throw new HttpError(400, `A Meta recusou o modelo: ${(e instanceof Error ? e.message : "erro").slice(0, 200)}`);
        status = mapTemplateStatus(t.status);
      }
      const [cur] = await c.db.select(`wa_agent_settings?workspace_id=eq.${c.ws}&select=workspace_id`);
      const patch = { team_template: TEAM_TEMPLATE, team_template_status: status, updated_at: new Date().toISOString(), updated_by: c.userId };
      if (cur) await c.db.update("wa_agent_settings", `workspace_id=eq.${c.ws}`, patch); else await c.db.insert("wa_agent_settings", { workspace_id: c.ws, mode: "off", ...patch });
      await audit(c, "whatsapp_team_template", { status });
      return json({ ok: true, status });
    }

    if (action === "conversation") {
      need(c, OPERATE);
      const status = b.status as ConvStatus;
      if (typeof b.conv !== "string" || !UUID.test(b.conv)) throw new HttpError(400, "invalid conversation");
      if (!["bot", "human", "closed"].includes(status)) throw new HttpError(400, "invalid status");
      await c.db.one(`wa_conversations?workspace_id=eq.${c.ws}&id=eq.${b.conv}&select=id`);
      await c.db.update("wa_conversations", `workspace_id=eq.${c.ws}&id=eq.${b.conv}`, { status, ...(status === "bot" ? { handoff_reason: null, handoff_at: null } : {}), ...(status === "human" ? { handoff_reason: "assumida pela equipe", handoff_at: new Date().toISOString() } : {}) });
      return json({ ok: true });
    }

    if (action === "reply") {
      need(c, OPERATE);
      const text = typeof b.text === "string" ? b.text.trim() : "";
      if (typeof b.conv !== "string" || !UUID.test(b.conv)) throw new HttpError(400, "invalid conversation");
      if (!text || text.length > 4000) throw new HttpError(400, "Escreva uma mensagem (até 4000 caracteres).");
      const conv = await c.db.one<{ id: string; wa_id: string; last_inbound_at: string | null; status: string }>(`wa_conversations?workspace_id=eq.${c.ws}&id=eq.${b.conv}&select=id,wa_id,last_inbound_at,status`);
      if (!conv.last_inbound_at || Date.now() - Date.parse(conv.last_inbound_at) > WINDOW_MS) throw new HttpError(409, "Passaram 24h desde a última mensagem do cliente. A Meta só permite responder depois que ele escrever de novo.");
      const sender = await copilotRepoFromEnv({ ...process.env, COPILOT: "on" }, f)?.sender(c.ws);
      if (!sender) throw new HttpError(400, "WhatsApp não conectado.");
      for (const part of chunks(text)) {
        const r = await sender.sendText(conv.wa_id, part);
        await c.db.insert("wa_messages", { workspace_id: c.ws, conversation_id: conv.id, direction: "out", author: "team", body: part, wamid: r.wamid });
      }
      // Quem responde pela equipe assume a conversa: o agente para de responder até ser devolvido.
      await c.db.update("wa_conversations", `id=eq.${conv.id}`, { last_message_at: new Date().toISOString(), ...(conv.status === "bot" ? { status: "human", handoff_reason: "assumida pela equipe", handoff_at: new Date().toISOString() } : {}) });
      return json({ ok: true });
    }

    if (action === "facts") {
      need(c, MANAGE);
      if (b.seed === true) {
        // Primeira carga: grava os fatos de partida, para passarem a ser lidos e editados aqui.
        const [has] = await c.db.select<{ id: string }>(`wa_facts?workspace_id=eq.${c.ws}&select=id&limit=1`);
        const client = (await settingsOf(c)).catalog_client ?? await catalogClientOf(c.db, c.ws);
        if (has || client !== "leveamesa") throw new HttpError(409, "Esta empresa já tem a sua lista, ou ainda não há fatos de partida para ela.");
        await c.db.insert("wa_facts", LEVE_FACTS.map((f, i) => ({ workspace_id: c.ws, topic: f.topic, body: f.body, source: f.source ?? null, position: (i + 1) * 10, updated_by: c.userId })));
        await audit(c, "whatsapp_facts_seeded", { count: LEVE_FACTS.length });
        return json({ ok: true });
      }
      const topic = typeof b.topic === "string" ? b.topic.trim().slice(0, 80) : "";
      const text = typeof b.body === "string" ? b.body.trim().slice(0, 1500) : "";
      const source = typeof b.source === "string" && b.source.trim() ? b.source.trim().slice(0, 120) : null;
      const active = b.active !== false;
      if (!topic || text.length < 3) throw new HttpError(400, "Escreva o assunto e a informação.");
      if (typeof b.id === "string" && UUID.test(b.id)) {
        const old = await c.db.one<FactRow>(`wa_facts?workspace_id=eq.${c.ws}&id=eq.${b.id}&select=${FACT_COLS}`);
        await c.db.update("wa_facts", `workspace_id=eq.${c.ws}&id=eq.${b.id}`, { topic, body: text, source, active, updated_at: new Date().toISOString(), updated_by: c.userId, decided_on: new Date().toISOString().slice(0, 10) });
        await audit(c, active ? "whatsapp_fact_changed" : "whatsapp_fact_disabled", { topic, before: old.body.slice(0, 400), after: text.slice(0, 400) });
      } else {
        const [last] = await c.db.select<{ position: number }>(`wa_facts?workspace_id=eq.${c.ws}&select=position&order=position.desc&limit=1`);
        await c.db.insert("wa_facts", { workspace_id: c.ws, topic, body: text, source, active, position: (last?.position ?? 0) + 10, updated_by: c.userId });
        await audit(c, "whatsapp_fact_added", { topic, after: text.slice(0, 400) });
      }
      return json({ ok: true });
    }
    if (action === "eval") {
      await needStaff(c);
      const r = await evalStep(c.db, c.ws, c.userId, typeof b.run === "string" && UUID.test(b.run) ? b.run : null, EVAL_BATCH, f);
      if (r.done >= r.total) await audit(c, "whatsapp_eval_run", { total: r.total, passed: r.passed });
      return json(r);
    }

    throw new HttpError(404, "not found");
  });
}
