// sales. — the active Sales agent's page. Its first capability is the website sales assistant (the former site.):
// built around what Forma observes directly — orders prepared for WhatsApp, the value of those carts (priced by
// Forma from the recorded catalog) and the forwarding rate. Nothing here claims a completed sale. The deterministic
// ordering engine is untouched.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { dateTime, money, num } from "../../portal/i18n";
import type { SiteDashboard } from "../../portal/types";
import { Icon } from "../icons";
import { cx } from "../ui";
import { usePortal } from "./context";
import { card, How, L, METRICS, rolling, variation } from "./impact-ui";
import type { PageCtx } from "./workspace-pages";

const SNIPPET = '<script src="https://app.agentsbyforma.com/chat-widget.js" defer></script>';
type Tab = "overview" | "orders" | "catalog" | "config";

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
  const tabs: [Tab, string][] = [["overview", L(ctx, "Visão geral", "Overview")], ["orders", L(ctx, "Conversas e pedidos", "Conversations and orders")], ["catalog", L(ctx, "Catálogo", "Catalog")], ["config", L(ctx, "Configurações", "Settings")]];
  const F = d?.funnel;
  const base = F?.interacted ?? 0;
  const steps: [string, number][] = F ? [[L(ctx, "Conversas iniciadas", "Conversations started"), F.interacted], [L(ctx, "Produtos adicionados", "Products added"), F.products], [L(ctx, "Pedidos montados", "Orders built"), F.built], [L(ctx, "Cliques para WhatsApp", "WhatsApp clicks"), F.whatsapp]] : [];
  const problems = d?.menu?.status === "held" || (d?.menu?.problems?.length ?? 0) > 0;
  // Operational status from verified telemetry (widget load signal or recorded events), not from the contract.
  const lastSignal = [d?.last_seen, d?.last_event].filter(Boolean).map((x) => new Date(String(x)).getTime()).sort((x, y) => y - x)[0];
  const silentDays = lastSignal ? Math.floor((Date.now() - lastSignal) / 86_400_000) : null;
  const status = !d ? null : !installed ? { label: L(ctx, "Aguardando instalação", "Awaiting installation"), tone: "muted" }
    : silentDays != null && silentDays >= 7 ? { label: L(ctx, `Sem sinal do site há ${silentDays} dias`, `No site signal for ${silentDays} days`), tone: "warn" }
    : d.menu?.status === "held" ? { label: L(ctx, "Atenção: catálogo", "Attention: catalog"), tone: "warn" } : { label: L(ctx, "Em operação", "Operating"), tone: "ok" };
  const big = (id: string) => { const x = m(id); if (!x) return null; const v = variation(ctx, x); const def = METRICS[id];
    return <div key={id} className={cx(card, "p-5")} data-testid={`m-${id}`}><div className="text-[13px] text-[#5B5B57]">{def ? L(ctx, def.pt, def.en) : id}</div>
      <div className="tnum mt-2 text-[38px] font-medium leading-none tracking-[-0.02em]">{x.value == null ? "—" : id === "cart_value" ? money(x.value, org.currency, ctx.lang, x.value % 1 ? 2 : 0) : id === "conversation_to_whatsapp" ? `${num(x.value, ctx.lang)}%` : num(x.value, ctx.lang)}</div>
      {v && <div className={cx("mt-2 text-[12.5px]", v.up ? "text-[#3f6b2e]" : "text-[#8a5a2b]")}>{v.text} <span className="text-[#6B6B66]">{L(ctx, `vs. ${days} dias anteriores`, `vs. previous ${days} days`)}</span></div>}
      {id === "cart_value" && <div className="mt-1 text-[12.5px] text-[#4A4A47]">{L(ctx, "Valor dos pedidos preparados pelo agente e encaminhados para o WhatsApp. Não representa vendas concluídas.", "Not completed sales.")}</div>}
      {id === "conversation_to_whatsapp" && <div className="mt-1 text-[12.5px] text-[#4A4A47]">{L(ctx, "Pedidos encaminhados ÷ conversas iniciadas", "Forwarded orders ÷ conversations started")}</div>}
      <div className="mt-1"><How ctx={ctx} id={id} /></div></div>; };

  return (
    <div data-testid="site-page">
      <a href={link("")} className="inline-flex min-h-[40px] items-center gap-1.5 text-[13.5px] text-[#5B5B57] hover:text-[#16181D]"><Icon name="arrowLeft" size={15} /> {L(ctx, "Início", "Home")}</a>
      <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-3"><h1>{word}</h1>{status && <span className={cx("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12.5px] font-medium", status.tone === "ok" ? "bg-[#E6E8FF] text-[#2B35C2]" : status.tone === "warn" ? "bg-[#f6ecd9] text-[#6e5012]" : "bg-[#f0efe8] text-[#4A4A47]")}><span className={cx("h-1.5 w-1.5 rounded-full", status.tone === "ok" ? "bg-[#5f9a3a]" : status.tone === "warn" ? "bg-[#c7843b]" : "bg-[#8a8e85]")} />{status.label}</span>}</div>
          <p className="mt-1 text-[15px] text-[#5B5B57]">{L(ctx, "Seu assistente comercial.", "Your sales assistant.")}</p>
        </div>
        <div role="group" aria-label={L(ctx, "Período", "Period")} className="inline-flex rounded-full border border-[#e0e2d7] bg-white p-1">
          {[7, 30, 90].map((x) => <button key={x} onClick={() => setDays(x)} aria-pressed={days === x} className={cx("min-h-[36px] rounded-full px-3.5 text-[13.5px]", days === x ? "bg-[#0E1014] font-medium text-white" : "text-[#5B5B57]")}>{x} {L(ctx, "dias", "days")}</button>)}
        </div>
      </div>
      {d?.illustrative && <p className="mt-3 inline-block rounded-full bg-[#ECEEFF] px-3 py-1 text-[12.5px] text-[#3F4CF2]">{L(ctx, "Demonstração ilustrativa · dados fictícios", "Illustrative demo · fictional data")}</p>}
      <div className="scroll-thin mt-4 flex gap-5 overflow-x-auto border-b border-[#e0e2d7]" role="tablist">
        {tabs.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`site-tab-${k}`} className={cx("min-h-[46px] shrink-0 border-b-2 text-[14.5px]", tab === k ? "border-[#0E1014] font-medium" : "border-transparent text-[#5B5B57]")}>{label}</button>)}
      </div>

      {d === undefined ? <p className="mt-6 text-[14px] text-[#5B5B57]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
        : d === null ? <p className={cx(card, "mt-6 p-6 text-[14.5px]")}>{err ? L(ctx, "Não foi possível carregar os dados agora.", "Couldn't load the data right now.") : L(ctx, "O assistente ainda não foi configurado para o seu site. A equipe Forma faz a configuração com você.", "The assistant isn't set up for your site yet.")}</p>
        : <div className="mt-5 grid gap-5">
          {tab === "overview" && <>
            {!installed && <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#ecdcb9] bg-[#fbf5e8] px-4 py-3 text-[14px]" data-testid="install-needed"><span className="min-w-0 flex-1">{L(ctx, "Ainda não recebemos sinal do assistente no seu site. Os números aparecem assim que ele for instalado e usado.", "No signal from the assistant yet.")}</span><button onClick={() => setTab("config")} className="min-h-[40px] rounded-full bg-[#0E1014] px-4 text-[13.5px] font-medium text-white">{L(ctx, "Ver instalação", "See installation")}</button></div>}
            <section className="grid gap-4 md:grid-cols-3">{["orders_prepared", "cart_value", "conversation_to_whatsapp"].map(big)}</section>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
              <section className={cx(card, "p-5 sm:p-6")} data-testid="site-funnel">
                <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="serif text-[20px]">{L(ctx, "Funil de pedidos", "Order funnel")}</h2><span className="text-[12.5px] text-[#5B5B57]">{L(ctx, "% sobre conversas iniciadas · cada visita conta uma vez", "% of conversations started · once per visit")}</span></div>
                <div className="mt-4 grid gap-3">{steps.map(([label, n]) => { const pct = base ? Math.round((n / base) * 1000) / 10 : null; return (
                  <div key={label} className="grid grid-cols-[minmax(0,170px)_minmax(0,1fr)_auto] items-center gap-3 text-[14px]">
                    <span className="truncate">{label}</span>
                    <span className="h-2.5 rounded-full bg-[#ecebe3]"><span className="block h-2.5 rounded-full bg-[#8F98FF]" style={{ width: `${base ? Math.max(2, (n / base) * 100) : 0}%` }} /></span>
                    <span className="tnum whitespace-nowrap text-right"><b className="font-medium">{num(n, ctx.lang)}</b>{pct != null && <span className="ml-1.5 text-[12.5px] text-[#5B5B57]">{num(pct, ctx.lang)}%</span>}</span>
                  </div>); })}</div>
                <p className="mt-4 text-[12.5px] text-[#4A4A47]">{L(ctx, "Abrir o WhatsApp não confirma que a mensagem foi enviada nem que a compra aconteceu. Repetir o clique com o mesmo carrinho conta como um pedido.", "Opening WhatsApp doesn't confirm the message or the purchase.")}</p>
              </section>
              <section className={cx(card, "p-5 sm:p-6")}>
                <h2 className="serif text-[20px]">{L(ctx, "Pedidos preparados recentes", "Recent prepared orders")}</h2>
                {!d.orders.length ? <p className="mt-3 text-[14px] text-[#5B5B57]">{L(ctx, "Nenhum pedido preparado no período.", "No orders prepared in the period.")}</p>
                  : <ul className="mt-2 divide-y divide-[#ecebe3]">{d.orders.slice(0, 4).map((o, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-[14px]"><span className="min-w-0 flex-1">{o.items?.length ? o.items.map((x) => `${x.qty}× ${x.name}`).join(" · ") : L(ctx, "Itens fora do catálogo registrado", "Items outside the recorded catalog")}</span><b className="tnum font-medium">{o.value == null ? "—" : money(o.value, org.currency, ctx.lang, 2)}</b><span className="text-[12.5px] text-[#6B6B66]">{dateTime(o.at, ctx.lang, tz)}</span></li>)}</ul>}
                <p className="mt-2 text-[12.5px] text-[#5B5B57]">{L(ctx, "Anônimos: só produtos, quantidades e valor.", "Anonymous: products, quantities and value only.")}</p>
              </section>
            </div>
            <section className="grid gap-4 md:grid-cols-3">
              <div className={cx(card, "p-5")}><h2 className="text-[14px] font-semibold">{L(ctx, "Catálogo", "Catalog")}</h2><p className="mt-1 text-[14px]">{d.menu ? `${num(d.menu.products, ctx.lang)} ${L(ctx, "produtos", "products")}${d.menu.fetched_at ? ` · ${L(ctx, "sincronizado", "synced")} ${dateTime(d.menu.fetched_at, ctx.lang, tz)}` : ""}` : L(ctx, "Sem catálogo registrado", "No catalog recorded")}</p><p className="mt-1 text-[13px] text-[#5B5B57]">{L(ctx, "Próxima sincronização", "Next sync")}: {dateTime(nextRefresh(), ctx.lang, tz)}</p></div>
              <div className={cx(card, "p-5", problems && "!border-[#ecdcb9] !bg-[#fbf5e8]")}><h2 className={cx("text-[14px] font-semibold", problems && "text-[#6e5012]")}>{problems ? L(ctx, "Precisa de atenção", "Needs attention") : L(ctx, "Erros", "Errors")}</h2><p className="mt-1 text-[14px]">{d.menu?.status === "held" ? L(ctx, "A última atualização do catálogo foi bloqueada para revisão.", "The last catalog update was held for review.") : (d.menu?.problems?.length ?? 0) > 0 ? d.menu!.problems[0] : L(ctx, "Nenhum erro.", "No errors.")}</p>{problems && <button onClick={() => setTab("catalog")} className="mt-1 text-[13.5px] font-semibold text-[#2B35C2]">{L(ctx, "Ver no catálogo", "See catalog")} →</button>}</div>
              <div className={cx(card, "p-5")}><h2 className="text-[14px] font-semibold">{L(ctx, "Assistente no site", "Assistant on the site")}</h2><p className="mt-1 flex items-center gap-2 text-[14px]"><span className={cx("h-2 w-2 rounded-full", installed ? "bg-[#5f9a3a]" : "bg-[#c7843b]")} />{installed ? `${L(ctx, "Instalado · último sinal", "Installed · last signal")} ${dateTime((d.last_seen ?? d.last_event)!, ctx.lang, tz)}` : L(ctx, "Ainda não detectado", "Not detected yet")}</p></div>
            </section>
          </>}

          {tab === "orders" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-orders">
            <h2 className="serif text-[20px]">{L(ctx, "Pedidos preparados para envio pelo WhatsApp", "Orders prepared for WhatsApp")}</h2>
            <p className="mt-1 text-[13px] text-[#4A4A47]">{L(ctx, "Anônimos: só produtos, quantidades e valor. Não representam vendas concluídas — a confirmação acontece no seu WhatsApp.", "Anonymous; not completed sales.")}</p>
            {!d.orders.length ? <p className="mt-4 text-[14px] text-[#5B5B57]">{L(ctx, "Nenhum pedido preparado no período.", "No orders prepared in the period.")}</p>
              : <ul className="mt-4 divide-y divide-[#ecebe3]">{d.orders.map((o, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3 text-[14px]">
                <span className="w-[150px] shrink-0 text-[12.5px] text-[#6B6B66]">{dateTime(o.at, ctx.lang, tz)}</span>
                <span className="min-w-0 flex-1">{o.items?.length ? o.items.map((x) => `${x.qty}× ${x.name}`).join(" · ") : L(ctx, "Itens fora do catálogo registrado", "Items outside the recorded catalog")}</span>
                <span className="tnum font-medium">{o.value == null ? <span className="text-[12.5px] font-normal text-[#5B5B57]">{L(ctx, "valor indisponível", "value unavailable")}</span> : money(o.value, org.currency, ctx.lang, 2)}</span>
              </li>)}</ul>}
            <div className="mt-5 grid gap-4 border-t border-[#ecebe3] pt-4 sm:grid-cols-3">
              {(["sessions_opened", "conversations_started", "sessions_with_products"] as const).map((id) => { const x = m(id); return x ? <div key={id}><b className="tnum block text-[22px] font-medium">{x.value == null ? "—" : num(x.value, ctx.lang)}</b><span className="text-[13px] text-[#5B5B57]">{L(ctx, METRICS[id].pt, METRICS[id].en)}</span><div><How ctx={ctx} id={id} /></div></div> : null; })}
            </div>
          </section>}

          {tab === "catalog" && <section className={cx(card, "p-5 sm:p-6")} data-testid="site-menu">
            <h2 className="serif text-[20px]">{L(ctx, "Catálogo sincronizado", "Synced catalog")}</h2>
            {!d.menu ? <p className="mt-3 text-[14px] text-[#5B5B57]">{L(ctx, "Nenhum catálogo registrado ainda.", "No catalog recorded yet.")}</p> : <>
              <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Situação", "Status")}</dt><dd className="font-medium">{d.menu.status === "ok" ? L(ctx, "Em dia", "Up to date") : L(ctx, "Última atualização bloqueada", "Last update held")}</dd></div>
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Produtos", "Products")}</dt><dd className="font-medium">{num(d.menu.products, ctx.lang)}</dd></div>
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Última sincronização bem-sucedida", "Last successful sync")}</dt><dd>{d.menu.fetched_at ? dateTime(d.menu.fetched_at, ctx.lang, tz) : "—"}</dd></div>
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Próxima sincronização", "Next sync")}</dt><dd>{dateTime(nextRefresh(), ctx.lang, tz)}</dd></div>
              </dl>
              {d.menu.status === "held" && <div className="mt-4 rounded-2xl bg-[#f6ecd9] px-4 py-3 text-[13.5px] text-[#5c4413]"><b className="font-medium">{L(ctx, "Atualização suspeita bloqueada.", "Suspicious update held.")}</b> {L(ctx, "O catálogo anterior continua no ar até alguém revisar.", "The previous catalog stays live until reviewed.")}{d.menu.problems.length > 0 && <ul className="mt-2 list-disc pl-5">{d.menu.problems.map((x) => <li key={x}>{x}</li>)}</ul>}</div>}
              {d.menu.changes.length > 0 && <div className="mt-4"><h3 className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5B5B57]">{L(ctx, "Mudanças na última verificação", "Changes in the last check")}</h3><ul className="mt-2 grid gap-1 text-[13.5px]">{d.menu.changes.slice(0, 12).map((x) => <li key={x}>• {x}</li>)}</ul></div>}
              <p className="mt-4 text-[12.5px] text-[#5B5B57]">{L(ctx, "O catálogo é lido do seu próprio site todo dia às 06:00. Mudanças grandes ou estranhas (preços muito diferentes, categorias vazias) ficam bloqueadas para revisão.", "Read from your own site daily at 06:00; odd changes are held for review.")}</p>
            </>}
          </section>}

          {tab === "config" && <>
            <section className={cx(card, "p-5 sm:p-6")} data-testid="site-config">
              <h2 className="serif text-[20px]">{L(ctx, "Configurações", "Settings")}</h2>
              <dl className="mt-4 grid gap-3 text-[14px] sm:grid-cols-2">
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Site", "Site")}</dt><dd className="break-all">{d.site ?? "—"}</dd></div>
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "WhatsApp que recebe os pedidos", "WhatsApp receiving orders")}</dt><dd>{d.whatsapp ? `+${d.whatsapp.slice(0, 2)} ${d.whatsapp.slice(2, 4)} ${d.whatsapp.slice(4, -4)}-${d.whatsapp.slice(-4)}` : "—"}</dd></div>
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Texto do botão", "Button text")}</dt><dd>Fazer pedido</dd></div>
                <div><dt className="text-[12.5px] text-[#5B5B57]">{L(ctx, "Respostas", "Answers")}</dt><dd>{L(ctx, "Apenas com o que o seu site publica", "Only from what your site publishes")}</dd></div>
              </dl>
              <p className="mt-4 text-[12.5px] text-[#5B5B57]">{L(ctx, "Para mudar o número, o texto do botão ou as respostas, fale com a equipe Forma.", "To change these, talk to the Forma team.")}</p>
            </section>
            {/* Installing is Forma's job: customers only see whether the assistant is live; the snippet and steps are for Forma staff. */}
            {ctx.snap.me.staff ? (
            <section className={cx(card, "p-5 sm:p-6")} data-testid="site-install">
                <h2 className="serif text-[20px]">{L(ctx, "Instalação", "Installation")}</h2>
                <p className={cx("mt-3 inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px]", installed ? "bg-[#E6E8FF] text-[#2B35C2]" : "bg-[#f6ecd9] text-[#6e5012]")}><Icon name={installed ? "check" : "alert"} size={14} />{installed ? `${L(ctx, "Detectado no site", "Detected on the site")} · ${dateTime((d.last_seen ?? d.last_event)!, ctx.lang, tz)}` : L(ctx, "Ainda não detectado", "Not detected yet")}</p>
                <ol className="mt-4 grid gap-2 text-[14px]"><li>1. {L(ctx, "No painel da sua loja, abra a área de códigos personalizados (rodapé ou “HTML extra”).", "Open the custom code area in your store admin.")}</li><li>2. {L(ctx, "Cole a linha abaixo e salve.", "Paste the line below and save.")}</li><li>3. {L(ctx, "Abra o site: o botão “Fazer pedido” aparece no canto da tela.", "The “Fazer pedido” button appears.")}</li></ol>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <code className="min-w-0 flex-1 basis-[280px] break-all rounded-2xl bg-[#0E1014] px-4 py-3 font-mono text-[12.5px] text-[#E6E8FF]">{SNIPPET}</code>
                  <button onClick={() => { navigator.clipboard?.writeText(SNIPPET); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="min-h-[44px] rounded-full border border-[#d6d8cc] bg-white px-4 text-[13.5px]">{copied ? L(ctx, "Copiado", "Copied") : L(ctx, "Copiar", "Copy")}</button>
                </div>
                <p className="mt-3 text-[12.5px] text-[#5B5B57]">{L(ctx, "O assistente não usa cookies e não coleta dados pessoais: registra só etapas anônimas.", "No cookies, no personal data: only anonymous steps.")}</p>
              </section>
            ) : !installed ? (
              <section className={cx(card, "p-5 sm:p-6")} data-testid="site-install-customer">
                <h2 className="serif text-[20px]">{L(ctx, "Instalação", "Installation")}</h2>
                <p className="mt-2 text-[14px] text-[#4A4A47]">{L(ctx, "A equipe Forma instala o assistente no seu site com você. Assim que ele aparecer no site, este painel passa a mostrar os resultados.", "The Forma team installs the assistant on your site with you. Once it is live, this page shows the results.")}</p>
              </section>
            ) : null}
            <section className="flex flex-wrap items-center gap-3 rounded-[22px] border border-dashed border-[#d6d8cc] p-5">
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#4e6b38]">{L(ctx, "Capacidades do sales.", "sales. capabilities")}</span>
              <span className="min-w-0 flex-1 text-[14px]"><b className="font-semibold">{L(ctx, "Captação e qualificação de contatos", "Lead capture and qualification")}</b> — {L(ctx, "para quem vende por orçamento em vez de carrinho. Em desenvolvimento, ainda não disponível.", "for quote-based businesses. In development.")}</span>
              <a href={`mailto:contato@agentsbyforma.com?subject=${encodeURIComponent(`Interesse: captação de contatos — ${org.name}`)}`} className="min-h-[44px] content-center text-[14px] font-semibold text-[#2B35C2]">{L(ctx, "Registrar interesse", "Register interest")} →</a>
            </section>
          </>}
        </div>}
    </div>
  );
}
