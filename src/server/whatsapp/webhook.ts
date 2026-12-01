// Incoming webhook handling: signature validation, parsing, opt-out detection and status merging.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { DeliveryRecord } from "../../domain/types";

/** Meta signs the raw request body with the App Secret: header X-Hub-Signature-256: sha256=<hex>. */
export function verifySignature(rawBody: string | Buffer, header: string | null | undefined, appSecret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  const given = Buffer.from(header.slice(7), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** GET verification handshake when registering the webhook URL. */
export function verifyChallenge(query: URLSearchParams, verifyToken: string): string | null {
  return query.get("hub.mode") === "subscribe" && query.get("hub.verify_token") === verifyToken ? query.get("hub.challenge") : null;
}

export type WebhookEvent =
  | { type: "message"; phoneNumberId: string; from: string; wamid: string; at: string; text: string; kind: string; contactName?: string; payload?: string }
  | { type: "status"; phoneNumberId: string; wamid: string; recipient: string; status: "sent" | "delivered" | "read" | "failed"; at: string; errorCode?: number; errorTitle?: string; billable?: boolean; pricingCategory?: string }
  | { type: "template_status"; wabaId: string; templateName: string; event: string; reason?: string };

interface RawPayload {
  object?: string;
  entry?: {
    id: string;
    changes?: {
      field: string;
      value: {
        metadata?: { phone_number_id: string };
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: { from: string; id: string; timestamp: string; type: string; text?: { body: string }; button?: { text: string; payload?: string }; interactive?: { button_reply?: { id?: string; title: string }; list_reply?: { id?: string; title: string } } }[];
        statuses?: { id: string; status: string; timestamp: string; recipient_id: string; errors?: { code: number; title: string }[]; pricing?: { billable?: boolean; category?: string } }[];
        event?: string;
        message_template_name?: string;
        reason?: string;
      };
    }[];
  }[];
}

const ts = (s: string) => new Date(Number(s) * 1000).toISOString();

export function parseWebhook(payload: unknown): WebhookEvent[] {
  const p = payload as RawPayload;
  if (p?.object !== "whatsapp_business_account") return [];
  const out: WebhookEvent[] = [];
  for (const entry of p.entry ?? []) {
    for (const ch of entry.changes ?? []) {
      const v = ch.value;
      if (ch.field === "message_template_status_update") {
        out.push({ type: "template_status", wabaId: entry.id, templateName: v.message_template_name ?? "", event: v.event ?? "", reason: v.reason });
        continue;
      }
      if (ch.field !== "messages") continue;
      const phoneNumberId = v.metadata?.phone_number_id ?? "";
      for (const m of v.messages ?? []) {
        const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? `[${m.type}]`;
        // Botões: o id que nós definimos (interactive) ou o payload do botão de um modelo.
        const payload = m.interactive?.button_reply?.id ?? m.interactive?.list_reply?.id ?? m.button?.payload;
        out.push({ type: "message", phoneNumberId, from: m.from, wamid: m.id, at: ts(m.timestamp), text, kind: m.type, contactName: v.contacts?.find((c) => c.wa_id === m.from)?.profile?.name, ...(payload ? { payload } : {}) });
      }
      for (const s of v.statuses ?? []) {
        if (!["sent", "delivered", "read", "failed"].includes(s.status)) continue;
        out.push({
          type: "status", phoneNumberId, wamid: s.id, recipient: s.recipient_id, status: s.status as "sent", at: ts(s.timestamp),
          errorCode: s.errors?.[0]?.code, errorTitle: s.errors?.[0]?.title, billable: s.pricing?.billable, pricingCategory: s.pricing?.category,
        });
      }
    }
  }
  return out;
}

export { isOptOut } from "../../domain/optout";

const RANK: Record<DeliveryRecord["status"], number> = { pendente: 0, enviada: 1, entregue: 2, lida: 3, falhou: 4 };

/** Webhooks can arrive out of order and more than once. Never downgrade (read -> delivered). */
export function mergeStatus(current: DeliveryRecord["status"], incoming: "sent" | "delivered" | "read" | "failed"): DeliveryRecord["status"] {
  const next = ({ sent: "enviada", delivered: "entregue", read: "lida", failed: "falhou" } as const)[incoming];
  if (current === "falhou") return "falhou";
  if (next === "falhou") return current === "lida" || current === "entregue" ? current : "falhou";
  return RANK[next] > RANK[current] ? next : current;
}

export { serviceWindow } from "../../domain/window";
