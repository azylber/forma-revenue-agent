// site. — the active Site agent's page, built around what Forma can actually observe: orders built in the chat,
// clicks to open them in WhatsApp and the value of those carts (priced by Forma from the recorded menu).
// Nothing here claims a completed order or confirmed revenue. The ordering engine itself is untouched.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { dateTime, money, num } from "../../portal/i18n";
import type { SiteDashboard } from "../../portal/types";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { usePortal } from "./context";
import { card, L, Metric, rolling } from "./impact-ui";
import type { PageCtx } from "./workspace-pages";

const SNIPPET = '<script src="https://app.agentsbyforma.com/chat-widget.js" defer></script>';
type Tab = "overview" | "funnel" | "orders" | "menu" | "install" | "config";

/** Next daily refresh: 06:00 in Brasília (the cron runs at 09:00 UTC). */
function nextRefresh() {
  const n = new Date(); const t = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 9));
  if (t.getTime() <= n.getTime()) t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString();
}

export function SitePage({ ctx, word }: { ctx: PageCtx; word: ReactNode }) {
  const { org, link } = ctx;
  const { actions } = usePortal();
  const [days, setDays] = useState(30);
  const p = useMemo(() => rolling(days, ctx.lang), [days, ctx.lang]);
  const [d, setD] = useState<SiteDashboard | null | undefined>(undefined);
  const [err, setErr] = useState(false);
  const [tab, setTab] = useState<Tab>("overview");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let alive = true; setD(undefined); setErr(false);
    actions.siteDashboard(org.id, p.from, p.to).then((x) => alive && setD(x)).catch(() => { if (alive) { setErr(true); setD(null); } });
    return () => { alive = false; };
  }, [actions, org.id, p.from, p.to]);
  const tz = org.timezone;
  const installed = Boolean(d?.last_seen || d?.last_event);
  const m = (id: string) => d?.metrics.find((x) => x.id === id);
  const tabs: [Tab, string][] = [["overview", L(ctx, "Visão geral", "Overview")], ["funnel", L(ctx, "Funil", "Funnel")], ["orders", L(ctx, "Pedidos", "Orders")], ["menu", L(ctx, "Cardápio", "Menu")], ["install", L(ctx, "Instalação", "Installation")], ["config", L(ctx, "Configurações", "Settings")]];

  const status = d && ([
    [installed ? "ok" : "warn", L(ctx, "Chat no site", "Chat on the site"), installed ? `${L(ctx, "Sinal recebido", "Signal received")} ${dateTime((d.last_seen ?? d.last_event)!, ctx.lang, tz)}` : L(ctx, "Ainda não detectado no site", "Not detected on the site yet")],
    [d.menu?.status === "ok" ? "ok" : "warn", L(ctx, "Cardápio", "Menu"), d.menu?.status === "held" ? L(ctx, "Atualização bloqueada para revisão", "Update held for review") : d.menu?.fetched_at ? `${L(ctx, "Atualizado", "Updated")} ${dateTime(d.menu.fetched_at, ctx.lang, tz)}` : L(ctx, "Sem cardápio registrado", "No menu recorded")],
    [d.whatsapp ? "ok" : "warn", "WhatsApp", d.whatsapp ? L(ctx, "Número configurado", "Number configured") : L(ctx, "Número não configurado", "No number configured")],
  ] as ["ok" | "warn", string, string][]);

  const F = d?.funnel;
  const steps: [string, number, string][] = F ? [
    [L(ctx, "Abriram o chat", "Opened the chat"), F.opened, "chat"], [L(ctx, "Iniciaram uma conversa", "Started a conversation"), F.interacted, "send"],
    [L(ctx, "Adicionaram um prato", "Added a dish"), F.products, "plus"], [L(ctx, "Montaram o pedido", "Built the order"), F.built, "bag"], [L(ctx, "Abriram o pedido no WhatsApp", "Opened the order in WhatsApp"), F.whatsapp, "phone"],
  ] : [];

  return (
    <div data-testid="site-page">
      <a href={link("agents")} className="inline-flex min-h-[40px] items-center gap-1.5 text-[13.5px] text-[#747970] hover:text-[#20251f]"><Icon name="arrowLeft" size={15} /> {L(ctx, "Meus agentes", "My agents")}</a>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div><h1>{word}</h1><p className="mt-1 text-[14.5px] text-[#747970]">{L(ctx, "Seu site atendendo e montando pedidos.", "Your site answering and building orders.")}</p></div>
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-11 rounded-full border border-[#e0e2d7] bg-white px-4 text-[14px]" aria-label={L(ctx, "Período", "Period")}>
          {[7, 30, 90].map((x) => <option key={x} value={x}>{L(ctx, `Últimos ${x} dias`, `Last ${x} days`)}</option>)}
        </select>
      </div>
      {d?.illustrative && <p className="mt-3 inline-block rounded-full bg-[#eef0e6] px-3 py-1 text-[12.5px] text-[#3b5a2a]">{L(ctx, "Demonstração ilustrativa · dados fictícios", "Illustrative demo · fictional data")}</p>}
      <div className="scroll-thin mt-4 flex gap-1 overflow-x-auto border-b border-[#e0e2d7]" role="tablist">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`site-tab-${k}`} className={cx("min-h-[44px] shrink-0 border-b-2 px-3 text-[14px]", tab === k ? "border-[#202d1c] font-medium" : "border-transparent text-[#747970]")}>{label}</button>)}
      </div>

      {d === undefined ? <p className="mt-6 text-[14px] text-[#747970]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
        : d === null ? <p className={cx(card, "mt-6 p-6 text-[14.5px]")}>{err ? L(ctx, "Não foi possível carregar os dados agora.", "Couldn't load the data right now.") : L(ctx, "Este agente ainda não foi configurado para o seu site. A equipe Forma faz a configuração com você.", "This agent isn't set up for your site yet.")}</p>
        : <div className="mt-5">
          {tab === "overview" && <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            <section className={cx(card, "p-5")} data-testid="site-status"><h2 className="serif text-[20px]">{L(ctx, "Status da operação", "Operating status")}</h2>
              <ul className="mt-3 grid gap-3">{status!.map(([tone, t, s]) => <li key={t} className="flex items-start gap-3"><span className={cx("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full", tone === "ok" ? "bg-[#5f9a3a] text-white" : "bg-[#f6ecd9] text-[#7a5a17]")}><Icon name={tone === "ok" ? "check" : "alert"} size={15} /></span><span><b className="block text-[14.5px] font-medium">{t}</b><span className="text-[13px] text-[#747970]">{s}</span></span></li>)}</ul>
            </section>
            <div className="grid content-start gap-5">
              <section className={cx(card, "grid gap-5 p-5 sm:grid-cols-3")}>{["orders_built", "whatsapp_clicks", "cart_value"].map((id) => m(id) && <Metric key={id} ctx={ctx} m={m(id)!} size="lg" />)}</section>
              {!installed && <p className="rounded-2xl bg-[#f6ecd9] px-4 py-3 text-[13.5px] text-[#5c4413]">{L(ctx, "Nenhum sinal do chat recebido ainda. Os números aparecem assim que o chat estiver instalado no site e for usado.", "No signal from the chat yet. Numbers appear once it's installed and used.")} <button onClick={() => setTab("install")} className="font-medium underline">{L(ctx, "Ver instalação", "See installation")}</button></p>}
            </div>
          </div>}

          {tab === "funnel" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-funnel">
            <h2 className="serif text-[20px]">{L(ctx, "Funil de pedidos", "Order funnel")}</h2>
            <p className="mt-1 text-[13px] text-[#747970]">{L(ctx, "Cada etapa conta visitas, uma vez cada. Percentuais sobre as visitas que abriram o chat.", "Each step counts visits, once each. Percentages over visits that opened the chat.")}</p>
            <ol className="mt-4 grid gap-2.5">{steps.map(([label, n, ic], i) => { const pct = F!.opened ? Math.round((n / F!.opened) * 1000) / 10 : null; return (
              <li key={label} className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#e8eedb] text-[#3b5a2a]"><Icon name={ic as IconName} size={14} /></span>
                <div className="min-w-0"><div className="flex justify-between gap-2 text-[14px]"><span className="truncate">{label}</span><span className="tnum shrink-0 font-medium">{num(n, ctx.lang)}{i > 0 && pct != null && <span className="ml-2 text-[12.5px] font-normal text-[#747970]">{num(pct, ctx.lang)}%</span>}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-[#ecebe3]"><div className="h-2 rounded-full bg-[#8aa070]" style={{ width: `${F!.opened ? Math.max(2, (n / F!.opened) * 100) : 0}%` }} /></div></div>
                <span />
              </li>); })}</ol>
            {m("conversation_to_whatsapp") && <div className="mt-5 border-t border-[#ecebe3] pt-4"><Metric ctx={ctx} m={m("conversation_to_whatsapp")!} /></div>}
          </section>}

          {tab === "orders" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-orders">
            <h2 className="serif text-[20px]">{L(ctx, "Pedidos preparados para envio pelo WhatsApp", "Orders prepared for WhatsApp")}</h2>
            <p className="mt-1 text-[13px] text-[#747970]">{L(ctx, "Anônimos: só pratos, quantidades e valor. Este valor representa oportunidades de compra, não vendas concluídas — a confirmação acontece no seu WhatsApp.", "Anonymous: dishes, quantities and value only. Purchase opportunities, not completed sales.")}</p>
            {!d.orders.length ? <p className="mt-4 text-[14px] text-[#747970]">{L(ctx, "Nenhum pedido preparado no período.", "No orders prepared in the period.")}</p>
              : <ul className="mt-4 divide-y divide-[#ecebe3]">{d.orders.map((o, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-[14px]">
                <span className="w-[150px] shrink-0 text-[12.5px] text-[#747970]">{dateTime(o.at, ctx.lang, tz)}</span>
                <span className="min-w-0 flex-1">{o.items?.length ? o.items.map((x) => `${x.qty}× ${x.name}`).join(" · ") : L(ctx, "Itens não identificados no cardápio registrado", "Items not found in the recorded menu")}</span>
                <span className="tnum font-medium">{o.value == null ? <span className="text-[12.5px] font-normal text-[#747970]">{L(ctx, "valor indisponível", "value unavailable")}</span> : money(o.value, org.currency, ctx.lang, 2)}</span>
              </li>)}</ul>}
          </section>}

          {tab === "menu" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-menu">
            <h2 className="serif text-[20px]">{L(ctx, "Sincronização do cardápio", "Menu sync")}</h2>
            {!d.menu ? <p className="mt-3 text-[14px] text-[#747970]">{L(ctx, "Nenhum cardápio registrado ainda.", "No menu recorded yet.")}</p> : <>
              <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
                <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Situação", "Status")}</dt><dd className="font-medium">{d.menu.status === "ok" ? L(ctx, "Em dia", "Up to date") : L(ctx, "Última atualização bloqueada", "Last update held")}</dd></div>
                <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Pratos no cardápio", "Dishes on the menu")}</dt><dd className="font-medium">{num(d.menu.products, ctx.lang)}</dd></div>
                <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Última atualização bem-sucedida", "Last successful update")}</dt><dd>{d.menu.fetched_at ? dateTime(d.menu.fetched_at, ctx.lang, tz) : "—"}</dd></div>
                <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Próxima atualização programada", "Next scheduled update")}</dt><dd>{dateTime(nextRefresh(), ctx.lang, tz)}</dd></div>
                <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Última verificação", "Last check")}</dt><dd>{d.menu.checked_at ? dateTime(d.menu.checked_at, ctx.lang, tz) : "—"}</dd></div>
              </dl>
              {d.menu.status === "held" && <div className="mt-4 rounded-2xl bg-[#f6ecd9] px-4 py-3 text-[13.5px] text-[#5c4413]"><b className="font-medium">{L(ctx, "Atualização suspeita bloqueada.", "Suspicious update held.")}</b> {L(ctx, "O cardápio anterior continua no ar até alguém revisar.", "The previous menu stays live until reviewed.")}{d.menu.problems.length > 0 && <ul className="mt-2 list-disc pl-5">{d.menu.problems.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
              {d.menu.changes.length > 0 && <div className="mt-4"><h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#747970]">{L(ctx, "Mudanças na última verificação", "Changes in the last check")}</h3><ul className="mt-2 grid gap-1 text-[13.5px]">{d.menu.changes.slice(0, 12).map((x) => <li key={x}>• {x}</li>)}</ul></div>}
              <p className="mt-4 text-[12.5px] text-[#747970]">{L(ctx, "O cardápio é lido do seu próprio site todos os dias às 06:00. Mudanças grandes ou estranhas (preços muito diferentes, categorias vazias) ficam bloqueadas para revisão.", "The menu is read from your own site daily at 06:00. Large or odd changes are held for review.")}</p>
            </>}
          </section>}

          {tab === "install" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-install">
            <h2 className="serif text-[20px]">{L(ctx, "Instalação", "Installation")}</h2>
            <p className={cx("mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px]", installed ? "bg-[#e8eedb] text-[#2f4a22]" : "bg-[#f6ecd9] text-[#7a5a17]")}><Icon name={installed ? "check" : "alert"} size={14} />{installed ? `${L(ctx, "Detectado no site", "Detected on the site")} · ${dateTime((d.last_seen ?? d.last_event)!, ctx.lang, tz)}` : L(ctx, "Ainda não detectado", "Not detected yet")}</p>
            <ol className="mt-4 grid gap-2 text-[14px]"><li>1. {L(ctx, "No painel da sua loja, abra a área de códigos personalizados (rodapé ou “HTML extra”).", "In your store admin, open the custom code area.")}</li><li>2. {L(ctx, "Cole a linha abaixo e salve.", "Paste the line below and save.")}</li><li>3. {L(ctx, "Abra o site: o botão “Fazer pedido” aparece no canto da tela.", "Open the site: the “Fazer pedido” button appears.")}</li></ol>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 basis-[280px] break-all rounded-2xl bg-[#202d1c] px-4 py-3 font-mono text-[12.5px] text-[#e8eedb]">{SNIPPET}</code>
              <button onClick={() => { navigator.clipboard?.writeText(SNIPPET); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="min-h-[44px] rounded-full border border-[#d6d8cc] bg-white px-4 text-[13.5px]">{copied ? L(ctx, "Copiado", "Copied") : L(ctx, "Copiar", "Copy")}</button>
            </div>
            <p className="mt-3 text-[12.5px] text-[#747970]">{L(ctx, "O chat não usa cookies e não coleta dados pessoais: registra só etapas anônimas (chat aberto, prato adicionado, pedido aberto no WhatsApp).", "No cookies, no personal data: only anonymous steps.")}</p>
          </section>}

          {tab === "config" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-config">
            <h2 className="serif text-[20px]">{L(ctx, "Configurações do agente", "Agent settings")}</h2>
            <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
              <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Site", "Site")}</dt><dd className="break-all">{d.site ?? "—"}</dd></div>
              <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "WhatsApp que recebe os pedidos", "WhatsApp receiving orders")}</dt><dd>{d.whatsapp ? `+${d.whatsapp.slice(0, 2)} ${d.whatsapp.slice(2, 4)} ${d.whatsapp.slice(4, -4)}-${d.whatsapp.slice(-4)}` : "—"}</dd></div>
              <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Texto do botão", "Button text")}</dt><dd>Fazer pedido</dd></div>
              <div><dt className="text-[12.5px] text-[#747970]">{L(ctx, "Respostas", "Answers")}</dt><dd>{L(ctx, "Apenas com o que o seu site publica", "Only from what your site publishes")}</dd></div>
            </dl>
            <p className="mt-4 text-[12.5px] text-[#747970]">{L(ctx, "Para mudar o número, o texto do botão ou as respostas, fale com a equipe Forma.", "To change the number, button text or answers, talk to the Forma team.")}</p>
          </section>}
        </div>}
    </div>
  );
}
