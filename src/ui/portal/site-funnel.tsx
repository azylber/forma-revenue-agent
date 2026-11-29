// Site assistant funnel (anonymous counters, once per page visit). Shown to Forma staff in Control and to the
// customer in their workspace. "Opened in WhatsApp" is a click on the send button, not a confirmed sale.
import { useEffect, useState } from "react";
import { Api, loadSession, saveSession } from "../../real/supabase";
import { Icon } from "../icons";

export interface FunnelRow { day: string; event: string; n: number; value: number }
type L = "pt" | "en";
const TXT = {
  pt: { steps: ["Abriram o chat", "Mandaram mensagem", "Adicionaram um prato", "Viram o pedido", "Abriram o pedido no WhatsApp"], visits: "visitas", ofChats: "dos chats",
    value: "Valor dos pedidos abertos no WhatsApp", valueNote: "Soma dos carrinhos no clique — não é venda confirmada", questions: "Dúvidas enviadas à equipe", planner: "Usaram “Monte meu cardápio”",
    none: "Ainda sem movimento. A contagem começa quando o assistente estiver no ar no site.", period: (d: number) => (d >= 365 ? "últimos 12 meses" : `últimos ${d} dias`), privacy: "uma vez por visita · sem dados pessoais", loading: "Carregando…" },
  en: { steps: ["Opened the chat", "Sent a message", "Added a dish", "Viewed the order", "Opened the order in WhatsApp"], visits: "visits", ofChats: "of chats",
    value: "Value of orders opened in WhatsApp", valueNote: "Cart subtotals at the click — not confirmed sales", questions: "Questions sent to the team", planner: "Used “Monte meu cardápio”",
    none: "No activity yet. Counting starts when the assistant is live on the site.", period: (d: number) => (d >= 365 ? "last 12 months" : `last ${d} days`), privacy: "once per visit · no personal data", loading: "Loading…" },
};
const STEPS = ["chat_open", "first_message", "item_added", "cart_viewed", "order_whatsapp"];

export function FunnelView({ rows, days, lang }: { rows: FunnelRow[]; days: number; lang: L }) {
  const t = TXT[lang];
  const sum = (e: string) => rows.filter((r) => r.event === e).reduce((n, r) => n + Number(r.n), 0);
  const opens = sum("chat_open");
  const value = rows.filter((r) => r.event === "order_whatsapp").reduce((n, r) => n + Number(r.value), 0);
  const brl = value.toLocaleString(lang === "pt" ? "pt-BR" : "en-GB", { style: "currency", currency: "BRL" });
  return (
    <div data-testid="site-funnel">
      <p className="text-[12.5px] text-ink/50">{t.period(days)} · {t.privacy}</p>
      {!rows.length ? <p className="mt-3 text-[14px] text-ink/60">{t.none}</p> : <>
        <ol className="mt-3 grid gap-2">
          {STEPS.map((k, i) => { const n = sum(k); return (
            <li key={k} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl bg-[#f3f2ec] px-4 py-3">
              <span className="min-w-0"><b className="block text-[14px] font-medium">{t.steps[i]}</b><span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-white"><span className="block h-full rounded-full bg-[#5d7a45]" style={{ width: opens ? `${Math.min(100, (n / opens) * 100)}%` : "0%" }} /></span></span>
              <span className="tnum text-right"><b className="block text-[18px]">{n}</b><span className="text-[12px] text-ink/50">{k === "chat_open" ? t.visits : opens ? `${Math.round((n / opens) * 100)}% ${t.ofChats}` : "—"}</span></span>
            </li>); })}
        </ol>
        <div className="mt-3 grid gap-3 text-[14px] sm:grid-cols-3">
          <div className="rounded-2xl border border-[#e4e1d6] p-4"><span className="text-ink/55">{t.value}</span><b className="tnum mt-1 block text-[18px]">{brl}</b><span className="text-[12px] text-ink/45">{t.valueNote}</span></div>
          <div className="rounded-2xl border border-[#e4e1d6] p-4"><span className="text-ink/55">{t.questions}</span><b className="tnum mt-1 block text-[18px]">{sum("question_whatsapp")}</b></div>
          <div className="rounded-2xl border border-[#e4e1d6] p-4"><span className="text-ink/55">{t.planner}</span><b className="tnum mt-1 block text-[18px]">{sum("planner_used")}</b></div>
        </div>
      </>}
    </div>
  );
}

/** Customer workspace card. Renders nothing when this workspace has no site assistant (or in the demo). */
export function WorkspaceSiteAssistant({ ws, lang }: { ws: string; lang: L }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<{ client: string; site: string | null; rows: FunnelRow[] } | null>(null);
  useEffect(() => {
    const sess = loadSession();
    if (!sess || !/^[0-9a-f-]{36}$/.test(ws)) return;
    new Api(sess, saveSession).rpc<{ client: string; site: string | null; rows: FunnelRow[] } | null>("workspace_site_assistant", { p_ws: ws, p_days: days })
      .then(setData).catch(() => setData(null));
  }, [ws, days]);
  if (!data) return null;
  return (
    <section className="mt-5 rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-5 sm:p-6" aria-labelledby="site-assistant" data-testid="site-assistant">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#eef0e6] text-[#3b5a2a]"><Icon name="chat" size={19} /></span>
          <div><h2 id="site-assistant" className="serif text-[22px] leading-tight">{lang === "pt" ? "Assistente do site" : "Site assistant"}</h2>
            <p className="text-[13px] text-ink/55">{data.site ? data.site.replace(/^https?:\/\/(www\.)?/, "") : ""}</p></div>
        </div>
        <div className="inline-flex rounded-xl border border-[#e4e1d6] bg-white p-1" role="group" aria-label={lang === "pt" ? "Período" : "Period"}>
          {[7, 30, 90].map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`rounded-lg px-3 py-1.5 text-[13px] ${days === d ? "bg-[#e8eedb] font-medium text-[#2f4a22]" : "text-ink/60"}`}>{d} {lang === "pt" ? "dias" : "days"}</button>)}
        </div>
      </div>
      <div className="mt-4"><FunnelView rows={data.rows} days={days} lang={lang} /></div>
    </section>
  );
}
