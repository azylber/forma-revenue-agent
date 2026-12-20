// Official Meta WhatsApp Cloud API client (Graph API). No WhatsApp Web automation, ever.
// Each workspace uses its own WABA, phone number and billing; credentials come from the
// encrypted store and are only used server-side.
import type { MessageTemplate } from "../../domain/types";
import { fetchRemoteImage } from "../agents/providers";

/** Media already uploaded to Meta, per number and image link (Meta keeps uploaded media for 30 days; we reuse for 7). */
const MEDIA_CACHE = new Map<string, { id: string; until: number }>();

export interface WhatsAppCredentials {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string; // System User token from Embedded Signup — never the owner's Meta password
  graphVersion?: string;
}

export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export class MetaApiError extends Error {
  constructor(message: string, readonly httpStatus: number, readonly code?: number, readonly subcode?: number, readonly details?: string, readonly userMessage?: string, readonly traceId?: string) {
    super(message);
  }
  /** Texto completo para mostrar a quem conecta (sem dados secretos): mensagem, explicação da Meta, detalhes e códigos. */
  get full(): string {
    const codes = [this.code != null ? `código ${this.code}` : "", this.subcode != null ? `subcódigo ${this.subcode}` : ""].filter(Boolean).join(", ");
    return [this.message, this.userMessage, this.details, codes && `(${codes})`, this.traceId && `trace ${this.traceId}`].filter(Boolean).join(" — ");
  }
}

export const DEFAULT_GRAPH_VERSION = process.env.META_GRAPH_VERSION ?? "v23.0";

export class WhatsAppCloudClient {
  constructor(private creds: WhatsAppCredentials, private fetchFn: FetchLike = fetch as unknown as FetchLike, private rawFetch: typeof fetch = fetch) {}
  /** O carrossel leva fotos e chega depois de uma mensagem de texto enviada logo em seguida: quem manda algo abaixo dele espera isto. */
  readonly afterCarouselMs = 5000;

  private url(path: string) {
    return `https://graph.facebook.com/${this.creds.graphVersion ?? DEFAULT_GRAPH_VERSION}/${path}`;
  }

  private async call<T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> {
    const res = await this.fetchFn(this.url(path), {
      method,
      headers: { authorization: `Bearer ${this.creds.accessToken}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as { error?: { message: string; code?: number; error_subcode?: number; error_user_title?: string; error_user_msg?: string; fbtrace_id?: string; error_data?: { details?: string } } } & T;
    if (!res.ok || data.error) {
      const e = data.error;
      throw new MetaApiError(e?.message ?? `HTTP ${res.status}`, res.status, e?.code, e?.error_subcode, e?.error_data?.details, [e?.error_user_title, e?.error_user_msg].filter(Boolean).join(": ") || undefined, e?.fbtrace_id);
    }
    return data;
  }

  /** Business-initiated template message. Marketing messages may only go to opted-in customers (checked before calling). */
  async sendTemplate(input: { toWaId: string; templateName: string; language: string; bodyParams: string[] }): Promise<{ wamid: string }> {
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: input.toWaId,
      type: "template",
      template: {
        name: input.templateName,
        language: { code: input.language },
        components: input.bodyParams.length ? [{ type: "body", parameters: input.bodyParams.map((text) => ({ type: "text", text })) }] : [],
      },
    });
    return { wamid: data.messages[0].id };
  }

  /** Free-form text — only allowed inside the 24h customer service window (checked by caller). */
  async sendText(toWaId: string, body: string): Promise<{ wamid: string }> {
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp", recipient_type: "individual", to: toWaId, type: "text", text: { body, preview_url: false },
    });
    return { wamid: data.messages[0].id };
  }

  /** Mensagem com até 3 botões de resposta — só dentro da janela de 24h (conferido por quem chama). */
  async sendButtons(toWaId: string, body: string, buttons: { id: string; title: string }[]): Promise<{ wamid: string }> {
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp", recipient_type: "individual", to: toWaId, type: "interactive",
      interactive: {
        type: "button",
        body: { text: body.slice(0, 1024) },
        action: { buttons: buttons.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id.slice(0, 256), title: b.title.slice(0, 20) } })) },
      },
    });
    return { wamid: data.messages[0].id };
  }

  /** Foto por link público (https), com legenda — só dentro da janela de 24h (conferido por quem chama). */
  /** Sobe a imagem para a Meta e devolve o id. Mandar só o link falha quando o site da imagem não deixa a Meta baixar
   *  (erro 131053 "Media upload error", visto com as fotos da loja). */
  async uploadImage(link: string): Promise<string> {
    const key = `${this.creds.phoneNumberId}|${link}`;
    const hit = MEDIA_CACHE.get(key);
    if (hit && hit.until > Date.now()) return hit.id;
    const img = await fetchRemoteImage(link, ((u: string, i?: RequestInit) => this.rawFetch(u, { ...i, headers: { accept: "image/jpeg,image/png;q=0.9" } })) as typeof fetch, 5 * 1024 * 1024);
    if (img.type !== "image/jpeg" && img.type !== "image/png") throw new Error(`unsupported image type ${img.type}`);
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", img.type);
    form.append("file", new Blob([img.bytes as unknown as BlobPart], { type: img.type }), img.type === "image/png" ? "foto.png" : "foto.jpg");
    const res = await this.rawFetch(this.url(`${this.creds.phoneNumberId}/media`), { method: "POST", headers: { authorization: `Bearer ${this.creds.accessToken}` }, body: form });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string; code?: number } };
    if (!res.ok || !data.id) throw new MetaApiError(data.error?.message ?? `HTTP ${res.status}`, res.status, data.error?.code);
    MEDIA_CACHE.set(key, { id: data.id, until: Date.now() + 7 * 86_400_000 });
    return data.id;
  }

  async sendImage(toWaId: string, link: string, caption?: string): Promise<{ wamid: string }> {
    let image: { id: string } | { link: string };
    try { image = { id: await this.uploadImage(link) }; }
    catch (err) { console.warn("[whatsapp] image upload failed, sending link", new URL(link).hostname, err instanceof Error ? err.message : "erro"); image = { link }; }
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp", recipient_type: "individual", to: toWaId, type: "image",
      image: { ...image, ...(caption ? { caption: caption.slice(0, 1024) } : {}) },
    });
    return { wamid: data.messages[0].id };
  }

  /** Carrossel: uma mensagem com 2 a 10 cartões (foto, texto e um botão) — só dentro da janela de 24h. O botão é de
   *  resposta (buttonId) ou abre um link (url); a Meta exige o mesmo tipo em todos os cartões, então basta um cartão
   *  sem link para todos irem como resposta. */
  async sendCarousel(toWaId: string, body: string, cards: { image: string; body: string; buttonId: string; buttonTitle: string; url?: string }[]): Promise<{ wamid: string }> {
    const links = cards.length > 0 && cards.every((k) => /^https:\/\//.test(k.url ?? ""));
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp", recipient_type: "individual", to: toWaId, type: "interactive",
      interactive: {
        type: "carousel",
        body: { text: body.slice(0, 1024) },
        action: { cards: cards.slice(0, 10).map((k, i) => ({
          card_index: i, type: "cta_url",
          header: { type: "image", image: { link: k.image } },
          body: { text: k.body.slice(0, 160) },
          action: links ? { name: "cta_url", parameters: { display_text: k.buttonTitle.slice(0, 20), url: k.url! } }
            : { buttons: [{ type: "quick_reply", quick_reply: { id: k.buttonId.slice(0, 256), title: k.buttonTitle.slice(0, 20) } }] },
        })) },
      },
    });
    return { wamid: data.messages[0].id };
  }

  /** Marca a mensagem recebida como lida e mostra "digitando…" até a próxima resposta (no máximo 25 s). */
  async markReadTyping(wamid: string): Promise<void> {
    await this.call(`${this.creds.phoneNumberId}/messages`, "POST", { messaging_product: "whatsapp", status: "read", message_id: wamid, typing_indicator: { type: "text" } });
  }

  /** Mensagem com um botão que abre um link (cta_url) — só dentro da janela de 24h (conferido por quem chama). */
  async sendCta(toWaId: string, body: string, displayText: string, url: string): Promise<{ wamid: string }> {
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp", recipient_type: "individual", to: toWaId, type: "interactive",
      interactive: { type: "cta_url", body: { text: body.slice(0, 1024) }, action: { name: "cta_url", parameters: { display_text: displayText.slice(0, 20), url } } },
    });
    return { wamid: data.messages[0].id };
  }

  /** Lista de opções (até 10 linhas) — só dentro da janela de 24h (conferido por quem chama). */
  async sendList(toWaId: string, body: string, button: string, rows: { id: string; title: string; description?: string }[]): Promise<{ wamid: string }> {
    const data = await this.call<{ messages: { id: string }[] }>(`${this.creds.phoneNumberId}/messages`, "POST", {
      messaging_product: "whatsapp", recipient_type: "individual", to: toWaId, type: "interactive",
      interactive: {
        type: "list",
        body: { text: body.slice(0, 1024) },
        action: { button: button.slice(0, 20), sections: [{ title: button.slice(0, 24), rows: rows.slice(0, 10).map((r) => ({ id: r.id.slice(0, 200), title: r.title.slice(0, 24), ...(r.description ? { description: r.description.slice(0, 72) } : {}) })) }] },
      },
    });
    return { wamid: data.messages[0].id };
  }

  async listTemplates(): Promise<{ name: string; status: string; category: string; language: string; components: { type: string; text?: string }[] }[]> {
    const data = await this.call<{ data: { name: string; status: string; category: string; language: string; components: { type: string; text?: string }[] }[] }>(
      `${this.creds.wabaId}/message_templates?fields=name,status,category,language,components&limit=200`, "GET",
    );
    return data.data;
  }

  async submitTemplate(t: MessageTemplate, exampleValues: string[]): Promise<{ id: string; status: string }> {
    const components: unknown[] = [{ type: "BODY", text: t.body, ...(exampleValues.length ? { example: { body_text: [exampleValues] } } : {}) }];
    if (t.footer) components.push({ type: "FOOTER", text: t.footer });
    if (t.buttons?.length) components.push({ type: "BUTTONS", buttons: t.buttons.map((b) => ({ type: b.type === "url" ? "URL" : "QUICK_REPLY", text: b.text })) });
    return this.call(`${this.creds.wabaId}/message_templates`, "POST", { name: t.name, language: t.language, category: t.category.toUpperCase(), components });
  }

  /** Números da conta do WhatsApp (campos padrão da Meta: id, display_phone_number, verified_name, quality_rating). */
  async listPhoneNumbers(): Promise<{ id: string; display_phone_number: string; verified_name: string; quality_rating?: string }[]> {
    const data = await this.call<{ data: { id: string; display_phone_number: string; verified_name: string; quality_rating?: string }[] }>(`${this.creds.wabaId}/phone_numbers`, "GET");
    return data.data ?? [];
  }

  /** Status do número na Meta (ex.: CONNECTED). */
  async numberStatus(): Promise<string | undefined> {
    const d = await this.call<{ status?: string }>(`${this.creds.phoneNumberId}?fields=status`, "GET");
    return d.status;
  }

  /** Registra o número na Cloud API (só é possível por API). O PIN vira a verificação em duas etapas do número. */
  async registerNumber(pin: string): Promise<void> {
    await this.call(`${this.creds.phoneNumberId}/register`, "POST", { messaging_product: "whatsapp", pin });
  }

  /** Inscreve o app nos webhooks desta conta do WhatsApp — sem isso as mensagens não chegam. */
  async subscribeApp(): Promise<void> {
    await this.call(`${this.creds.wabaId}/subscribed_apps`, "POST");
  }

  /** Health check used by the connection status screen. */
  async phoneNumberInfo(): Promise<{ display_phone_number: string; verified_name: string; quality_rating?: string; messaging_limit_tier?: string }> {
    return this.call(`${this.creds.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier`, "GET");
  }
}

/** Maps Meta template statuses to ours. */
export function mapTemplateStatus(s: string): MessageTemplate["status"] {
  switch (s.toUpperCase()) {
    case "APPROVED": return "aprovado";
    case "REJECTED": case "DISABLED": case "PAUSED": return "rejeitado";
    default: return "pendente";
  }
}
