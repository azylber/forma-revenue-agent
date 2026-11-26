// The agent workspace: conversation threads, structured replies (campaign proposals, weekly plan, results)
// and the command bar. The model only interprets; every number shown here is computed by the system.
import { useEffect, useMemo, useRef, useState } from "react";
import { DemoProvider } from "../agent/demo-interpreter";
import { assembleProposal, handleInstruction, type CampaignProposal } from "../agent/orchestrator";
import { systemPrompt } from "../agent/provider";
import { OBJECTIVE_LABEL } from "../domain/catalog";
import { addDays, formatDateTimePt, localParts } from "../domain/dates";
import { estimatePotential, type Opportunity } from "../domain/opportunities";
import { hhmm, occurrencesBetween, WEEKDAY_SHORT } from "../domain/schedule";
import { describeRule } from "../domain/segments";
import { renderMessage } from "../domain/templates";
import { activeThread, approveProposal, logAction, metricsForRange, newThread, openProposal, updateThread, workspaceContext, type ChatEntry, type DemoState } from "../demo/state";
import { AgentFlow, AgentMark } from "./agent-art";
import { CampaignEditor } from "./campaign-editor";
import { Icon } from "./icons";
import { ReviewPanel } from "./review";
import { navigate, useStore } from "./store";
import { Button, cx, Drawer, fmtBRL, fmtInt, fmtRelative, IconButton, SimTag } from "./ui";
import { WhatsAppPreview } from "./whatsapp";

const provider = new DemoProvider();
export const SUGGESTIONS = ["Criar uma promoção", "Recuperar clientes inativos", "Planejar minha semana"];

// ───────────── voice ─────────────
type Rec = { lang: string; interimResults: boolean; continuous: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null };
export function useVoice(onText: (t: string, final: boolean) => void) {
  const { toast } = useStore();
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null);
  const Ctor = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;
  const supported = !!Ctor;
  const toggle = () => {
    if (listening) { rec.current?.stop(); return; }
    if (!Ctor) { toast("Ditado por voz não está disponível neste navegador. Digite sua mensagem."); return; }
    try {
      const r = new Ctor();
      r.lang = "pt-BR"; r.interimResults = true; r.continuous = false;
      r.onresult = (e) => {
        const last = e.results[e.results.length - 1] as ArrayLike<{ transcript: string }> & { isFinal?: boolean };
        onText(Array.from(e.results).map((x) => x[0].transcript).join(" "), !!last.isFinal);
      };
      r.onerror = () => { setListening(false); toast("Não consegui ouvir. Verifique a permissão do microfone ou digite."); };
      r.onend = () => setListening(false);
      rec.current = r;
      r.start();
      setListening(true);
    } catch {
      toast("Ditado por voz indisponível aqui. Digite sua mensagem.");
    }
  };
  return { listening, supported, toggle };
}

// ───────────── agent actions ─────────────
export function useAgent() {
  const { state, stats, setBusy, update, busy } = useStore();
  const latest = useRef(state);
  latest.current = state;

  async function send(text: string, opts: { fresh?: boolean; voice?: boolean } = {}) {
    const msg = text.trim();
    if (!msg || busy) return;
    const t0 = new Date();
    let threadId = opts.fresh ? undefined : latest.current.activeThreadId;
    if (!threadId || !latest.current.threads.some((t) => t.id === threadId)) {
      const id = `th_${t0.getTime().toString(36)}`;
      threadId = id;
      update((s) => newThread(s, t0, msg.length > 46 ? `${msg.slice(0, 44)}…` : msg, id).state);
    }
    const th = latest.current.threads.find((t) => t.id === threadId);
    const open = openProposal(th);
    update((s) => updateThread(s, threadId!, (t) => ({ ...t, title: t.entries.length ? t.title : msg.length > 46 ? `${msg.slice(0, 44)}…` : msg, entries: [...t.entries, { id: `u${t0.getTime()}`, role: "user", text: msg, at: t0.toISOString(), voice: opts.voice }] })));
    setBusy(true);
    const s0 = latest.current;
    const sys = systemPrompt({ businessName: s0.business.name, industry: s0.business.industry, brandVoice: s0.business.brandVoice, today: t0.toISOString().slice(0, 10), newMenuItems: s0.products.filter((p) => p.isNew).map((p) => p.name) });
    const reply = await handleInstruction(msg, provider, sys, workspaceContext(s0, stats, new Date()), open?.proposal ? { proposal: open.proposal, excludedIds: open.excludedIds } : undefined);
    setBusy(false);
    const at = new Date().toISOString();
    const id = `a${Date.now()}`;
    update((s) => {
      let st = updateThread(s, threadId!, (t) => {
        if (reply.kind === "ajuste" && open) {
          // One live proposal per thread: the updated card moves to the latest reply, the old one is retired.
          const entries = t.entries.map((e) => (e.id === open.id ? { ...e, proposal: undefined, text: `${e.text} (proposta atualizada abaixo)` } : e));
          return { ...t, entries: [...entries, { id, role: "agent", at, text: reply.text, proposal: reply.proposal, excludedIds: open.excludedIds, nameOverride: open.nameOverride, revision: (open.revision ?? 0) + 1, changes: reply.changes }] };
        }
        const e: ChatEntry = {
          id, role: "agent", at,
          text: reply.kind === "plano" ? "Aqui está a sua semana comercial:" : reply.kind === "resumo" ? "Resumo dos últimos 30 dias:" : reply.text,
          proposal: reply.kind === "proposta" ? reply.proposal : undefined,
          opportunities: reply.kind === "oportunidades" ? reply.opportunities : undefined,
          card: reply.kind === "plano" ? "plano" : reply.kind === "resumo" ? "resumo" : undefined,
        };
        return { ...t, entries: [...t.entries, e] };
      });
      st = logAction(st, "Instrução ao agente", msg);
      return st;
    });
  }

  function prepareOpportunity(op: Opportunity, fresh = false) {
    const t0 = new Date();
    const s0 = latest.current;
    const pr = assembleProposal({ objective: op.objective, rule: op.rule, coupon: op.objective === "segunda_compra" ? "SEGUNDA10" : undefined, rationale: op.why }, workspaceContext(s0, stats, t0));
    update((s) => {
      let threadId = fresh ? undefined : s.activeThreadId;
      let st = s;
      if (!threadId || !st.threads.some((t) => t.id === threadId)) {
        const r = newThread(st, t0, op.title);
        st = r.state;
        threadId = r.id;
      }
      return updateThread(st, threadId, (t) => ({
        ...t,
        entries: [
          ...t.entries.map((e) => (e.proposal && !e.campaignId ? { ...e, proposal: undefined, text: `${e.text} (substituída por uma nova proposta)` } : e)),
          { id: `u${t0.getTime()}`, role: "user", at: t0.toISOString(), text: `Preparar campanha: ${op.title}` },
          { id: `a${t0.getTime()}`, role: "agent", at: t0.toISOString(), text: `Encontrei ${fmtInt(pr.eligibleIds.length)} clientes elegíveis e preparei uma campanha para você.`, proposal: pr },
        ],
      }));
    });
  }
  return { send, prepareOpportunity, busy };
}

// ───────────── command bar ─────────────
export function CommandBar({ onSubmit, placeholder = "O que vamos fazer hoje?", autoFocus, compact, busy }: { onSubmit: (t: string, voice: boolean) => void; placeholder?: string; autoFocus?: boolean; compact?: boolean; busy?: boolean }) {
  const [v, setV] = useState("");
  const [viaVoice, setViaVoice] = useState(false);
  const voice = useVoice((t, final) => {
    setV(t);
    setViaVoice(true);
    if (final && t.trim()) { onSubmit(t, true); setV(""); setViaVoice(false); }
  });
  const submit = () => { if (v.trim() && !busy) { onSubmit(v, viaVoice); setV(""); setViaVoice(false); } };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className={cx("flex items-center gap-2 rounded-2xl border border-ink/12 bg-card pl-4 pr-2 shadow-[0_1px_2px_rgb(0_0_0/.04)] transition-colors focus-within:border-brand/50", compact ? "h-12" : "h-14")}>
      <Icon name="sparkle" size={19} className="shrink-0 text-sage" />
      <input
        className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none"
        placeholder={voice.listening ? "Ouvindo…" : placeholder}
        value={v}
        onChange={(e) => { setV(e.target.value); setViaVoice(false); }}
        aria-label="Mensagem para o agente"
        autoFocus={autoFocus}
        enterKeyHint="send"
      />
      <button type="button" onClick={voice.toggle} className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors", voice.listening ? "bg-bad-soft text-bad" : "text-ink/55 hover:bg-soft hover:text-ink")} aria-label={voice.listening ? "Parar de ouvir" : "Ditar mensagem por voz"} aria-pressed={voice.listening} title={voice.supported ? "Ditado por voz" : "Ditado por voz indisponível neste navegador"}>
        <Icon name="mic" size={19} />
      </button>
      <button type="submit" disabled={!v.trim() || busy} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-white transition-opacity disabled:opacity-35" aria-label="Enviar">
        <Icon name="arrowRight" size={18} />
      </button>
    </form>
  );
}

// ───────────── proposal card ─────────────
export function freshProposal(s: DemoState, stats: Parameters<typeof workspaceContext>[1], pr: CampaignProposal, excluded: string[], at?: Date): CampaignProposal {
  return {
    ...assembleProposal(
      {
        objective: pr.objective, rule: pr.rule, coupon: pr.coupon, discountPercent: pr.discountPercent, scheduledAt: at ?? new Date(pr.scheduledAt), rationale: pr.rationale,
        manuallyExcluded: new Set(excluded), templateId: pr.template.id, messageOverride: { body: pr.messageBody, variables: pr.variables },
      },
      workspaceContext(s, stats, new Date()),
    ),
    name: pr.name,
  };
}

function ProposalCard({ entry, threadId, compact }: { entry: ChatEntry; threadId: string; compact?: boolean }) {
  const { state, stats, update, toast } = useStore();
  const [editing, setEditing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const pr = entry.proposal!;
  const name = entry.nameOverride ?? pr.name;
  const excluded = entry.excludedIds ?? [];
  const live = useMemo(() => freshProposal(state, stats, pr, excluded), [state, stats, pr, excluded]);
  const potential = estimatePotential(pr.objective, live.eligibleIds, stats);
  const sample = state.customers.find((c) => c.id === live.eligibleIds[0]);
  const at = localParts(new Date(live.scheduledAt));
  const preview = sample ? renderMessage(live.messageBody, live.variables, sample, stats.get(sample.id), { businessName: state.business.name, coupon: live.coupon, discountPercent: live.discountPercent, products: state.products, deliveryDay: "na segunda-feira" }) : live.messageBody;
  const setEntry = (patch: Partial<ChatEntry>) => update((s) => updateThread(s, threadId, (t) => ({ ...t, entries: t.entries.map((e) => (e.id === entry.id ? { ...e, ...patch } : e)) })));

  const rows: [Parameters<typeof Icon>[0]["name"], string, string][] = [
    ["users", "Público", `${fmtInt(live.eligibleIds.length)} clientes`],
    ...(live.discountPercent || live.coupon ? [["tag", "Desconto", [live.discountPercent && live.variables.includes("desconto") ? `${live.discountPercent}%` : null, live.coupon ? `cupom ${live.coupon}` : null].filter(Boolean).join(" · ")] as [Parameters<typeof Icon>[0]["name"], string, string]] : []),
    ["calendar", "Envio", formatDateTimePt(live.scheduledAt)],
    ["coins", "Custo estimado", fmtBRL(live.estimatedCost)],
    ["chart", "Potencial estimado", potential.high ? `até ${fmtBRL(potential.high, 0)}` : "—"],
  ];

  return (
    <div key={entry.revision ?? 0} className={cx("mt-3 overflow-hidden rounded-2xl border border-line bg-card", !!entry.revision && "anim-highlight")} data-testid="proposal-card">
      <div className={cx("grid gap-0", !compact && "md:grid-cols-[minmax(0,1fr)_300px]")}>
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-sage-soft px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-brand">Proposta de campanha</span>
            {!!entry.revision && <span className="text-[11.5px] text-ink/50">atualizada · versão {entry.revision + 1}</span>}
          </div>
          <h3 className="display mt-3 text-[22px]">{name}</h3>
          <p className="mt-0.5 text-[13px] text-ink/55">{OBJECTIVE_LABEL[pr.objective]} · {describeRule(live.rule)}</p>
          <dl className="mt-4 divide-y divide-line border-y border-line">
            {rows.map(([icon, k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 py-2.5 text-[13.5px]">
                <dt className="flex items-center gap-2.5 text-ink/60"><Icon name={icon} size={16} /> {k}</dt>
                <dd className="tnum text-right font-medium">{v}{k === "Potencial estimado" && <span className="ml-1 font-normal text-ink/45">(estimativa)</span>}</dd>
              </div>
            ))}
          </dl>
          {(live.requiresNewTemplate || live.budget.problems.length > 0) && (
            <div className="mt-3 space-y-1 text-[12.5px]">
              {live.requiresNewTemplate && <p className="text-warn">Texto novo: precisa da aprovação da Meta antes do envio.</p>}
              {live.budget.problems.map((p) => <p key={p} className="text-bad">{p}</p>)}
            </div>
          )}
          {entry.campaignId ? (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sage-soft/70 px-4 py-3 text-[13.5px]">
              <span className="flex items-center gap-2"><Icon name="check" size={16} className="text-brand" /> {entry.campaignId === "descartada" ? "Proposta descartada" : "Campanha aprovada"}</span>
              {entry.campaignId !== "descartada" && <Button size="sm" onClick={() => navigate(`/campanhas/${entry.campaignId}`)}>Abrir campanha</Button>}
            </div>
          ) : (
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <Button icon="edit" onClick={() => setEditing(true)}>Editar proposta</Button>
              <Button variant="primary" iconRight="arrowRight" onClick={() => setReviewing(true)}>Revisar envio</Button>
            </div>
          )}
        </div>
        <div className={cx("wa-bg border-line px-4 py-5", compact ? "hidden" : "border-t md:border-l md:border-t-0")}>
          <div className="mb-2 text-[11.5px] font-medium text-ink/55">Prévia da mensagem (WhatsApp){sample ? ` · para ${sample.name.split(" ")[0]}` : ""}</div>
          <WhatsAppPreview business={state.business.name} text={preview} template={live.template} time={`${String(at.hour).padStart(2, "0")}:${String(at.minute).padStart(2, "0")}`} bare />
        </div>
      </div>

      <Drawer open={editing} onClose={() => setEditing(false)} title="Editar proposta" wide>
        {editing && (
          <CampaignEditor
            initial={{ ...live, excludedIds: excluded, nameOverride: name }}
            approveLabel="Salvar alterações"
            onApprove={(r) => {
              setEntry({ proposal: { ...r.proposal, name: r.name }, excludedIds: r.excluded, nameOverride: r.name, revision: (entry.revision ?? 0) + 1 });
              setEditing(false);
              toast("Proposta atualizada");
            }}
          />
        )}
      </Drawer>
      <Drawer open={reviewing} onClose={() => setReviewing(false)} title={`Revisão e envio · ${name}`} wide>
        {reviewing && (
          <ReviewPanel
            name={name}
            excludedCount={excluded.length}
            build={(when) => freshProposal(state, stats, pr, excluded, when)}
            onBack={() => setReviewing(false)}
            onConfirm={({ proposal, sendNow }) => {
              let id = "";
              update((s, t) => {
                const r = approveProposal(s, proposal, { name, excluded, by: "agente", sendNow, note: "Aprovada na conversa com o agente" }, t);
                id = r.id;
                return updateThread(r.state, threadId, (th) => ({ ...th, entries: th.entries.map((e) => (e.id === entry.id ? { ...e, campaignId: r.id } : e)) }));
              });
              setReviewing(false);
              toast(sendNow ? "Envio simulado concluído — nenhuma mensagem real foi enviada" : proposal.requiresNewTemplate ? "Aprovada · texto enviado à Meta (simulado)" : "Campanha aprovada e agendada");
              setTimeout(() => id && navigate(`/campanhas/${id}`), 400);
            }}
          />
        )}
      </Drawer>
    </div>
  );
}

// ───────────── structured cards ─────────────
function PlanCard() {
  const { state, now } = useStore();
  const end = addDays(now, 7);
  const items = [
    ...state.automations.filter((a) => a.enabled).flatMap((a) => occurrencesBetween(a, now, end).map((o) => {
      const c = state.campaigns.find((x) => x.automationId === a.id && x.occurrenceAt === o.toISOString());
      return { at: o, name: a.name, who: a.audienceName, status: c ? (c.status === "aguardando_aprovacao" ? "aguarda sua aprovação" : c.status === "agendada" ? "agendada" : c.status === "concluida" ? "enviada" : "preparada") : "o agente prepara 3 dias antes", href: c ? `#/campanhas/${c.id}` : "#/automacoes" };
    })),
    ...state.campaigns.filter((c) => !c.automationId && ["agendada", "aguardando_aprovacao", "aguardando_meta"].includes(c.status) && c.scheduledAt && new Date(c.scheduledAt) < end).map((c) => ({ at: new Date(c.scheduledAt!), name: c.name, who: describeRule(c.segment), status: c.status === "agendada" ? "agendada" : "aguarda aprovação", href: `#/campanhas/${c.id}` })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-line bg-card">
      <ul className="divide-y divide-line">
        {items.map((i) => {
          const p = localParts(i.at);
          return (
            <li key={i.href + i.at.toISOString()}>
              <a href={i.href} className="flex items-center gap-3 px-4 py-3 hover:bg-soft/60">
                <span className="w-11 shrink-0 rounded-md bg-soft py-1 text-center text-[11px] font-semibold text-ink/70">{WEEKDAY_SHORT[p.weekday]}<span className="block text-[10px] font-normal text-ink/50">{hhmm(p.hour, p.minute)}</span></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{i.name}</span><span className="block truncate text-[12px] text-ink/50">{i.who}</span></span>
                <span className="shrink-0 text-[12px] text-ink/55">{i.status}</span>
              </a>
            </li>
          );
        })}
        {!items.length && <li className="px-4 py-4 text-[13px] text-ink/55">Nada programado para os próximos 7 dias.</li>}
      </ul>
      <div className="border-t border-line px-4 py-3"><Button size="sm" icon="calendar" onClick={() => navigate("/automacoes")}>Abrir calendário</Button></div>
    </div>
  );
}

function SummaryCard() {
  const { state, now } = useStore();
  const { cur } = metricsForRange(state, now, 30);
  const cells: [string, string][] = [
    ["Receita atribuída", fmtBRL(cur.revenue, 0)],
    ["Clientes reativados", fmtInt(cur.reactivated)],
    ["Mensagens entregues", fmtInt(cur.delivered)],
    ["Investimento em disparos", fmtBRL(cur.cost)],
  ];
  return (
    <div className="mt-3 rounded-2xl border border-line bg-card p-4">
      <div className="grid grid-cols-2 gap-4">
        {cells.map(([k, v]) => <div key={k}><div className="text-[12px] text-ink/55">{k}</div><div className="tnum display mt-0.5 text-[20px]">{v}</div></div>)}
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-[12px] text-ink/50"><SimTag /> {cur.campaigns} campanhas enviadas no período. Receita atribuída: pedidos até 7 dias após a mensagem.</p>
    </div>
  );
}

function OpportunityMini({ ops }: { ops: Opportunity[] }) {
  const { prepareOpportunity } = useAgent();
  return (
    <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
      {ops.map((op) => (
        <li key={op.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-medium">{op.title}</div>
            <div className="text-[12px] text-ink/50">{fmtInt(op.eligibleSize)} elegíveis · ≈ {fmtBRL(op.estimatedCost)} · até {fmtBRL(op.potentialRevenue.high, 0)} (estimativa)</div>
          </div>
          <Button size="sm" onClick={() => prepareOpportunity(op)}>Preparar</Button>
        </li>
      ))}
    </ul>
  );
}

// ───────────── conversation ─────────────
export function Conversation({ compact }: { compact?: boolean }) {
  const { state, now, busy } = useStore();
  const { send } = useAgent();
  const t = activeThread(state);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [t?.entries.length, busy]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className={cx("scroll-thin flex-1 space-y-5 overflow-y-auto", compact ? "px-4 py-4" : "py-2")}>
        {!t?.entries.length && <EmptyAgent compact={compact} onPick={(s) => send(s)} />}
        {t?.entries.map((e) => (
          <div key={e.id} className={cx("anim-rise", e.role === "user" && "flex justify-end")}>
            {e.role === "user" ? (
              <div className="max-w-[85%] rounded-2xl rounded-br-md bg-sage-soft px-4 py-2.5 text-[14px]">
                {e.voice && <Icon name="mic" size={13} className="mr-1 inline text-ink/45" />}
                {e.text}
                <div className="mt-0.5 text-right text-[10.5px] text-ink/40">{fmtRelative(e.at, now)}</div>
              </div>
            ) : (
              <div className="flex gap-3">
                <AgentMark size={30} active={false} className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-[14.5px] leading-relaxed">{e.text}</p>
                  {e.changes && e.changes.length > 0 && <p className="mt-1 text-[12px] text-ink/50">Mesma campanha, sem duplicar.</p>}
                  {e.proposal && <ProposalCard entry={e} threadId={t.id} compact={compact} />}
                  {e.opportunities && <OpportunityMini ops={e.opportunities} />}
                  {e.card === "plano" && <PlanCard />}
                  {e.card === "resumo" && <SummaryCard />}
                </div>
              </div>
            )}
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-3 text-[13px] text-ink/50"><AgentMark size={30} /> Analisando seus clientes…</div>
        )}
        <div ref={end} />
      </div>
      <div className={cx("shrink-0 bg-paper", compact ? "border-t border-line px-4 py-3" : "sticky bottom-[72px] pb-2 pt-3 lg:bottom-0 lg:pb-6")}>
        {!!t?.entries.length && (
          <div className="no-scrollbar mb-2 flex gap-1.5 overflow-x-auto">
            {(openProposal(t) ? ["Muda para 20% e manda amanhã", "Só para quem gosta de frango", "Planejar minha semana"] : SUGGESTIONS).map((s) => (
              <button key={s} onClick={() => send(s)} className="shrink-0 rounded-full border border-line bg-card px-3 py-1 text-[12.5px] text-ink/65 hover:border-ink/25">{s}</button>
            ))}
          </div>
        )}
        <CommandBar compact onSubmit={(v, voice) => send(v, { voice })} placeholder={openProposal(t) ? "Altere a campanha ou peça outra coisa…" : "O que vamos fazer hoje?"} busy={busy} />
      </div>
    </div>
  );
}

function EmptyAgent({ onPick, compact }: { onPick: (s: string) => void; compact?: boolean }) {
  const { state } = useStore();
  return (
    <div className={cx("relative overflow-hidden rounded-2xl border border-line bg-card", compact ? "px-5 py-6" : "px-6 py-10 sm:px-10")}>
      {!compact && <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true"><AgentFlow className="absolute -right-24 -top-10 h-[320px] w-[560px] opacity-70" /></div>}
      <div className="relative max-w-md">
        <AgentMark size={40} />
        <h2 className="display mt-4 text-[22px]">Como posso ajudar a {state.business.name} hoje?</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-ink/60">Peça campanhas, análises ou um plano para a semana. Eu monto a proposta; público, consentimento, custos e horários são calculados pelo sistema. Nada é enviado sem a sua aprovação.</p>
        <div className="mt-5 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => <button key={s} onClick={() => onPick(s)} className="rounded-full border border-line bg-paper px-3.5 py-1.5 text-[13px] hover:border-ink/25">{s}</button>)}
          <button onClick={() => onPick("Quero mandar 15% de desconto para quem não compra há mais de 30 dias.")} className="rounded-full border border-line bg-paper px-3.5 py-1.5 text-[13px] hover:border-ink/25">15% para quem não compra há 30 dias</button>
        </div>
      </div>
    </div>
  );
}

export function ThreadList({ onPick }: { onPick?: () => void }) {
  const { state, now, update } = useStore();
  return (
    <div>
      <Button className="w-full" icon="plus" onClick={() => { update((s, t) => newThread(s, t).state); onPick?.(); }}>Nova conversa</Button>
      <ul className="mt-4 space-y-0.5">
        {state.threads.map((t) => (
          <li key={t.id}>
            <button onClick={() => { update((s) => ({ ...s, activeThreadId: t.id })); onPick?.(); }} className={cx("w-full rounded-lg px-3 py-2 text-left", t.id === state.activeThreadId ? "bg-soft" : "hover:bg-soft/60")}>
              <span className="block truncate text-[13.5px]">{t.title}</span>
              <span className="block text-[11.5px] text-ink/45">{fmtRelative(t.updatedAt, now)}</span>
            </button>
          </li>
        ))}
        {!state.threads.length && <li className="px-3 py-2 text-[12.5px] text-ink/45">Suas conversas aparecem aqui.</li>}
      </ul>
    </div>
  );
}

/** Persistent, unobtrusive access to the agent from every screen. */
export function AgentPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, update } = useStore();
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Agente">
      <button className="absolute inset-0 bg-ink/15" aria-hidden="true" tabIndex={-1} onClick={onClose} />
      <div className="anim-sheet relative flex h-full w-full max-w-[460px] flex-col bg-paper shadow-2xl">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <AgentMark size={32} />
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold">Seu agente</div>
            <div className="text-[11.5px] text-ink/50">Ativo · modo {state.rules.executionMode}</div>
          </div>
          <IconButton icon="plus" label="Nova conversa" onClick={() => update((s, t) => newThread(s, t).state)} />
          <IconButton icon="arrowRight" label="Abrir em tela cheia" onClick={() => { onClose(); navigate("/agente"); }} />
          <IconButton icon="x" label="Fechar" onClick={onClose} />
        </div>
        <Conversation compact />
      </div>
    </div>
  );
}
