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
export function WorkspaceSiteAssistant({ ws, lang, href }: { ws: string; lang: L; href?: string }) {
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
      {href && <a href={href} className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-[#2f4a22] hover:underline">{lang === "pt" ? "Ver cardápio, pedidos e instalação" : "Menu, orders and installation"} <Icon name="arrowRight" size={15} /></a>}
    </section>
  );
}

interface SiteInfo { client: string; site: string | null; whatsapp: string | null; rows: FunnelRow[];
  menu: { fetched_at: string | null; checked_at: string | null; status: string; products: number; problems: string[] } | null }
const SNIPPET = '<script src="https://app.agentsbyforma.com/chat-widget.js" defer></script>';
const fmtPhone = (n: string) => (n.length === 13 && n.startsWith("55") ? `(${n.slice(2, 4)}) ${n.slice(4, 9)}-${n.slice(9)}` : n);

/** The "Site" agent page inside the customer's workspace (#/workspace/site). */
export function SiteAgentPage({ ws, lang, active, back }: { ws: string; lang: L; active: boolean; back: string }) {
  const pt = lang === "pt";
  const [days, setDays] = useState(30);
  const [data, setData] = useState<SiteInfo | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const sess = loadSession();
    if (!sess) { setData(null); return; }
    new Api(sess, saveSession).rpc<SiteInfo | null>("workspace_site_assistant", { p_ws: ws, p_days: days }).then(setData).catch(() => setData(null));
  }, [ws, days]);
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(pt ? "pt-BR" : "en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }) : "—");
  if (!active || data === null) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center" data-testid="site-inactive">
        <h1 className="serif text-[30px] leading-tight">{pt ? "O assistente do site não está ativo neste workspace." : "The site assistant isn't active in this workspace."}</h1>
        <a href={back} className="mt-6 inline-block rounded-full bg-[#24331f] px-5 py-2.5 text-[14px] text-white">{pt ? "Voltar" : "Back"}</a>
      </div>
    );
  }
  return (
    <div data-testid="site-agent">
      <a href={back} className="inline-flex items-center gap-1.5 text-[14px] text-ink/60 hover:text-ink"><Icon name="arrowLeft" size={16} /> {pt ? "Início" : "Home"}</a>
      <h1 className="serif mt-3 text-[48px] leading-none sm:text-[64px]">site<span className="text-[#8aa070]">.</span></h1>
      <p className="mt-2 text-[17px] text-ink/65">{pt ? "Tire dúvidas e venda direto no seu site." : "Answer questions and sell on your website."}{data?.site ? ` · ${data.site.replace(/^https?:\/\/(www\.)?/, "")}` : ""}</p>
      {data === undefined ? <p className="mt-8 text-ink/55" role="status">{pt ? "Carregando…" : "Loading…"}</p> : <>
        <section className="mt-8 rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="serif text-[24px]">{pt ? "Resultados" : "Results"}</h2>
            <div className="inline-flex rounded-xl border border-[#e4e1d6] bg-white p-1" role="group" aria-label={pt ? "Período" : "Period"}>
              {[7, 30, 90].map((d) => <button key={d} onClick={() => setDays(d)} aria-pressed={days === d} className={`rounded-lg px-3 py-1.5 text-[13px] ${days === d ? "bg-[#e8eedb] font-medium text-[#2f4a22]" : "text-ink/60"}`}>{d} {pt ? "dias" : "days"}</button>)}
            </div>
          </div>
          <div className="mt-4"><FunnelView rows={data.rows} days={days} lang={lang} /></div>
        </section>
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-5 sm:p-6" data-testid="site-menu">
            <h2 className="serif text-[22px]">{pt ? "Cardápio" : "Menu"}</h2>
            {data.menu?.fetched_at ? <>
              <p className="mt-2 text-[14.5px]">{pt ? `${data.menu.products} itens, lidos do seu site em ${when(data.menu.fetched_at)}.` : `${data.menu.products} items, read from your site on ${when(data.menu.fetched_at)}.`}</p>
              <p className="mt-1 text-[13px] text-ink/55">{pt ? "Atualiza sozinho todo dia às 6h. Preços, pratos e marcações (vegano, sem glúten…) vêm do que está publicado no site." : "Refreshes itself every day at 6am. Prices, dishes and labels (vegan, gluten-free…) come from what your site publishes."}</p>
              {data.menu.status === "held" && <p className="mt-3 rounded-2xl bg-[#fbf5e8] px-4 py-3 text-[13.5px] text-[#7a5a17]" role="status">{pt ? `A última leitura (${when(data.menu.checked_at)}) não foi publicada porque algo pareceu errado no site. O chat continua com o cardápio anterior.` : `The last read (${when(data.menu.checked_at)}) wasn't published because something looked wrong on the site. The chat keeps the previous menu.`}</p>}
            </> : <p className="mt-2 text-[14px] text-ink/60">{pt ? "Ainda não lido do site." : "Not read from the site yet."}</p>}
          </section>
          <section className="rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-5 sm:p-6">
            <h2 className="serif text-[22px]">{pt ? "Pedidos" : "Orders"}</h2>
            <p className="mt-2 text-[14.5px]">{pt ? "Os pedidos chegam no WhatsApp" : "Orders arrive on WhatsApp"} <b className="whitespace-nowrap">{data.whatsapp ? fmtPhone(data.whatsapp) : "—"}</b>.</p>
            <p className="mt-1 text-[13px] text-ink/55">{pt ? "O cliente monta o pedido no chat e envia a mensagem pronta pelo WhatsApp dele. Sua equipe confirma entrega e pagamento. Nada é enviado sem o cliente apertar enviar." : "The customer builds the order in the chat and sends the ready message from their own WhatsApp. Your team confirms delivery and payment."}</p>
          </section>
        </div>
        <section className="mt-5 rounded-3xl border border-[#e4e1d6] bg-[#fcfbf7] p-5 sm:p-6">
          <h2 className="serif text-[22px]">{pt ? "Instalação no site" : "Install on your site"}</h2>
          <p className="mt-2 text-[14px] text-ink/65">{pt ? "Cole esta linha no rodapé de todas as páginas do site (na Loja Integrada, na área de códigos HTML)." : "Paste this line in the footer of every page of your site."}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 basis-[280px] break-all rounded-2xl bg-[#1f2c1b] px-4 py-3 font-mono text-[12.5px] text-[#e8eedb]">{SNIPPET}</code>
            <button onClick={() => { navigator.clipboard?.writeText(SNIPPET); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="rounded-full border border-[#d9d6cb] bg-white px-4 py-2 text-[13.5px]">{copied ? (pt ? "Copiado" : "Copied") : (pt ? "Copiar" : "Copy")}</button>
          </div>
          <p className="mt-3 text-[12.5px] text-ink/50">{pt ? "O chat não salva conversas nem pede dados pessoais. Dúvidas de saúde e alergia vão para a sua equipe." : "The chat doesn't save conversations or ask for personal data. Health and allergy questions go to your team."}</p>
        </section>
      </>}
    </div>
  );
}
