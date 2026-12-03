// Live WhatsApp webhook route (framework-free, Web Request/Response).
// GET  -> Meta verification handshake (hub.challenge).
// POST -> signature check (X-Hub-Signature-256, App Secret) -> parse -> durable, deduped store.
// After storing, the owner copilot and the customer attendant (Sales → WhatsApp) answer the messages meant for them.
import { createHash } from "node:crypto";
import { parseWebhook, verifyChallenge, verifySignature, type WebhookEvent } from "./webhook";
import { isOptOut } from "../../domain/optout";
import { copilotRepoFromEnv, handleOwnerMessages } from "../copilot";
import { claudeBrain, handleCustomerMessages, waRepoFromEnv } from "../wa-agent";

export interface WebhookEnv {
  WHATSAPP_VERIFY_TOKEN?: string;
  META_APP_SECRET?: string;
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  CREDENTIALS_ENCRYPTION_KEY?: string;
  COPILOT?: string;
  WA_AGENT?: string;
}

/** Recebe as mensagens já validadas e guardadas (o copiloto do dono responde às dele). */
export type MessageHook = (events: WebhookEvent[]) => Promise<unknown>;

export interface StoredEvent {
  event_key: string;
  payload: Record<string, unknown>;
}

export type EventStore = (rows: StoredEvent[]) => Promise<void>;

/** Stable dedupe key: Meta retries the same webhook; each event must be processed once. */
export function eventKey(e: WebhookEvent): string {
  switch (e.type) {
    case "message": return `msg:${e.wamid}`;
    case "status": return `st:${e.wamid}:${e.status}`;
    case "template_status": return `tpl:${e.wabaId}:${e.templateName}:${e.event}:${createHash("sha1").update(e.reason ?? "").digest("hex").slice(0, 8)}`;
  }
}

/** Shapes what we persist. Message text is kept (retention job deletes it after 30 days); opt-outs are flagged up front. */
export function toStored(events: WebhookEvent[]): StoredEvent[] {
  return events.map((e) => ({
    event_key: eventKey(e),
    payload: { ...e, ...(e.type === "message" ? { optOut: isOptOut(e.text) } : {}) },
  }));
}

/** Supabase PostgREST insert with ON CONFLICT DO NOTHING (no SDK needed). Service role key stays server-side. */
export function supabaseStore(url: string, serviceKey: string, fetchFn: typeof fetch = fetch): EventStore {
  return async (rows) => {
    if (!rows.length) return;
    const res = await fetchFn(`${url.replace(/\/$/, "")}/rest/v1/webhook_events?on_conflict=event_key`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        // Legacy service_role keys are JWTs and also go in Authorization; new "sb_secret_" keys go only in apikey.
        ...(serviceKey.startsWith("eyJ") ? { authorization: `Bearer ${serviceKey}` } : {}),
        "content-type": "application/json",
        prefer: "resolution=ignore-duplicates,return=minimal",
      },
      body: JSON.stringify(rows),
    });
    if (!res.ok) throw new Error(`Supabase insert failed: HTTP ${res.status}`);
  };
}

const text = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

export function handleVerify(req: Request, env: WebhookEnv): Response {
  if (!env.WHATSAPP_VERIFY_TOKEN) return text("not configured", 503);
  const challenge = verifyChallenge(new URL(req.url).searchParams, env.WHATSAPP_VERIFY_TOKEN);
  return challenge ? text(challenge) : text("forbidden", 403);
}

export async function handleEvent(req: Request, env: WebhookEnv, store?: EventStore, onMessages?: MessageHook, onCustomer?: MessageHook): Promise<Response> {
  if (!env.META_APP_SECRET) return text("not configured", 503);
  const raw = await req.text();
  if (raw.length > 1_000_000) return text("payload too large", 413);
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), env.META_APP_SECRET)) return text("invalid signature", 401);
  let payload: unknown;
  try { payload = JSON.parse(raw); } catch { return text("bad json", 400); }
  const events = parseWebhook(payload);
  const rows = toStored(events);
  const persist = store ?? (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? supabaseStore(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY) : undefined);
  if (persist) {
    // A 5xx makes Meta retry later; the dedupe key makes the retry safe.
    try { await persist(rows); } catch { return text("store unavailable", 503); }
  }
  // Só depois de guardar: mensagens do dono cadastrado viram comandos do copiloto (deduplicadas pelo wamid).
  const messages = events.filter((e) => e.type === "message");
  if (messages.length) {
    const hook = onMessages ?? ((): MessageHook | undefined => { const repo = copilotRepoFromEnv(env as Record<string, string | undefined>); return repo ? (ev) => handleOwnerMessages(ev, repo) : undefined; })();
    if (hook) await hook(messages).catch((e) => console.error("[copilot] webhook", e instanceof Error ? e.message : "erro"));
    // Depois: mensagens de clientes vão para o atendente (que ignora o número do dono e respeita o modo do workspace).
    const agent = onCustomer ?? ((): MessageHook | undefined => { const repo = waRepoFromEnv(env as Record<string, string | undefined>); return repo ? (ev) => handleCustomerMessages(ev, repo, claudeBrain) : undefined; })();
    if (agent) await agent(messages).catch((e) => console.error("[wa-agent] webhook", e instanceof Error ? e.message : "erro"));
  }
  return text("ok");
}
