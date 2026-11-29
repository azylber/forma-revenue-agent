// Customer-facing view of the Forma Impact Engine: metric names, "Como medimos" definitions, honest states
// (unavailable ≠ no activity ≠ zero), period handling, the Resultados page and the monthly report.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { dateTime, money, num } from "../../portal/i18n";
import type { AgentImpact, CatalogAgent, Impact, ImpactMetric, Lang } from "../../portal/types";
import { Icon } from "../icons";
import { cx } from "../ui";
import { usePortal } from "./context";
import type { PageCtx } from "./workspace-pages";

export const L = (ctx: { lang: Lang }, pt: string, en: string) => (ctx.lang === "pt-BR" ? pt : en);
export const card = "rounded-[22px] border border-[#e0e2d7] bg-[#fcfbf7]";

/** Metric names and how each is measured. Business language; never "sales" for things that aren't sales. */
export const METRICS: Record<string, { pt: string; en: string; how: string; howEn: string; note?: string }> = {
  customers_reached: { pt: "Clientes alcançados", en: "Customers reached", how: "Clientes diferentes que receberam ao menos uma mensagem de campanha no período.", howEn: "Distinct customers who received at least one campaign message." },
  messages_sent: { pt: "Mensagens enviadas", en: "Messages sent", how: "Mensagens de campanha aceitas pelo WhatsApp oficial. Um cliente pode receber mais de uma.", howEn: "Campaign messages accepted by the official WhatsApp API." },
  campaigns_started: { pt: "Campanhas realizadas", en: "Campaigns run", how: "Campanhas aprovadas que começaram a enviar no período.", howEn: "Approved campaigns that started sending in the period." },
  messages_delivered: { pt: "Mensagens entregues", en: "Messages delivered", how: "Confirmação de entrega enviada pelo WhatsApp.", howEn: "Delivery receipts sent by WhatsApp." },
  messages_read: { pt: "Mensagens lidas", en: "Messages read", how: "Confirmação de leitura do WhatsApp. Quem desativa a confirmação de leitura não aparece aqui.", howEn: "WhatsApp read receipts; people who turned them off aren't counted." },
  replies: { pt: "Respostas recebidas", en: "Replies received", how: "Mensagens recebidas do cliente depois de uma campanha. Uma resposta não é uma venda nem um cliente recuperado.", howEn: "Customer messages after a campaign. A reply is not a sale." },
  reply_rate: { pt: "Taxa de resposta", en: "Reply rate", how: "Respostas recebidas ÷ mensagens entregues no período.", howEn: "Replies ÷ delivered messages." },
  tracked_clicks: { pt: "Cliques rastreados", en: "Tracked clicks", how: "Links rastreados nas mensagens ainda não estão implementados.", howEn: "Tracked links aren't implemented yet." },
  click_rate: { pt: "Taxa de clique", en: "Click rate", how: "Depende dos cliques rastreados, ainda não implementados.", howEn: "Depends on tracked clicks, not implemented yet." },
  orders_after_campaign: { pt: "Pedidos registrados após campanhas", en: "Orders after campaigns", how: "Pedidos que a sua empresa compartilhou com a Forma, feitos por clientes depois de uma campanha. Associação não prova que a campanha causou o pedido.", howEn: "Orders you shared with Forma, placed after a campaign. Association isn't causation." },
  orders_after_campaign_value: { pt: "Valor desses pedidos", en: "Value of those orders", how: "Soma dos pedidos registrados após campanhas, conforme os dados que sua empresa compartilhou.", howEn: "Sum of those orders as shared by your company." },
  sessions_opened: { pt: "Sessões com o chat aberto", en: "Sessions with the chat opened", how: "Visitas ao site em que alguém abriu o chat. Cada visita conta uma vez.", howEn: "Site visits where the chat was opened; once per visit." },
  conversations_started: { pt: "Conversas iniciadas", en: "Conversations started", how: "Visitas em que a pessoa interagiu: escreveu, montou um cardápio ou adicionou um prato.", howEn: "Visits where the person interacted (typed, planned or added a dish)." },
  sessions_with_products: { pt: "Sessões com pratos adicionados", en: "Sessions with dishes added", how: "Visitas em que ao menos um prato foi adicionado ao pedido.", howEn: "Visits where at least one dish was added." },
  orders_built: { pt: "Pedidos montados", en: "Orders built", how: "Visitas em que a pessoa revisou um pedido com ao menos um prato.", howEn: "Visits where someone reviewed an order with at least one dish." },
  whatsapp_clicks: { pt: "Cliques para WhatsApp", en: "WhatsApp clicks", how: "Toques em “Enviar pedido no WhatsApp”. Abrir o WhatsApp não garante que a mensagem foi enviada nem que a compra aconteceu.", howEn: "Taps on “Send order on WhatsApp”. Not a confirmed message or purchase." },
  cart_value: { pt: "Valor dos carrinhos encaminhados", en: "Value of carts forwarded", how: "Soma dos pedidos preparados para envio pelo WhatsApp, calculada pela Forma com os pratos, quantidades e preços do cardápio registrado. Representa oportunidades de compra, não vendas concluídas.", howEn: "Sum of orders prepared for WhatsApp, priced by Forma from the recorded menu. Purchase opportunities, not completed sales.", note: "Oportunidades de compra, não vendas concluídas." },
  conversation_to_whatsapp: { pt: "Conversão de conversa em clique para WhatsApp", en: "Conversation → WhatsApp click", how: "Visitas com clique para WhatsApp ÷ visitas com conversa iniciada.", howEn: "Visits with a WhatsApp click ÷ visits with a conversation." },
  assets_monitored: { pt: "Ativos monitorados", en: "Assets monitored", how: "Produtos e imagens cadastrados para proteção (situação atual, não do período).", howEn: "Products and images registered for protection (current)." },
  searches: { pt: "Buscas realizadas", en: "Searches run", how: "Buscas concluídas em marketplaces e na web.", howEn: "Completed marketplace and web searches." },
  matches_found: { pt: "Possíveis correspondências", en: "Possible matches", how: "Resultados encontrados para revisão. Semelhança visual não prova violação.", howEn: "Results found for review. Similarity isn't proof of infringement." },
  matches_reviewed: { pt: "Correspondências revisadas", en: "Matches reviewed", how: "Resultados decididos por uma pessoa da sua equipe.", howEn: "Results decided by a person on your team." },
  investigations: { pt: "Investigações documentadas", en: "Investigations documented", how: "Casos abertos com evidências registradas.", howEn: "Cases opened with recorded evidence." },
  notices_prepared: { pt: "Notificações preparadas", en: "Notices prepared", how: "Rascunhos de notificação criados. Nenhuma é enviada sem aprovação, e preparar não significa que o conteúdo foi removido.", howEn: "Notice drafts created; none is sent without approval." },
  documents_analyzed: { pt: "Documentos analisados", en: "Documents analyzed", how: "Contratos com o texto lido com sucesso.", howEn: "Contracts whose text was read successfully." },
  comparisons: { pt: "Comparações concluídas", en: "Comparisons completed", how: "Comparações entre duas versões de contrato.", howEn: "Comparisons between two contract versions." },
  changes_identified: { pt: "Alterações identificadas", en: "Changes identified", how: "Cláusulas adicionadas, removidas ou modificadas encontradas nas comparações.", howEn: "Clauses added, removed or modified." },
  clauses_flagged: { pt: "Cláusulas sinalizadas", en: "Clauses flagged", how: "Alterações classificadas como de atenção média ou alta. Não é aconselhamento jurídico.", howEn: "Changes rated medium or high attention. Not legal advice." },
  obligations_extracted: { pt: "Obrigações e prazos extraídos", en: "Obligations and deadlines extracted", how: "A extração de obrigações e prazos ainda não é medida separadamente.", howEn: "Not measured separately yet." },
  not_operational: { pt: "Métricas do agente", en: "Agent metrics", how: "Este agente ainda não registra eventos medidos.", howEn: "This agent doesn't record measured events yet." },
};

export const REASON = (ctx: { lang: Lang }, r?: string) =>
  r === "whatsapp_not_connected" ? L(ctx, "Disponível quando o WhatsApp oficial estiver conectado", "Available once the official WhatsApp is connected")
    : L(ctx, "Ainda não medido", "Not measured yet");

/** Most meaningful observable metrics per agent, for cards. */
export const KEY: Record<string, string[]> = {
  revenue: ["customers_reached", "replies", "reply_rate"],
  site: ["orders_built", "whatsapp_clicks", "cart_value"],
  rights: ["matches_reviewed", "investigations", "notices_prepared"],
  "contract-intelligence": ["comparisons", "changes_identified", "clauses_flagged"],
};

export function fmt(ctx: PageCtx, m: Pick<ImpactMetric, "unit">, v: number) {
  return m.unit === "money" ? money(v, ctx.org.currency, ctx.lang, v % 1 ? 2 : 0) : m.unit === "percent" ? `${num(v, ctx.lang)}%` : num(v, ctx.lang);
}
export function variation(ctx: PageCtx, m: ImpactMetric): { text: string; up: boolean } | null {
  if (m.value == null || m.prev == null || m.state) return null;
  if (m.unit === "percent") { const d = Math.round((m.value - m.prev) * 10) / 10; return d ? { text: `${d > 0 ? "+" : ""}${num(d, ctx.lang)} p.p.`, up: d > 0 } : null; }
  if (m.prev === 0) return m.value > 0 ? { text: L(ctx, "novo no período", "new this period"), up: true } : null;
  const p = Math.round(((m.value - m.prev) / m.prev) * 100);
  return p ? { text: `${p > 0 ? "+" : ""}${p}%`, up: p > 0 } : null;
}

// ───────────── periods ─────────────
export interface Period { key: string; from: string; to: string; label: string; days: number }
export function rolling(days: number, lang: Lang): Period {
  const to = new Date(Math.ceil(Date.now() / 60_000) * 60_000);
  return { key: `d${days}`, from: new Date(to.getTime() - days * 86_400_000).toISOString(), to: to.toISOString(), days, label: lang === "pt-BR" ? `Últimos ${days} dias` : `Last ${days} days` };
}
/** Calendar months in Brasília time (UTC−3). */
export function month(offset: number, lang: Lang): Period {
  const now = new Date(Date.now() - 3 * 3_600_000);
  const y = now.getUTCFullYear(), m = now.getUTCMonth() - offset;
  const from = new Date(Date.UTC(y, m, 1, 3)), to = new Date(Date.UTC(y, m + 1, 1, 3));
  const label = from.toLocaleDateString(lang, { month: "long", year: "numeric", timeZone: "UTC" });
  return { key: `m${offset}`, from: from.toISOString(), to: (offset === 0 ? new Date(Math.min(to.getTime(), Date.now() + 60_000)) : to).toISOString(), days: Math.round((to.getTime() - from.getTime()) / 86_400_000), label: label[0].toUpperCase() + label.slice(1) };
}

export function useImpact(ctx: PageCtx, p: Period) {
  const { actions } = usePortal();
  const [imp, setImp] = useState<Impact | null | undefined>(undefined);
  useEffect(() => {
    let alive = true; setImp(undefined);
    actions.impact(ctx.org.id, p.from, p.to).then((x) => alive && setImp(x)).catch(() => alive && setImp(null));
    return () => { alive = false; };
  }, [actions, ctx.org.id, p.from, p.to, ctx.snap.entitlements]); // eslint-disable-line react-hooks/exhaustive-deps
  return imp;
}

export function How({ ctx, id }: { ctx: PageCtx; id: string }) {
  const d = METRICS[id];
  if (!d) return null;
  return (
    <details className="group relative inline-block text-[12px] text-[#747970]">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 hover:text-[#20251f]" aria-label={`${L(ctx, "Como medimos", "How we measure")}: ${L(ctx, d.pt, d.en)}`}><Icon name="info" size={13} /> {L(ctx, "Como medimos", "How we measure")}</summary>
      <p className="mt-1 max-w-[300px] text-[12.5px] leading-snug text-[#5f645c]">{L(ctx, d.how, d.howEn)}</p>
    </details>
  );
}

/** One metric with its honest state. */
export function Metric({ ctx, m, size = "md", agent }: { ctx: PageCtx; m: ImpactMetric; size?: "md" | "lg"; agent?: AgentImpact }) {
  const d = METRICS[m.id];
  const v = variation(ctx, m);
  return (
    <div className="min-w-0" data-testid={`m-${m.id}`}>
      <div className={cx("tnum font-medium leading-tight tracking-[-0.02em]", size === "lg" ? "text-[28px] sm:text-[30px]" : "text-[24px]", m.value == null && "!text-[15px] !font-normal text-[#747970]")}>
        {m.value == null ? "—" : agent && !agent.ever ? <span className="text-[#9a9e95]">{fmt(ctx, m, m.value)}</span> : fmt(ctx, m, m.value)}
      </div>
      <div className="mt-0.5 text-[13px] leading-snug">{d ? L(ctx, d.pt, d.en) : m.id}</div>
      {m.value == null ? <div className="text-[11.5px] text-[#747970]">{REASON(ctx, m.reason)}</div>
        : v ? <div className={cx("text-[11.5px]", v.up ? "text-[#3f6b2e]" : "text-[#8a5a2b]")}>{v.text} <span className="text-[#747970]">{L(ctx, "vs. período anterior", "vs. previous period")}</span></div> : null}
      {d?.note && m.value != null && <div className="text-[11.5px] text-[#747970]">{d.note}</div>}
      <How ctx={ctx} id={m.id} />
    </div>
  );
}

const CLASS: Record<string, [string, string]> = { activity: ["Atividade registrada", "Recorded activity"], outcome: ["Resultado observado", "Observed outcome"], estimate: ["Estimativa", "Estimate"] };

// ───────────── Resultados ─────────────
export function Results({ ctx, word }: { ctx: PageCtx; word: (a: CatalogAgent, cls?: string) => ReactNode }) {
  const { snap, org } = ctx;
  const periods = useMemo(() => [rolling(7, ctx.lang), rolling(30, ctx.lang), rolling(90, ctx.lang), month(0, ctx.lang), month(1, ctx.lang), month(2, ctx.lang)], [ctx.lang]);
  const [pk, setPk] = useState("d30");
  const p = periods.find((x) => x.key === pk) ?? periods[1];
  const imp = useImpact(ctx, p);
  const [only, setOnly] = useState<string>("all");
  const ids = Object.keys(imp?.agents ?? {});
  const shown = ids.filter((id) => only === "all" || only === id);
  const agentOf = (id: string) => snap.catalog.find((c) => c.id === id);
  const download = () => {
    if (!imp) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([reportHtml(ctx, imp, p, agentOf)], { type: "text/html" }));
    a.download = `forma-${org.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}-${p.from.slice(0, 10)}.html`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div data-testid="results-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="serif text-[32px] leading-tight sm:text-[40px]">{L(ctx, "Resultados", "Results")}</h1>
          <p className="mt-1 text-[14.5px] text-[#747970]">{L(ctx, "O trabalho de cada agente, medido pela Forma.", "What each agent did, measured by Forma.")}</p></div>
        <div className="flex flex-wrap gap-2">
          <select value={pk} onChange={(e) => setPk(e.target.value)} className="h-11 rounded-full border border-[#e0e2d7] bg-white px-4 text-[14px]" aria-label={L(ctx, "Período", "Period")} data-testid="results-period">
            {periods.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
          </select>
          <button onClick={download} disabled={!imp} className="inline-flex h-11 items-center gap-2 rounded-full border border-[#d6d8cc] bg-white px-4 text-[14px] hover:border-[#3b5a2a] disabled:opacity-50" data-testid="download-report"><Icon name="download" size={16} /> {p.key.startsWith("m") ? L(ctx, "Baixar relatório mensal", "Download monthly report") : L(ctx, "Baixar relatório", "Download report")}</button>
        </div>
      </div>
      {imp?.illustrative && <p className="mt-3 inline-block rounded-full bg-[#eef0e6] px-3 py-1 text-[12.5px] text-[#3b5a2a]">{L(ctx, "Demonstração ilustrativa · dados fictícios", "Illustrative demo · fictional data")}</p>}
      {ids.length > 1 && (
        <div className="scroll-thin mt-4 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={L(ctx, "Filtrar por agente", "Filter by agent")}>
          {["all", ...ids].map((id) => { const a = agentOf(id); return <button key={id} onClick={() => setOnly(id)} aria-pressed={only === id} className={cx("min-h-[38px] shrink-0 rounded-full px-4 text-[13.5px]", only === id ? "bg-[#202d1c] text-white" : "border border-[#e0e2d7] bg-white")}>{id === "all" ? L(ctx, "Todos", "All") : a ? word(a, "text-[15px]") : id}</button>; })}
        </div>
      )}
      {imp === undefined ? <p className="mt-6 text-[14px] text-[#747970]" role="status">{L(ctx, "Carregando…", "Loading…")}</p>
        : imp === null ? <p className="mt-6 text-[14px] text-[#a33a2c]">{L(ctx, "Não foi possível carregar os resultados agora.", "Couldn't load results right now.")}</p>
        : !ids.length ? <p className={cx(card, "mt-6 p-6 text-[14.5px] text-[#747970]")}>{L(ctx, "Nenhum agente ativo no momento.", "No active agents.")}</p>
        : shown.map((id) => {
          const a = agentOf(id); const ag = imp.agents[id];
          return (
            <section key={id} className={cx(card, "mt-5 overflow-hidden")} data-testid={`results-${id}`}>
              <header className="flex flex-wrap items-center gap-3 border-b border-[#ecebe3] px-5 py-4">
                {a && word(a, "text-[24px]")}
                <span className="text-[12.5px] text-[#747970]">{!ag.ever ? L(ctx, "Sem atividade registrada até agora", "No activity recorded yet") : ag.last ? `${L(ctx, "Último registro", "Last record")}: ${dateTime(ag.last, ctx.lang, org.timezone)}` : ""}</span>
              </header>
              <table className="w-full text-left text-[14px]">
                <thead className="sr-only sm:not-sr-only"><tr className="text-[11.5px] uppercase tracking-[0.06em] text-[#747970]"><th className="px-5 py-2 font-medium">{L(ctx, "Métrica", "Metric")}</th><th className="px-3 py-2 text-right font-medium">{p.label}</th><th className="hidden px-3 py-2 text-right font-medium sm:table-cell">{L(ctx, "Período anterior", "Previous period")}</th><th className="hidden px-5 py-2 font-medium md:table-cell">{L(ctx, "Tipo", "Type")}</th></tr></thead>
                <tbody className="divide-y divide-[#ecebe3]">
                  {ag.metrics.map((m) => { const d = METRICS[m.id]; const v = variation(ctx, m); return (
                    <tr key={m.id} className="align-top">
                      <td className="px-5 py-3"><span className="font-medium">{d ? L(ctx, d.pt, d.en) : m.id}</span><div className="mt-0.5"><How ctx={ctx} id={m.id} /></div></td>
                      <td className="tnum whitespace-nowrap px-3 py-3 text-right">{m.value == null ? <span className="text-[12.5px] text-[#747970]">{REASON(ctx, m.reason)}</span> : <><b className="text-[16px] font-medium">{fmt(ctx, m, m.value)}</b>{v && <div className={cx("text-[11.5px]", v.up ? "text-[#3f6b2e]" : "text-[#8a5a2b]")}>{v.text}</div>}</>}</td>
                      <td className="tnum hidden whitespace-nowrap px-3 py-3 text-right text-[#747970] sm:table-cell">{m.state ? L(ctx, "situação atual", "current") : m.prev == null ? "—" : fmt(ctx, m, m.prev)}</td>
                      <td className="hidden px-5 py-3 text-[12.5px] text-[#747970] md:table-cell">{L(ctx, ...CLASS[m.class])}</td>
                    </tr>); })}
                </tbody>
              </table>
            </section>
          );
        })}
      <p className="mt-5 text-[12.5px] leading-relaxed text-[#747970]">{L(ctx, "A Forma mostra apenas o que consegue observar e registrar diretamente. Não somamos métricas diferentes em um único valor, não chamamos respostas ou carrinhos de vendas e só mostramos estimativas com método documentado.", "Forma only shows what it can observe and record directly. Different metrics are never added into one number, replies and carts are never called sales, and estimates need a documented method.")}</p>
    </div>
  );
}

export function reportHtml(ctx: PageCtx, imp: Impact, p: Period, agentOf: (id: string) => CatalogAgent | undefined) {
  const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
  const name = (a?: CatalogAgent) => (a ? (a.id === "contract-intelligence" ? "contracts." : `${a.name.split(" ")[0].toLowerCase()}.`) : "");
  const sections = Object.entries(imp.agents).map(([id, ag]) => {
    const rows = ag.metrics.map((m) => { const d = METRICS[m.id]; return `<tr><td>${esc(d ? L(ctx, d.pt, d.en) : m.id)}<div class="how">${esc(d ? L(ctx, d.how, d.howEn) : "")}</div></td><td class="n">${m.value == null ? esc(REASON(ctx, m.reason)) : esc(fmt(ctx, m, m.value))}</td><td class="n p">${m.state ? esc(L(ctx, "situação atual", "current")) : m.prev == null ? "—" : esc(fmt(ctx, m, m.prev))}</td><td class="p">${esc(L(ctx, ...CLASS[m.class]))}</td></tr>`; }).join("");
    return `<h2>${esc(name(agentOf(id)))}</h2><p class="p">${ag.ever ? "" : esc(L(ctx, "Sem atividade registrada até agora.", "No activity recorded yet."))}</p><table><tr><th>${esc(L(ctx, "Métrica", "Metric"))}</th><th class="n">${esc(p.label)}</th><th class="n">${esc(L(ctx, "Período anterior", "Previous period"))}</th><th>${esc(L(ctx, "Tipo", "Type"))}</th></tr>${rows}</table>`;
  }).join("");
  return `<!doctype html><meta charset="utf-8"><title>${esc(ctx.org.name)} — ${esc(p.label)}</title>
<style>body{font:15px/1.5 Georgia,serif;color:#20251f;max-width:820px;margin:40px auto;padding:0 24px}h1{font-size:34px;margin:0}h2{font-size:24px;margin:34px 0 4px}table{width:100%;border-collapse:collapse;margin:10px 0}th,td{padding:9px 6px;border-bottom:1px solid #e0e2d7;font:14px/1.4 system-ui,sans-serif;text-align:left;vertical-align:top}th{font-size:12px;color:#747970;text-transform:uppercase;letter-spacing:.05em}.n{text-align:right;white-space:nowrap}.p,.how{color:#747970}.how{font-size:12px;margin-top:2px}.sub{color:#5f645c;font:14px system-ui}.foot{margin-top:30px;color:#747970;font:12px/1.5 system-ui}</style>
<p class="sub">forma. · ${esc(L(ctx, "Relatório de resultados", "Results report"))}${imp.illustrative ? ` · ${esc(L(ctx, "DEMONSTRAÇÃO — dados fictícios", "DEMO — fictional data"))}` : ""}</p><h1>${esc(ctx.org.name)}</h1><p class="sub">${esc(p.label)} · ${esc(new Date(imp.from).toLocaleDateString(ctx.lang))} – ${esc(new Date(imp.to).toLocaleDateString(ctx.lang))}</p>
${sections}
<p class="foot">${esc(L(ctx, "Métricas registradas diretamente pela Forma. Respostas, cliques e carrinhos encaminhados ao WhatsApp não são vendas concluídas. Semelhança visual não prova violação. Análises de contrato não são aconselhamento jurídico. Nenhuma estimativa de retorno financeiro é incluída sem método documentado.", "Metrics recorded directly by Forma. Replies, clicks and carts forwarded to WhatsApp are not completed sales. No financial return is estimated without a documented method."))}</p>`;
}
