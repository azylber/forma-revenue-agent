// Copiloto do dono: conversa pelo WhatsApp (respostas a mensagens e botões) e rodada diária (resumos,
// alertas e campanhas para aprovar). Nunca fala com clientes; só com o número do dono cadastrado pelo owner.
//
// Regras do WhatsApp: texto livre e botões só dentro da janela de 24h desde a última mensagem do dono.
// Fora dela, só um modelo de utilidade aprovado pela Meta (opcional, configurado por workspace); sem modelo,
// a mensagem fica para quando o dono escrever.
import {
  alerts, approvalRequest, dailyDigest, decisionReply, digestChanged, dueDigest, helpText, localDate, noticeLine,
  parseOwnerCommand, salesReply, viewMessage, weeklyDigest,
  type Button, type Decision, type Digest, type OrderLite, type PendingCampaign,
} from "../domain/copilot";
import { normalizeBrazilPhone, toWaId } from "../domain/phone";
import { decryptSecret } from "./crypto";
import { Db } from "./agents/http";
import { WhatsAppCloudClient } from "./whatsapp/client";
import type { WebhookEvent } from "./whatsapp/webhook";

export interface CopilotSettings {
  workspaceId: string;
  enabled: boolean;
  ownerName: string | null;
  ownerPhone: string | null;
  digest: Digest;
  approvals: boolean;
  noticeTemplate: string | null;
  noticeLanguage: string;
  lastInboundAt: string | null;
  lastDailyOn: string | null;
  lastWeeklyOn: string | null;
}

export interface Sender {
  sendText(to: string, body: string): Promise<{ wamid: string }>;
  sendButtons(to: string, body: string, buttons: Button[]): Promise<{ wamid: string }>;
  markReadTyping?(wamid: string): Promise<void>;
  sendCta?(to: string, body: string, displayText: string, url: string): Promise<{ wamid: string }>;
  sendImage?(to: string, link: string, caption?: string): Promise<{ wamid: string }>;
  /** Pausa (ms) depois de um carrossel antes da mensagem seguinte: as fotos demoram mais para chegar ao celular. */
  afterCarouselMs?: number;
  sendCarousel?(to: string, body: string, cards: { image: string; body: string; buttonId: string; buttonTitle: string; url?: string }[]): Promise<{ wamid: string }>;
  sendList?(to: string, body: string, button: string, rows: { id: string; title: string; description?: string }[]): Promise<{ wamid: string }>;
  sendTemplate(input: { toWaId: string; templateName: string; language: string; bodyParams: string[] }): Promise<{ wamid: string }>;
}

export interface Decided { ok: boolean; reason?: string; status?: string }

export interface CopilotRepo {
  workspaceForPhoneNumber(phoneNumberId: string): Promise<string | null>;
  settings(ws: string): Promise<CopilotSettings | null>;
  enabledWorkspaces(): Promise<CopilotSettings[]>;
  sender(ws: string): Promise<Sender | null>;
  /** Registra a mensagem recebida; false se já tinha sido processada (a Meta reenvia webhooks). */
  logInbound(ws: string, wamid: string, body: string): Promise<boolean>;
  logOutbound(ws: string, kind: string, body: string, wamid?: string): Promise<void>;
  touchInbound(ws: string, at: string): Promise<void>;
  orders(ws: string, since: Date): Promise<OrderLite[]>;
  lastOrderAt(ws: string): Promise<string | undefined>;
  pending(ws: string): Promise<PendingCampaign[]>;
  notified(ws: string): Promise<Set<string>>;
  markNotified(ws: string, ids: string[]): Promise<void>;
  campaign(ws: string, id: string): Promise<PendingCampaign | null>;
  decide(ws: string, id: string, phone: string, decision: Decision): Promise<Decided>;
  setDigest(ws: string, phone: string, digest: Digest): Promise<boolean>;
  markDigest(ws: string, field: "last_daily_on" | "last_weekly_on", date: string): Promise<void>;
}

/** Número do WhatsApp (wa_id, sem +) no formato do cadastro (+55…). Corrige o 9 que alguns wa_id antigos não têm. */
export function ownerPhoneOf(waId: string): string {
  const br = normalizeBrazilPhone(waId);
  return br.ok ? br.e164 : `+${waId.replace(/\D/g, "")}`;
}

const WINDOW_MS = 24 * 3_600_000 - 5 * 60_000; // margem de 5 minutos
export const windowOpen = (s: Pick<CopilotSettings, "lastInboundAt">, now: Date) =>
  !!s.lastInboundAt && now.getTime() - Date.parse(s.lastInboundAt) < WINDOW_MS;

/**
 * Fala com o dono. Dentro da janela: texto ou botões. Fora: modelo de utilidade ({{1}} = nome, {{2}} = aviso).
 * Sem modelo, não envia (retorna false) e a mensagem espera o dono escrever.
 */
export async function say(repo: CopilotRepo, s: CopilotSettings, sender: Sender, now: Date, kind: string, body: string, buttons?: Button[]): Promise<boolean> {
  if (!s.ownerPhone) return false;
  const to = toWaId(s.ownerPhone);
  if (windowOpen(s, now)) {
    const r = buttons?.length ? await sender.sendButtons(to, body, buttons) : await sender.sendText(to, body);
    await repo.logOutbound(s.workspaceId, kind, body, r.wamid);
    return true;
  }
  if (!s.noticeTemplate) {
    await repo.logOutbound(s.workspaceId, `${kind}:aguardando_janela`, body);
    return false;
  }
  const line = noticeLine(buttons?.length ? `${body}\nResponda *pendentes* pra decidir.` : body);
  const r = await sender.sendTemplate({ toWaId: to, templateName: s.noticeTemplate, language: s.noticeLanguage, bodyParams: [s.ownerName || "tudo bem", line] });
  await repo.logOutbound(s.workspaceId, `${kind}:modelo`, line, r.wamid);
  return true;
}

export type InboundResult = "ignored" | "duplicate" | "handled";

/** Mensagens recebidas pelo número da empresa: só as do dono cadastrado viram comandos do copiloto. */
export async function handleOwnerMessages(events: WebhookEvent[], repo: CopilotRepo, now = new Date()): Promise<InboundResult[]> {
  const out: InboundResult[] = [];
  for (const e of events) {
    if (e.type !== "message") continue;
    out.push(await handleOne(e, repo, now).catch((err) => { console.error("[copilot] inbound", err instanceof Error ? err.message : "erro"); return "ignored" as const; }));
  }
  return out;
}

async function handleOne(e: Extract<WebhookEvent, { type: "message" }>, repo: CopilotRepo, now: Date): Promise<InboundResult> {
  const ws = await repo.workspaceForPhoneNumber(e.phoneNumberId);
  if (!ws) return "ignored";
  const s = await repo.settings(ws);
  const phone = ownerPhoneOf(e.from);
  if (!s?.enabled || !s.ownerPhone || s.ownerPhone !== phone) return "ignored";
  if (!(await repo.logInbound(ws, e.wamid, e.text))) return "duplicate";
  await repo.touchInbound(ws, e.at);
  const live: CopilotSettings = { ...s, lastInboundAt: e.at };
  const sender = await repo.sender(ws);
  if (!sender) return "handled";
  const reply = (kind: string, body: string, buttons?: Button[]) => say(repo, live, sender, now, kind, body, buttons);

  const cmd = parseOwnerCommand(e.text, e.payload);
  switch (cmd.type) {
    case "decision": {
      const c = await repo.campaign(ws, cmd.campaignId);
      if (!c) { await reply("decisao", decisionReply("", cmd.decision, { ok: false, reason: "not_found" })); break; }
      const r = s.approvals ? await repo.decide(ws, c.id, phone, cmd.decision) : { ok: false, reason: "not_owner" };
      await reply("decisao", s.approvals ? decisionReply(c.name, cmd.decision, r) : "As aprovações pelo WhatsApp estão desligadas. Aprove pelo painel, por favor.");
      break;
    }
    case "view": {
      const c = await repo.campaign(ws, cmd.campaignId);
      if (!c) { await reply("ver", "Não achei essa campanha. Ela pode ter sido apagada no painel."); break; }
      const v = viewMessage(c);
      await reply("ver", v.body, v.buttons);
      break;
    }
    case "approve_only": {
      const list = s.approvals ? await repo.pending(ws) : [];
      if (list.length === 1) {
        const r = await repo.decide(ws, list[0].id, phone, "aprovar");
        await reply("decisao", decisionReply(list[0].name, "aprovar", r));
      } else await sendPending(repo, live, sender, now, list);
      break;
    }
    case "pending":
      await sendPending(repo, live, sender, now, s.approvals ? await repo.pending(ws) : []);
      break;
    case "digest": {
      const ok = await repo.setDigest(ws, phone, cmd.digest);
      await reply("preferencia", ok ? digestChanged(cmd.digest) : "Não consegui mudar agora. Tenta de novo daqui a pouco.");
      break;
    }
    case "sales": {
      const [orders, last] = await Promise.all([repo.orders(ws, new Date(now.getTime() - 70 * 86_400_000)), repo.lastOrderAt(ws)]);
      await reply("vendas", salesReply(cmd.period, orders, now, last));
      break;
    }
    default:
      await reply("ajuda", helpText(s.digest, s.ownerName));
  }
  return "handled";
}

async function sendPending(repo: CopilotRepo, s: CopilotSettings, sender: Sender, now: Date, list: PendingCampaign[]) {
  if (!list.length) { await say(repo, s, sender, now, "pendentes", "Nenhuma campanha esperando sua aprovação 👍"); return; }
  for (const c of list.slice(0, 3)) {
    const r = approvalRequest(c);
    await say(repo, s, sender, now, "aprovacao", r.body, r.buttons);
  }
  if (list.length > 3) await say(repo, s, sender, now, "pendentes", `E mais ${list.length - 3} no painel.`);
  await repo.markNotified(s.workspaceId, list.slice(0, 3).map((c) => c.id));
}

/** Rodada diária (20h de Brasília): campanhas novas para aprovar e o resumo que o dono escolheu. */
export async function runCopilotCron(repo: CopilotRepo, now = new Date()): Promise<{ workspace: string; sent: string[] }[]> {
  const report: { workspace: string; sent: string[] }[] = [];
  for (const s of await repo.enabledWorkspaces()) {
    const sent: string[] = [];
    try {
      const sender = await repo.sender(s.workspaceId);
      if (!sender || !s.ownerPhone) { report.push({ workspace: s.workspaceId, sent: ["sem_whatsapp"] }); continue; }
      const pending = s.approvals ? await repo.pending(s.workspaceId) : [];
      const seen = await repo.notified(s.workspaceId);
      const fresh = pending.filter((c) => !seen.has(c.id));
      if (fresh.length) {
        if (windowOpen(s, now)) {
          for (const c of fresh.slice(0, 3)) { const r = approvalRequest(c); await say(repo, s, sender, now, "aprovacao", r.body, r.buttons); }
          await repo.markNotified(s.workspaceId, fresh.slice(0, 3).map((c) => c.id));
          sent.push(`aprovacao:${Math.min(3, fresh.length)}`);
        } else if (await say(repo, s, sender, now, "aprovacao",
          `${fresh.length === 1 ? `Tem 1 campanha esperando sua aprovação: ${fresh[0].name}.` : `Tem ${fresh.length} campanhas esperando sua aprovação.`} Responda *pendentes* pra ver e decidir.`)) {
          // o aviso foi pelo modelo; os botões vão quando o dono responder "pendentes"
          sent.push("aviso_aprovacao");
        }
      }
      const due = dueDigest(s.digest, now, { daily: s.lastDailyOn, weekly: s.lastWeeklyOn });
      if (due) {
        const [orders, last] = await Promise.all([repo.orders(s.workspaceId, new Date(now.getTime() - 40 * 86_400_000)), repo.lastOrderAt(s.workspaceId)]);
        const text = due === "semanal" ? weeklyDigest(orders, now, s.ownerName, last)
          : due === "diario" ? dailyDigest(orders, now, s.ownerName, last, fresh.length ? 0 : pending.length)
          : alerts(orders, now, fresh.length ? 0 : pending.length).join("\n");
        if (text && await say(repo, s, sender, now, `resumo_${due}`, text)) sent.push(due);
        await repo.markDigest(s.workspaceId, due === "semanal" ? "last_weekly_on" : "last_daily_on", localDate(now));
      }
    } catch (err) {
      console.error("[copilot] cron", s.workspaceId, err instanceof Error ? err.message : "erro");
      sent.push("erro");
    }
    report.push({ workspace: s.workspaceId, sent });
  }
  return report;
}

// ───────────── implementação com o Supabase (service role) ─────────────
interface SettingsRow {
  workspace_id: string; enabled: boolean; owner_name: string | null; owner_phone: string | null; digest: Digest; approvals: boolean;
  notice_template: string | null; notice_language: string; last_inbound_at: string | null; last_daily_on: string | null; last_weekly_on: string | null;
}
const fromRow = (r: SettingsRow): CopilotSettings => ({
  workspaceId: r.workspace_id, enabled: r.enabled, ownerName: r.owner_name, ownerPhone: r.owner_phone, digest: r.digest, approvals: r.approvals,
  noticeTemplate: r.notice_template, noticeLanguage: r.notice_language, lastInboundAt: r.last_inbound_at, lastDailyOn: r.last_daily_on, lastWeeklyOn: r.last_weekly_on,
});
interface CampaignRow { id: string; name: string; message_body: string; coupon: string | null; scheduled_at: string | null; estimated_cost: number | string | null }
const toCampaign = (r: CampaignRow): PendingCampaign => ({ id: r.id, name: r.name, message: r.message_body, coupon: r.coupon, scheduledAt: r.scheduled_at, estimatedCost: r.estimated_cost == null ? null : Number(r.estimated_cost) });
const CAMPAIGN_COLS = "id,name,message_body,coupon,scheduled_at,estimated_cost";
const enc = encodeURIComponent;

export class DbCopilotRepo implements CopilotRepo {
  constructor(private db: Db, private url: string, private serviceKey: string, private f: typeof fetch = fetch, private encryptionKey = process.env.CREDENTIALS_ENCRYPTION_KEY) {}

  private async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const r = await this.f(`${this.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: this.serviceKey, authorization: `Bearer ${this.serviceKey}`, "content-type": "application/json" }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error(`rpc ${fn} failed (${r.status})`);
    return (await r.json()) as T;
  }

  async workspaceForPhoneNumber(pnid: string) {
    if (!/^\d{5,25}$/.test(pnid)) return null;
    const rows = await this.db.select<{ workspace_id: string }>(`integrations?provider=eq.whatsapp&status=eq.conectado&config->>phone_number_id=eq.${pnid}&select=workspace_id`);
    return rows.length === 1 ? rows[0].workspace_id : null;
  }
  async settings(ws: string) {
    const rows = await this.db.select<SettingsRow>(`copilot_settings?workspace_id=eq.${ws}&select=*`);
    return rows[0] ? fromRow(rows[0]) : null;
  }
  async enabledWorkspaces() {
    return (await this.db.select<SettingsRow>("copilot_settings?enabled=is.true&owner_phone=not.is.null&select=*")).map(fromRow);
  }
  async sender(ws: string): Promise<Sender | null> {
    const [row] = await this.db.select<{ config: { phone_number_id?: string; waba_id?: string }; secret_ciphertext: string | null }>(
      `integrations?workspace_id=eq.${ws}&provider=eq.whatsapp&status=eq.conectado&select=config,secret_ciphertext`);
    if (!row?.secret_ciphertext || !row.config?.phone_number_id) return null;
    const secret = decryptSecret(row.secret_ciphertext, ws, this.encryptionKey);
    // O segredo é o token do System User; aceita também {"access_token": "..."}.
    const accessToken = secret.trim().startsWith("{") ? String((JSON.parse(secret) as { access_token?: string }).access_token ?? "") : secret.trim();
    if (!accessToken) return null;
    return new WhatsAppCloudClient({ wabaId: row.config.waba_id ?? "", phoneNumberId: row.config.phone_number_id, accessToken });
  }
  async logInbound(ws: string, wamid: string, body: string) {
    const rows = await this.db.insert<{ id: number }>("copilot_messages", { workspace_id: ws, direction: "in", kind: "mensagem", body: body.slice(0, 2000), wamid }, { upsert: "wamid" });
    return rows.length > 0;
  }
  async logOutbound(ws: string, kind: string, body: string, wamid?: string) {
    await this.db.insert("copilot_messages", { workspace_id: ws, direction: "out", kind, body: body.slice(0, 2000), wamid: wamid ?? null });
  }
  async touchInbound(ws: string, at: string) {
    await this.db.update("copilot_settings", `workspace_id=eq.${ws}`, { last_inbound_at: at });
  }
  async orders(ws: string, since: Date) {
    const out: OrderLite[] = [];
    for (let page = 0; page < 20; page++) {
      const rows = await this.db.select<{ ordered_at: string; total: number | string }>(
        `orders?workspace_id=eq.${ws}&ordered_at=gte.${enc(since.toISOString())}&simulated=is.false&select=ordered_at,total&order=ordered_at.asc&limit=1000&offset=${page * 1000}`);
      out.push(...rows.map((r) => ({ orderedAt: r.ordered_at, total: Number(r.total) })));
      if (rows.length < 1000) break;
    }
    return out;
  }
  async lastOrderAt(ws: string) {
    const [r] = await this.db.select<{ ordered_at: string }>(`orders?workspace_id=eq.${ws}&simulated=is.false&select=ordered_at&order=ordered_at.desc&limit=1`);
    return r?.ordered_at;
  }
  async pending(ws: string) {
    return (await this.db.select<CampaignRow>(`campaigns?workspace_id=eq.${ws}&status=eq.aguardando_aprovacao&select=${CAMPAIGN_COLS}&order=created_at.asc&limit=20`)).map(toCampaign);
  }
  async notified(ws: string) {
    const rows = await this.db.select<{ campaign_id: string }>(`copilot_approvals?workspace_id=eq.${ws}&notified_at=not.is.null&select=campaign_id`);
    return new Set(rows.map((r) => r.campaign_id));
  }
  async markNotified(ws: string, ids: string[]) {
    if (!ids.length) return;
    const at = new Date().toISOString();
    await this.db.insert("copilot_approvals", ids.map((id) => ({ campaign_id: id, workspace_id: ws, notified_at: at })), { upsert: "campaign_id" });
  }
  async campaign(ws: string, id: string) {
    const [r] = await this.db.select<CampaignRow>(`campaigns?workspace_id=eq.${ws}&id=eq.${enc(id)}&select=${CAMPAIGN_COLS}`);
    return r ? toCampaign(r) : null;
  }
  async decide(ws: string, id: string, phone: string, decision: Decision) {
    return this.rpc<Decided>("copilot_decide", { p_ws: ws, p_campaign: id, p_phone: phone, p_decision: decision });
  }
  async setDigest(ws: string, phone: string, digest: Digest) {
    return this.rpc<boolean>("copilot_set_digest", { p_ws: ws, p_phone: phone, p_digest: digest });
  }
  async markDigest(ws: string, field: "last_daily_on" | "last_weekly_on", date: string) {
    await this.db.update("copilot_settings", `workspace_id=eq.${ws}`, { [field]: date });
  }
}

/** Repo do Supabase a partir das variáveis de ambiente; null quando o servidor não está configurado. */
export function copilotRepoFromEnv(env: Record<string, string | undefined> = process.env, f: typeof fetch = fetch): CopilotRepo | null {
  const url = env.SUPABASE_URL, key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key || env.COPILOT === "off") return null;
  return new DbCopilotRepo(new Db(url, key, f), url, key, f, env.CREDENTIALS_ENCRYPTION_KEY);
}
