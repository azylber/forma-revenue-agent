import { useEffect, useMemo, useRef, useState } from "react";
import { formatDatePt } from "../../domain/dates";
import { formatPhone } from "../../domain/phone";
import { CATEGORY_LABEL } from "../../domain/segments";
import { LIFECYCLE_LABEL } from "../../domain/stats";
import { firstName } from "../../domain/templates";
import { serviceWindow } from "../../domain/window";
import { sendReply, suggestReplies, updateConversation, type Conversation } from "../../demo/state";
import { AgentMark } from "../agent-art";
import { Icon } from "../icons";
import { useStore } from "../store";
import { Badge, Button, Callout, cx, Empty, fmtBRL, fmtRelative, inputCls, PageHeader, Toggle } from "../ui";

type Filter = "atencao" | "vendas" | "nao_lidas" | "todas";
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const SALES = /quero|pedir|pedido pra|reserv|repetir|kit|cardapio|cupom|desconto|opcoes|manda|quanto custa|valor|preco/;
const lastIn = (c: Conversation) => c.messages.filter((m) => m.dir === "in").at(-1);
const needsAttention = (c: Conversation) => c.escalated || (c.unread > 0 && !SALES.test(norm(lastIn(c)?.text ?? "")) && !/^(sair|parar)$/i.test((lastIn(c)?.text ?? "").trim()));
const isSale = (c: Conversation) => SALES.test(norm(lastIn(c)?.text ?? "")) && !c.messages.some((m) => m.dir === "out" && m.by === "humano" && m.at > (lastIn(c)?.at ?? ""));

export function InboxPage() {
  const { state, stats, now, update, toast } = useStore();
  const counts = useMemo(() => ({
    atencao: state.conversations.filter(needsAttention).length,
    vendas: state.conversations.filter(isSale).length,
    nao_lidas: state.conversations.filter((c) => c.unread > 0).length,
    todas: state.conversations.length,
  }), [state.conversations]);
  const [filter, setFilter] = useState<Filter>(counts.atencao ? "atencao" : "todas");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [profile, setProfile] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const convs = useMemo(
    () =>
      [...state.conversations]
        .filter((c) => (filter === "atencao" ? needsAttention(c) : filter === "vendas" ? isSale(c) : filter === "nao_lidas" ? c.unread > 0 : true))
        .sort((a, b) => Number(b.escalated) - Number(a.escalated) || (b.lastInboundAt ?? "").localeCompare(a.lastInboundAt ?? "")),
    [state.conversations, filter],
  );
  const active = state.conversations.find((c) => c.id === activeId) ?? null;
  const customer = active ? state.customers.find((c) => c.id === active.customerId) : undefined;
  const s = customer ? stats.get(customer.id) : undefined;
  const inbound = active ? lastIn(active) : undefined;
  const win = serviceWindow(active?.lastInboundAt, now);
  const suggestions = active && inbound && customer ? suggestReplies(inbound.text, firstName(customer.name), state.business.name) : [];
  const origin = useMemo(() => {
    if (!customer) return undefined;
    const d = state.deliveries.filter((x) => x.customerId === customer.id && x.sentAt).sort((a, b) => (b.sentAt ?? "").localeCompare(a.sentAt ?? ""))[0];
    return d ? state.campaigns.find((c) => c.id === d.campaignId) : undefined;
  }, [customer, state.deliveries, state.campaigns]);
  const orders = customer ? state.orders.filter((o) => o.customerId === customer.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3) : [];

  useEffect(() => {
    if (active && active.unread > 0) update((st) => updateConversation(st, active.id, { unread: 0 }));
    setDraft("");
    setProfile(false);
    endRef.current?.scrollIntoView({ block: "end" });
  }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [active?.messages.length]);

  const send = () => {
    if (!active || !draft.trim() || !win.open) return;
    update((st, t) => sendReply(st, active.id, draft.trim(), "humano", t));
    setDraft("");
    toast("Resposta registrada (simulação — nada foi enviado)");
  };

  const Profile = active && customer && (
    <div className="space-y-5 text-[13px]">
      <div>
        <div className="text-[14px] font-semibold">{customer.name}</div>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {s && <Badge>{LIFECYCLE_LABEL[s.lifecycle]}</Badge>}
          <Badge tone={customer.consent === "opt_in" ? "good" : customer.consent === "opt_out" ? "bad" : "outline"}>{customer.consent === "opt_in" ? "Autorizado" : customer.consent === "opt_out" ? "Saiu" : "Sem consentimento"}</Badge>
        </div>
      </div>
      {origin && (
        <div className="rounded-xl bg-sage-soft/60 px-3 py-2.5">
          <div className="text-[11.5px] text-ink/55">Veio da campanha</div>
          <a href={`#/campanhas/${origin.id}`} className="font-medium text-brand hover:underline">{origin.name}</a>
        </div>
      )}
      <dl className="space-y-2">
        <div className="flex justify-between"><dt className="text-ink/50">Compras</dt><dd className="tnum">{s?.totalPurchases ?? 0}</dd></div>
        <div className="flex justify-between"><dt className="text-ink/50">Gasto total</dt><dd className="tnum">{fmtBRL(s?.lifetimeSpend ?? 0, 0)}</dd></div>
        <div className="flex justify-between"><dt className="text-ink/50">Ticket médio</dt><dd className="tnum">{fmtBRL(s?.avgOrderValue ?? 0, 0)}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-ink/50">Prefere</dt><dd className="text-right">{s?.preferredCategories.map((p) => CATEGORY_LABEL[p]).join(", ") || "—"}</dd></div>
      </dl>
      <div>
        <div className="mb-1.5 text-[12px] font-medium text-ink/60">Últimos pedidos</div>
        <ul className="space-y-1">
          {orders.map((o) => <li key={o.id} className="flex justify-between text-ink/70"><span>{formatDatePt(o.date)} · {o.items.reduce((a, i) => a + i.qty, 0)} itens</span><span className="tnum">{fmtBRL(o.total, 0)}</span></li>)}
          {!orders.length && <li className="text-ink/45">{s?.lastPurchase ? `Última compra em ${formatDatePt(s.lastPurchase)} (dados importados)` : "Sem pedidos"}</li>}
        </ul>
      </div>
      <div className="space-y-3 border-t border-line pt-4">
        <Toggle checked={active.agentPaused} onChange={(v) => update((st, t) => updateConversation(st, active.id, { agentPaused: v }, v ? "Agente pausado na conversa" : "Agente retomado na conversa", t))} label="Pausar agente nesta conversa" />
        <Toggle checked={active.escalated} onChange={(v) => update((st, t) => updateConversation(st, active.id, { escalated: v, escalationReason: v ? "Escalada manualmente" : undefined }, v ? "Conversa escalada" : "Escalada resolvida", t))} label="Precisa de atenção humana" />
        <select className={inputCls + " !h-9 text-[12.5px]"} value={active.assignedTo ?? ""} onChange={(e) => update((st, t) => updateConversation(st, active.id, { assignedTo: e.target.value || undefined }, `Conversa atribuída a ${e.target.value || "ninguém"}`, t))} aria-label="Responsável">
          <option value="">Sem responsável</option>
          {state.team.filter((m) => m.role !== "viewer").map((m) => <option key={m.id} value={m.name.split(" ")[0]}>{m.name}</option>)}
        </select>
      </div>
      <p className="text-[11.5px] leading-relaxed text-ink/45">Quem responde SAIR, PARAR ou similar vai automaticamente para a lista de supressão.</p>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1280px]">
      <PageHeader subtitle={<>Respostas dos clientes no WhatsApp, com o que precisa de você primeiro. Respostas automáticas: <b className="font-medium text-ink">{state.rules.autonomousReplies ? "ligadas" : "desligadas"}</b>.</>} />
      <div className="grid min-h-[640px] overflow-hidden rounded-2xl border border-line bg-card lg:grid-cols-[330px_minmax(0,1fr)_270px]">
        <div className={cx("flex min-h-0 flex-col border-line lg:border-r", active && "max-lg:hidden")}>
          <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line p-2" role="tablist" aria-label="Filtros">
            {([["atencao", "Precisa de atenção"], ["vendas", "Oportunidades de venda"], ["nao_lidas", "Não lidas"], ["todas", "Todas"]] as [Filter, string][]).map(([id, l]) => (
              <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={cx("whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12.5px]", filter === id ? "bg-soft font-medium text-ink" : "text-ink/55 hover:bg-soft/60")}>
                {l} <span className="tnum text-ink/45">{counts[id]}</span>
              </button>
            ))}
          </div>
          <ul className="scroll-thin max-h-[680px] flex-1 overflow-y-auto">
            {convs.slice(0, 200).map((c) => {
              const cu = state.customers.find((x) => x.id === c.customerId);
              const last = c.messages.at(-1);
              return (
                <li key={c.id}>
                  <button onClick={() => setActiveId(c.id)} className={cx("flex w-full gap-3 border-b border-line px-4 py-3 text-left hover:bg-soft/50", activeId === c.id && "bg-soft")}>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sage-soft text-[13px] font-medium text-brand">{cu?.name[0]}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={cx("truncate text-[13.5px]", c.unread ? "font-semibold" : "font-medium")}>{cu?.name}</span>
                        <span className="shrink-0 text-[11px] text-ink/45">{c.lastInboundAt ? fmtRelative(c.lastInboundAt, now) : ""}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={cx("truncate text-[12.5px]", c.unread ? "text-ink" : "text-ink/55")}>{last?.dir === "out" ? (last.by === "agente" ? "Agente: " : last.by === "campanha" ? "Campanha: " : "Você: ") : ""}{last?.text}</span>
                        {c.escalated && <span className="shrink-0 rounded bg-warn-soft px-1 text-[10.5px] text-warn">atenção</span>}
                        {c.unread > 0 && <span className="tnum ml-auto shrink-0 rounded-full bg-brand px-1.5 text-[10.5px] text-white">{c.unread}</span>}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
            {!convs.length && <li className="p-6 text-[13px] text-ink/50">Nada aqui. Tudo em dia.</li>}
          </ul>
        </div>

        <div className={cx("flex min-w-0 flex-col", !active && "max-lg:hidden")}>
          {!active || !customer ? (
            <div className="flex flex-1 items-center justify-center p-8"><Empty title="Selecione uma conversa">As respostas às campanhas aparecem aqui.</Empty></div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2.5 sm:px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <Button size="sm" variant="ghost" className="lg:hidden" icon="arrowLeft" aria-label="Voltar" onClick={() => setActiveId(null)}>{""}</Button>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold">{customer.name}</div>
                    <div className="text-[12px] text-ink/50">{formatPhone(customer.phone)}{origin ? ` · ${origin.name}` : ""}</div>
                  </div>
                </div>
                <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setProfile((p) => !p)}>{profile ? "Conversa" : "Perfil"}</Button>
              </div>
              {active.escalated && (
                <div className="flex items-center justify-between gap-3 bg-warn-soft px-4 py-2 text-[12.5px] text-warn">
                  <span>Precisa de você · {active.escalationReason ?? "o agente não respondeu com confiança"}</span>
                  <button className="shrink-0 underline" onClick={() => update((st, t) => updateConversation(st, active.id, { escalated: false }, "Escalada resolvida", t))}>Resolver</button>
                </div>
              )}
              {profile ? (
                <div className="p-5 lg:hidden">{Profile}</div>
              ) : (
                <>
                  <div className="wa-bg scroll-thin flex-1 space-y-2 overflow-y-auto px-3 py-5 sm:px-4" style={{ maxHeight: 470 }}>
                    {active.messages.map((m) => (
                      <div key={m.id} className={cx("flex", m.dir === "out" ? "justify-end" : "justify-start")}>
                        <div className={cx("max-w-[82%] rounded-lg px-3 py-2 text-[13.5px] shadow-sm", m.dir === "in" ? "rounded-tl-none bg-white" : m.by === "agente" ? "rounded-tr-none border border-dashed border-sage bg-[#eef5ec]" : "rounded-tr-none bg-[#d9fdd3]")}>
                          {m.by !== "cliente" && (
                            <div className="mb-0.5 flex items-center gap-1 text-[10.5px] font-medium text-ink/50">
                              {m.by === "agente" ? <><Icon name="sparkle" size={11} /> Agente · resposta automática</> : m.by === "campanha" ? <><Icon name="send" size={11} /> Campanha</> : <><Icon name="user" size={11} /> Equipe · humano</>}
                            </div>
                          )}
                          <p className="whitespace-pre-wrap">{m.text}</p>
                          <div className="mt-0.5 text-right text-[10.5px] text-ink/40">{fmtRelative(m.at, now)}</div>
                        </div>
                      </div>
                    ))}
                    <div ref={endRef} />
                  </div>
                  <div className="border-t border-line p-3">
                    {!win.open ? (
                      <Callout tone="warn">Fora da janela de 24 h do WhatsApp: só é possível enviar um modelo aprovado. Mensagens livres voltam a ser permitidas quando o cliente responder.</Callout>
                    ) : (
                      <>
                        {suggestions.length > 0 && !active.agentPaused && (
                          <div className="mb-2 space-y-1.5">
                            {suggestions.map((sg) => (
                              <button key={sg.text} onClick={() => setDraft(sg.text)} className="flex w-full items-start gap-2 rounded-lg border border-dashed border-sage/60 bg-sage-soft/40 px-3 py-2 text-left text-[12.5px] hover:border-brand/50">
                                <AgentMark size={20} active={false} className="mt-px" />
                                <span><span className="mr-1 font-medium text-brand">Sugestão{!sg.confident && " · revise com atenção"}:</span>{sg.text}</span>
                              </button>
                            ))}
                            <p className="text-[11px] text-ink/45">Toque para editar antes de enviar. Quem envia é você.</p>
                          </div>
                        )}
                        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
                          <textarea className={inputCls + " !h-11 min-h-11 resize-none py-2.5"} rows={1} placeholder="Escreva uma resposta" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Resposta" />
                          <Button variant="primary" type="submit" disabled={!draft.trim()}>Enviar</Button>
                        </form>
                        <p className="mt-1.5 text-[11.5px] text-ink/45">Janela aberta por mais {Math.floor((win.minutesLeft ?? 0) / 60)} h {(win.minutesLeft ?? 0) % 60} min.</p>
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </div>

        <aside className={cx("hidden border-line p-5 lg:block lg:border-l")}>
          {Profile || <p className="text-[13px] text-ink/45">Perfil do cliente</p>}
        </aside>
      </div>
    </div>
  );
}
