import { useEffect, useMemo, useRef, useState } from "react";
import { formatPhone } from "../../domain/phone";
import { CATEGORY_LABEL } from "../../domain/segments";
import { LIFECYCLE_LABEL } from "../../domain/stats";
import { firstName } from "../../domain/templates";
import { serviceWindow } from "../../domain/window";
import { sendReply, suggestReplies, updateConversation } from "../../demo/state";
import { useStore } from "../store";
import { Badge, Button, Callout, cx, Empty, fmtBRL, fmtRelative, inputCls, PageHeader, Toggle } from "../ui";

type Filter = "todas" | "nao_lidas" | "escaladas" | "minhas";

export function InboxPage() {
  const { state, stats, now, update, toast } = useStore();
  const [filter, setFilter] = useState<Filter>("todas");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const convs = useMemo(
    () =>
      [...state.conversations]
        .filter((c) => filter === "todas" || (filter === "nao_lidas" ? c.unread > 0 : filter === "escaladas" ? c.escalated : c.assignedTo === "Adriano"))
        .sort((a, b) => (b.lastInboundAt ?? "").localeCompare(a.lastInboundAt ?? "")),
    [state.conversations, filter],
  );
  const active = state.conversations.find((c) => c.id === activeId) ?? null;
  const customer = active ? state.customers.find((c) => c.id === active.customerId) : undefined;
  const s = customer ? stats.get(customer.id) : undefined;
  const lastIn = active?.messages.filter((m) => m.dir === "in").at(-1);
  const win = serviceWindow(active?.lastInboundAt, now);
  const suggestions = active && lastIn && customer ? suggestReplies(lastIn.text, firstName(customer.name), state.business.name) : [];

  useEffect(() => {
    if (active && active.unread > 0) update((st) => updateConversation(st, active.id, { unread: 0 }));
    setDraft("");
    endRef.current?.scrollIntoView({ block: "end" });
  }, [activeId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [active?.messages.length]);

  const send = () => {
    if (!active || !draft.trim() || !win.open) return;
    update((st, t) => sendReply(st, active.id, draft.trim(), "humano", t));
    setDraft("");
    toast("Resposta registrada (simulação — nada foi enviado)");
  };

  return (
    <div>
      <PageHeader
        eyebrow="Conversas"
        title="Conversas"
        subtitle="Respostas dos clientes no WhatsApp. O agente sugere respostas; quem envia é você. Respostas automáticas estão desligadas."
        actions={<Badge tone={state.rules.autonomousReplies ? "warn" : "outline"}>Respostas automáticas: {state.rules.autonomousReplies ? "ligadas" : "desligadas"}</Badge>}
      />
      <div className="grid min-h-[620px] overflow-hidden rounded-xl border border-line bg-card lg:grid-cols-[320px_minmax(0,1fr)_260px]">
        <div className={cx("flex flex-col border-line lg:border-r", active && "max-lg:hidden")}>
          <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-line p-2">
            {([["todas", "Todas"], ["nao_lidas", "Não lidas"], ["escaladas", "Escaladas"], ["minhas", "Minhas"]] as [Filter, string][]).map(([id, l]) => (
              <button key={id} onClick={() => setFilter(id)} className={cx("whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px]", filter === id ? "bg-ink text-paper" : "text-ink/60 hover:bg-soft")}>{l}</button>
            ))}
          </div>
          <ul className="scroll-thin max-h-[640px] flex-1 overflow-y-auto">
            {convs.map((c) => {
              const cu = state.customers.find((x) => x.id === c.customerId);
              const last = c.messages.at(-1);
              return (
                <li key={c.id}>
                  <button onClick={() => setActiveId(c.id)} className={cx("flex w-full gap-3 border-b border-line px-4 py-3 text-left hover:bg-soft/70", activeId === c.id && "bg-soft")}>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink/8 text-[13px] font-medium">{cu?.name[0]}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={cx("truncate text-[13.5px]", c.unread ? "font-semibold" : "font-medium")}>{cu?.name}</span>
                        <span className="shrink-0 text-[11px] text-ink/45">{c.lastInboundAt ? fmtRelative(c.lastInboundAt, now) : ""}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className={cx("truncate text-[12.5px]", c.unread ? "text-ink" : "text-ink/55")}>{last?.dir === "out" ? "Você: " : ""}{last?.text}</span>
                        {c.escalated && <span className="shrink-0 rounded bg-warn-soft px-1 text-[10.5px] text-warn">escalada</span>}
                        {c.unread > 0 && <span className="tnum ml-auto shrink-0 rounded-full bg-ink px-1.5 text-[10.5px] text-paper">{c.unread}</span>}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
            {!convs.length && <li className="p-6 text-[13px] text-ink/50">Nenhuma conversa neste filtro.</li>}
          </ul>
        </div>

        <div className={cx("flex min-w-0 flex-col", !active && "max-lg:hidden")}>
          {!active || !customer ? (
            <div className="flex flex-1 items-center justify-center p-8"><Empty title="Selecione uma conversa">As respostas às campanhas aparecem aqui.</Empty></div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <Button size="sm" variant="ghost" className="lg:hidden" onClick={() => setActiveId(null)}>←</Button>
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold">{customer.name}</div>
                    <div className="text-[12px] text-ink/50">{formatPhone(customer.phone)}</div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <select className={inputCls + " !h-8 !w-auto text-[12.5px]"} value={active.assignedTo ?? ""} onChange={(e) => update((st, t) => updateConversation(st, active.id, { assignedTo: e.target.value || undefined }, `Conversa atribuída a ${e.target.value || "ninguém"}`, t))} aria-label="Atribuir a">
                    <option value="">Sem responsável</option>
                    {state.team.filter((m) => m.role !== "viewer").map((m) => <option key={m.id} value={m.name.split(" ")[0]}>{m.name}</option>)}
                  </select>
                </div>
              </div>
              {active.escalated && (
                <div className="flex items-center justify-between gap-3 bg-warn-soft px-4 py-2 text-[12.5px] text-warn">
                  <span>Escalada para atendimento humano · {active.escalationReason ?? "o agente não respondeu com confiança"}</span>
                  <button className="underline" onClick={() => update((st, t) => updateConversation(st, active.id, { escalated: false }, "Escalada resolvida", t))}>Marcar como resolvida</button>
                </div>
              )}
              <div className="wa-bg scroll-thin flex-1 space-y-2 overflow-y-auto px-4 py-5" style={{ maxHeight: 460 }}>
                {active.messages.map((m) => (
                  <div key={m.id} className={cx("flex", m.dir === "out" ? "justify-end" : "justify-start")}>
                    <div className={cx("max-w-[78%] rounded-lg px-3 py-2 text-[13.5px] shadow-sm", m.dir === "out" ? "rounded-tr-none bg-[#d9fdd3]" : "rounded-tl-none bg-white")}>
                      {m.by !== "cliente" && <div className="mb-0.5 text-[10.5px] font-medium text-ink/45">{m.by === "campanha" ? "Campanha" : m.by === "agente" ? "Agente (automático)" : "Equipe"}</div>}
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
                          <button key={sg.text} onClick={() => setDraft(sg.text)} className="block w-full rounded-md border border-dashed border-ink/20 px-3 py-2 text-left text-[12.5px] hover:border-ink/40">
                            <span className="mr-1.5 text-[10.5px] font-medium uppercase tracking-wider text-ink/45">Sugestão do agente{!sg.confident && " · baixa confiança"}</span>
                            {sg.text}
                          </button>
                        ))}
                      </div>
                    )}
                    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
                      <input className={inputCls} placeholder="Escreva uma resposta" value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Resposta" />
                      <Button variant="primary" type="submit" disabled={!draft.trim()}>Enviar</Button>
                    </form>
                    <p className="mt-1.5 text-[11.5px] text-ink/45">Janela aberta por mais {Math.floor((win.minutesLeft ?? 0) / 60)} h {(win.minutesLeft ?? 0) % 60} min.</p>
                  </>
                )}
              </div>
            </>
          )}
        </div>

        <aside className={cx("border-line p-5 text-[13px] lg:border-l", !active && "max-lg:hidden")}>
          {active && customer ? (
            <div className="space-y-5">
              <div>
                <div className="text-[14px] font-semibold">{customer.name}</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {s && <Badge>{LIFECYCLE_LABEL[s.lifecycle]}</Badge>}
                  <Badge tone={customer.consent === "opt_in" ? "good" : customer.consent === "opt_out" ? "bad" : "outline"}>{customer.consent === "opt_in" ? "Autorizado" : customer.consent === "opt_out" ? "Saiu" : "Sem consentimento"}</Badge>
                </div>
              </div>
              <dl className="space-y-2">
                <div className="flex justify-between"><dt className="text-ink/50">Compras</dt><dd className="tnum">{s?.totalPurchases ?? 0}</dd></div>
                <div className="flex justify-between"><dt className="text-ink/50">Gasto total</dt><dd className="tnum">{fmtBRL(s?.lifetimeSpend ?? 0, 0)}</dd></div>
                <div className="flex justify-between"><dt className="text-ink/50">Última compra</dt><dd>{s?.daysSinceLastPurchase !== undefined ? `há ${s.daysSinceLastPurchase} dias` : "—"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-ink/50">Prefere</dt><dd className="text-right">{s?.preferredCategories.map((p) => CATEGORY_LABEL[p]).join(", ") || "—"}</dd></div>
              </dl>
              <div className="space-y-3 border-t border-line pt-4">
                <Toggle checked={active.agentPaused} onChange={(v) => update((st, t) => updateConversation(st, active.id, { agentPaused: v }, v ? "Agente pausado na conversa" : "Agente retomado na conversa", t))} label="Pausar agente nesta conversa" />
                <Toggle checked={active.escalated} onChange={(v) => update((st, t) => updateConversation(st, active.id, { escalated: v, escalationReason: v ? "Escalada manualmente" : undefined }, v ? "Conversa escalada" : "Escalada resolvida", t))} label="Escalada para humano" />
              </div>
              <p className="text-[11.5px] leading-relaxed text-ink/45">Quando alguém responde SAIR, PARAR ou similar, o cliente vai automaticamente para a lista de supressão.</p>
            </div>
          ) : (
            <p className="text-ink/45">Perfil do cliente</p>
          )}
        </aside>
      </div>
    </div>
  );
}
