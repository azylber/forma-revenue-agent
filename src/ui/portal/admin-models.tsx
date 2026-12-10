// Forma Control → Modelos. Biblioteca (agentes e modelos de fluxo) à esquerda, empresas à direita: arraste um item
// até uma empresa, confira o nome da empresa e os dados, e salve. Cada empresa guarda só os próprios dados; nada é
// copiado de outra empresa. Sem arrastar (celular, teclado): botão "Aplicar a…" em cada item.
import { useCallback, useEffect, useMemo, useState, type DragEvent, type ReactNode } from "react";
import { TEMPLATES, templateById, validateParams, type FlowTemplate, type Faq, type Params } from "../../domain/flow-templates";
import type { CatalogAgent, Currency, Org, Snapshot, WorkspaceFlow } from "../../portal/types";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { AgentWord } from "./art";
import { usePortal } from "./context";

type Item = { kind: "agent"; id: string } | { kind: "flow"; id: string };
const MIME = "application/x-forma-item";
const input = "w-full rounded-xl border border-[#dedbd0] bg-white px-3.5 py-2.5 text-[14px] outline-none focus:border-[#3F4CF2]";
const STATUS_PT: Record<string, string> = { active: "Ativo", paused: "Pausado", archived: "Removido" };
const PERSONA: Record<string, string> = { revenue: "Vera", sales: "Leo", rights: "Ivo", "contract-intelligence": "Clara", support: "Nina", knowledge: "Ella", operations: "Adrian" };

function Button({ children, onClick, kind = "dark", disabled, testid, className }: { children: ReactNode; onClick?: () => void; kind?: "dark" | "line" | "ghost"; disabled?: boolean; testid?: string; className?: string }) {
  return <button type="button" onClick={onClick} disabled={disabled} data-testid={testid} className={cx("inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl px-4 text-[14px] font-medium disabled:opacity-40", kind === "dark" ? "bg-[#0E1014] text-white" : kind === "line" ? "border border-[#d9d6cb] bg-white hover:border-[#3F4CF2]" : "text-ink/70 hover:bg-[#efeee7]", className)}>{children}</button>;
}

export function Models({ snap }: { snap: Snapshot }) {
  const { actions } = usePortal();
  const [flows, setFlows] = useState<WorkspaceFlow[] | null>(null);
  const [err, setErr] = useState("");
  const [drop, setDrop] = useState<{ item: Item; org: Org } | null>(null);
  const [pick, setPick] = useState<Item | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => actions.flows().then(setFlows).catch((e) => { setErr(e instanceof Error ? e.message : String(e)); setFlows([]); }), [actions]);
  useEffect(() => { load(); }, [load]);

  const orgs = useMemo(() => snap.orgs.filter((o) => o.status !== "archived").sort((a, b) => a.name.localeCompare(b.name)), [snap.orgs]);
  const agents = snap.catalog.filter((a) => a.availability !== "retired");
  const flowsOf = (orgId: string) => (flows ?? []).filter((f) => f.orgId === orgId && f.status !== "archived");
  const usersOf = (tplId: string) => (flows ?? []).filter((f) => f.templateId === tplId && f.status !== "archived");

  const startDrag = (item: Item) => (e: DragEvent) => { e.dataTransfer.setData(MIME, JSON.stringify(item)); e.dataTransfer.effectAllowed = "copy"; setDragging(true); };
  const onDrop = (org: Org) => (e: DragEvent) => {
    e.preventDefault(); setOver(null); setDragging(false);
    try { const item = JSON.parse(e.dataTransfer.getData(MIME)) as Item; if (item?.kind && item.id) setDrop({ item, org }); } catch { /* ignora */ }
  };

  return (
    <div data-testid="models">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1"><p className="text-[14px] font-medium text-ink/70">Forma Control</p><h1 className="serif mt-1 text-[32px] leading-[1.08] sm:text-[44px]">Modelos</h1>
          <p className="mt-2 max-w-[720px] text-[15.5px] text-ink/60">Arraste um agente ou um modelo até uma empresa. Antes de salvar você confere o nome da empresa e preenche só os dados dela; nada é copiado de outra empresa.</p></div>
      </div>
      {err && <p className="mt-4 rounded-2xl bg-[#f6e4e0] px-4 py-3 text-[14px] text-[#a33a2c]">{err}</p>}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <section aria-label="Biblioteca" className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
          <div>
            <h2 className="text-[13px] font-semibold uppercase tracking-[.1em] text-ink/55">Agentes</h2>
            <ul className="mt-3 grid gap-2">
              {agents.map((a) => {
                const soon = a.availability === "coming_soon";
                return (
                  <li key={a.id} className={cx("flex items-center gap-2 rounded-2xl border border-[#e4e1d6] bg-white p-2", soon && "opacity-55")}>
                    <div draggable={!soon} onDragStart={startDrag({ kind: "agent", id: a.id })} onDragEnd={() => setDragging(false)} data-testid={`lib-agent-${a.id}`} title={soon ? undefined : "Arraste até uma empresa"}
                      className={cx("flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1", !soon && "cursor-grab select-none active:cursor-grabbing")}>
                      {!soon && <span className="text-ink/35" aria-hidden="true">⠿</span>}
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#ECEEFF] text-[#3F4CF2]"><Icon name={a.icon as IconName} size={18} /></span>
                      <span className="min-w-0 flex-1"><AgentWord name={a.name} className="text-[18px]" /><span className="block text-[12.5px] text-ink/55">{PERSONA[a.id] ?? ""}{soon ? " · em breve" : ""}</span></span>
                    </div>
                    {!soon && <Button kind="ghost" onClick={() => setPick({ kind: "agent", id: a.id })} testid={`apply-agent-${a.id}`}>Aplicar a…</Button>}
                  </li>
                );
              })}
            </ul>
          </div>
          <div>
            <h2 className="text-[13px] font-semibold uppercase tracking-[.1em] text-ink/55">Modelos de fluxo</h2>
            <ul className="mt-3 grid gap-2">
              {TEMPLATES.map((t) => {
                const soon = t.availability === "soon";
                const users = usersOf(t.id);
                return (
                  <li key={t.id} data-testid={`libitem-${t.id}`} className={cx("rounded-2xl border bg-white p-3", soon ? "border-dashed border-[#d9d6cb]" : "border-[#e4e1d6]")}>
                    <div draggable={!soon} onDragStart={startDrag({ kind: "flow", id: t.id })} onDragEnd={() => setDragging(false)} data-testid={`lib-flow-${t.id}`} title={soon ? undefined : "Arraste até uma empresa"}
                      className={cx("flex items-start gap-3 rounded-xl", !soon && "cursor-grab select-none active:cursor-grabbing")}>
                      {!soon && <span className="mt-2.5 text-ink/35" aria-hidden="true">⠿</span>}
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#f1efe6] text-ink/70"><Icon name="layers" size={18} /></span>
                      <span className="min-w-0 flex-1">
                        <b className="block text-[14.5px] font-semibold leading-snug">{t.name}</b>
                        <span className="block text-[12.5px] text-ink/55">{t.persona} · {soon ? "em construção" : `v${t.version} · ${users.length} ${users.length === 1 ? "empresa" : "empresas"}`}</span>
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <Button kind="ghost" onClick={() => setOpen(open === t.id ? null : t.id)} testid={`how-${t.id}`}>{open === t.id ? "Fechar" : "Como funciona"}</Button>
                      {!soon && <Button kind="ghost" onClick={() => setPick({ kind: "flow", id: t.id })} testid={`apply-flow-${t.id}`}>Aplicar a…</Button>}
                    </div>
                    {open === t.id && <HowItWorks t={t} users={users} orgs={orgs} />}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section aria-label="Empresas">
          <h2 className="text-[13px] font-semibold uppercase tracking-[.1em] text-ink/55">Empresas {dragging && <span className="normal-case tracking-normal text-[#3F4CF2]">· solte numa empresa</span>}</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {orgs.map((o) => {
              const ents = (snap.entitlements[o.id] ?? []).filter((e) => e.status === "active");
              const fl = flowsOf(o.id);
              return (
                <li key={o.id} data-testid={`org-${o.id}`} onDragOver={(e) => { if (e.dataTransfer.types.includes(MIME)) { e.preventDefault(); setOver(o.id); } }} onDragLeave={() => setOver((x) => (x === o.id ? null : x))} onDrop={onDrop(o)}
                  className={cx("rounded-3xl border-2 bg-[#fcfbf7] p-4 transition-colors", over === o.id ? "border-[#3F4CF2] bg-[#f1f2ff]" : dragging ? "border-dashed border-[#c9c6ba]" : "border-transparent")}>
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#0E1014] text-[13px] font-semibold text-white">{o.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><b className="block truncate text-[16px] font-semibold">{o.name}</b><span className="text-[12.5px] text-ink/55">{o.industry ?? "—"}</span></span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {ents.length ? ents.map((e) => <span key={e.agentId} className="rounded-full bg-[#E6E8FF] px-2.5 py-0.5 text-[12px] text-[#2B35C2]">{snap.catalog.find((c) => c.id === e.agentId)?.name ?? e.agentId}</span>) : <span className="text-[12.5px] text-ink/45">Nenhum agente ativo</span>}
                  </div>
                  <ul className="mt-2 grid gap-1">
                    {fl.map((f) => <li key={f.id} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-[13px]" data-testid={`orgflow-${o.id}-${f.templateId}`}>
                      <Icon name="layers" size={14} /><span className="min-w-0 flex-1 truncate">{templateById(f.templateId)?.name ?? f.templateId}</span>
                      <span className={cx("rounded-full px-2 py-0.5 text-[11.5px]", f.status === "active" ? "bg-[#e7f2e2] text-[#2f5d1f]" : "bg-[#f6eedc] text-[#7a5a17]")}>{STATUS_PT[f.status]}</span>
                      <button type="button" className="rounded-lg px-2 py-1 text-[12.5px] underline" onClick={() => setDrop({ item: { kind: "flow", id: f.templateId }, org: o })} data-testid={`edit-${o.id}-${f.templateId}`}>Editar</button>
                    </li>)}
                  </ul>
                </li>
              );
            })}
          </ul>
          {!orgs.length && <p className="mt-3 text-[14px] text-ink/60">Nenhuma empresa ainda. Crie em Workspaces.</p>}
        </section>
      </div>

      {pick && <PickOrg orgs={orgs} item={pick} close={() => setPick(null)} choose={(org) => { setDrop({ item: pick, org }); setPick(null); }} />}
      {drop && <ApplyPanel snap={snap} item={drop.item} org={drop.org} existing={(flows ?? []).find((f) => f.orgId === drop.org.id && f.templateId === drop.item.id) ?? null} close={() => setDrop(null)} done={() => { load(); }} />}
    </div>
  );
}

function HowItWorks({ t, users, orgs }: { t: FlowTemplate; users: WorkspaceFlow[]; orgs: Org[] }) {
  return (
    <div className="mt-3 border-t border-[#ecebe3] pt-3 text-[13px]">
      <p className="text-ink/70">{t.summary}</p>
      <ol className="mt-3 grid gap-2">
        {t.steps.map((s, i) => <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0E1014] text-[11.5px] font-semibold text-white">{i + 1}</span><span><b className="font-semibold">{s.title}</b><span className="block text-ink/60">{s.detail}</span></span></li>)}
      </ol>
      {t.params.length > 0 && <p className="mt-3 text-ink/60"><b className="font-semibold text-ink/80">Dados que a empresa precisa informar:</b> {t.params.map((p) => p.label).join(" · ")}</p>}
      <p className="mt-2 text-ink/60"><b className="font-semibold text-ink/80">Em uso por:</b> {users.length ? users.map((u) => `${orgs.find((o) => o.id === u.orgId)?.name ?? "?"} (${STATUS_PT[u.status].toLowerCase()})`).join(", ") : "nenhuma empresa"}</p>
    </div>
  );
}

function Modal({ title, children, close, label }: { title: ReactNode; children: ReactNode; close: () => void; label: string }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [close]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35 p-0 sm:items-center sm:p-6" onClick={close}>
      <div role="dialog" aria-modal="true" aria-label={label} className="max-h-[92dvh] w-full max-w-[720px] overflow-y-auto rounded-t-3xl bg-[#fcfbf7] sm:rounded-3xl" onClick={(e) => e.stopPropagation()} data-testid="apply-panel">
        <div className="sticky top-0 z-10 flex items-start gap-3 border-b border-[#ecebe3] bg-[#fcfbf7] px-6 py-4">{title}<button type="button" onClick={close} aria-label="Fechar" className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-[#efeee7]"><Icon name="x" size={16} /></button></div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

function PickOrg({ orgs, item, close, choose }: { orgs: Org[]; item: Item; close: () => void; choose: (o: Org) => void }) {
  const name = item.kind === "flow" ? templateById(item.id)?.name : item.id;
  return (
    <Modal label="Escolher empresa" close={close} title={<span><span className="block text-[12.5px] text-ink/55">Aplicar</span><b className="text-[17px] font-semibold">{name}</b></span>}>
      <p className="text-[14px] text-ink/70">Em qual empresa?</p>
      <ul className="mt-3 grid gap-2">{orgs.map((o) => <li key={o.id}><button type="button" onClick={() => choose(o)} className="flex min-h-[48px] w-full items-center rounded-xl border border-[#e4e1d6] bg-white px-4 text-left text-[15px] hover:border-[#3F4CF2]" data-testid={`pick-${o.id}`}>{o.name}</button></li>)}</ul>
    </Modal>
  );
}

function ApplyPanel({ snap, item, org, existing, close, done }: { snap: Snapshot; item: Item; org: Org; existing: WorkspaceFlow | null; close: () => void; done: () => void }) {
  const { actions } = usePortal();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const head = (what: string) => (
    <span className="min-w-0"><span className="block text-[12.5px] text-ink/55">{what}</span>
      <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[17px] font-semibold">Empresa: <span className="rounded-lg bg-[#0E1014] px-2.5 py-0.5 text-white" data-testid="apply-org">{org.name}</span></span></span>
  );
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true); setErr("");
    try { await fn(); setOk(msg); done(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  if (item.kind === "agent") {
    const a = snap.catalog.find((c) => c.id === item.id) as CatalogAgent;
    const cur = (snap.entitlements[org.id] ?? []).find((e) => e.agentId === a.id);
    return <AgentApply a={a} org={org} active={cur?.status === "active"} head={head(`Ativar o agente ${a.name}`)} close={close} busy={busy} err={err} ok={ok}
      save={(fees) => run(() => actions.setAgent(org.id, a.id, "active", fees), `${a.name} ativo em ${org.name}.`)} />;
  }
  const t = templateById(item.id);
  if (!t) return null;
  const needsAgent = !(snap.entitlements[org.id] ?? []).some((e) => e.agentId === t.agent && e.status === "active");
  return <FlowApply t={t} org={org} existing={existing} needsAgent={needsAgent} agentName={snap.catalog.find((c) => c.id === t.agent)?.name ?? t.agent} head={head(existing ? `Editar “${t.name}”` : `Aplicar “${t.name}”`)} close={close} busy={busy} err={err} ok={ok}
    save={(params, status) => run(async () => {
      if (needsAgent) await actions.setAgent(org.id, t.agent, "active");
      await actions.applyFlow(org.id, t.id, t.version, params, status);
    }, `Salvo em ${org.name}.`)}
    setStatus={existing ? (s) => run(() => actions.setFlowStatus(existing.id, s), s === "archived" ? `Removido de ${org.name}.` : `${STATUS_PT[s]} em ${org.name}.`) : undefined} />;
}

function AgentApply({ a, org, active, head, close, busy, err, ok, save }: { a: CatalogAgent; org: Org; active: boolean; head: ReactNode; close: () => void; busy: boolean; err: string; ok: string; save: (fees: { setupFee: number; monthlyFee: number; currency: Currency }) => void }) {
  const [fees, setFees] = useState({ setupFee: 0, monthlyFee: 0, currency: org.currency as Currency });
  return (
    <Modal label={`Ativar ${a.name} em ${org.name}`} close={close} title={head}>
      {ok ? <Done msg={ok} close={close} /> : <>
        <p className="text-[14px] text-ink/70">{active ? `${a.name} já está ativo nesta empresa. Salvar atualiza os valores.` : `O cliente passa a ver e usar ${a.name}. Os dados de cada empresa ficam separados.`}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-[13px]">Implantação<input type="number" min={0} className={input} value={fees.setupFee} onChange={(e) => setFees({ ...fees, setupFee: Number(e.target.value) })} /></label>
          <label className="grid gap-1 text-[13px]">Mensalidade<input type="number" min={0} className={input} value={fees.monthlyFee} onChange={(e) => setFees({ ...fees, monthlyFee: Number(e.target.value) })} data-testid="agent-fee" /></label>
          <label className="grid gap-1 text-[13px]">Moeda<select className={input} value={fees.currency} onChange={(e) => setFees({ ...fees, currency: e.target.value as Currency })}>{["BRL", "USD", "EUR"].map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        {err && <p className="mt-3 text-[13.5px] text-[#a33a2c]" role="alert">{err}</p>}
        <div className="mt-5 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => save(fees)} testid="confirm-apply">{busy ? "Salvando…" : `Ativar em ${org.name}`}</Button><Button kind="ghost" onClick={close}>Cancelar</Button></div>
      </>}
    </Modal>
  );
}

function Done({ msg, close }: { msg: string; close: () => void }) {
  return <div className="text-[15px]"><p className="flex items-center gap-2 text-[#2f5d1f]" role="status" data-testid="apply-done"><Icon name="check" size={18} />{msg}</p><div className="mt-5"><Button onClick={close}>Fechar</Button></div></div>;
}

function FlowApply({ t, org, existing, needsAgent, agentName, head, close, busy, err, ok, save, setStatus }: {
  t: FlowTemplate; org: Org; existing: WorkspaceFlow | null; needsAgent: boolean; agentName: string; head: ReactNode; close: () => void; busy: boolean; err: string; ok: string;
  save: (p: Params, status: "active" | "paused") => void; setStatus?: (s: WorkspaceFlow["status"]) => void;
}) {
  const init = useMemo(() => {
    const p: Params = {};
    for (const x of t.params) p[x.key] = existing?.params[x.key] ?? x.default ?? (x.type === "faq" ? [] : x.type === "choices" ? [] : "");
    if (!existing && "businessName" in p && !p.businessName) p.businessName = org.name;
    return p;
  }, [t, existing, org.name]);
  const [touched, setTouched] = useState<Set<string>>(() => new Set(existing ? t.params.map((x) => x.key) : []));
  const [vals, setVals] = useState<Params>(init);
  const [step, setStep] = useState<"form" | "review">("form");
  const [status, setStatusSel] = useState<"active" | "paused">(existing?.status === "paused" ? "paused" : "active");
  const v = validateParams(t, vals);
  const set = (k: string, x: unknown) => { setVals({ ...vals, [k]: x }); if (!touched.has(k)) setTouched(new Set(touched).add(k)); };
  if (t.availability === "soon") return <Modal label={t.name} close={close} title={head}><p className="text-[14.5px] text-ink/70">Este modelo ainda está em construção. Quando estiver pronto, aparece aqui para aplicar.</p></Modal>;
  return (
    <Modal label={`${t.name} em ${org.name}`} close={close} title={head}>
      {ok ? <><Done msg={ok} close={close} />{t.next && <p className="mt-4 rounded-2xl bg-[#f1f2ff] px-4 py-3 text-[13.5px] text-[#2B35C2]">{t.next}</p>}</>
        : step === "form" ? <>
          {needsAgent && <p className="mb-4 rounded-2xl bg-[#f6eedc] px-4 py-3 text-[13.5px] text-[#5c4413]">Este modelo usa o agente <b>{agentName}</b>, que ainda não está ativo em {org.name}. Ele será ativado junto (sem valores; ajuste em Workspaces).</p>}
          <div className="grid gap-4">
            {t.params.map((p) => (
              <div key={p.key} className="grid gap-1 text-[13px]">
                <label htmlFor={`f-${p.key}`} className="font-medium">{p.label}{p.required && <span className="text-[#a33a2c]"> *</span>}</label>
                {p.type === "textarea" || p.type === "menu" ? <textarea id={`f-${p.key}`} className={cx(input, p.type === "menu" ? "min-h-[140px] font-mono text-[13px]" : "min-h-[90px]")} value={String(vals[p.key] ?? "")} placeholder={p.placeholder} onChange={(e) => set(p.key, e.target.value)} data-testid={`param-${p.key}`} />
                  : p.type === "choices" ? <div className="flex flex-wrap gap-2" role="group" aria-labelledby={`f-${p.key}`}>{(p.options ?? []).map((o) => { const list = (vals[p.key] as string[]) ?? []; const on = list.includes(o.value); return <button key={o.value} type="button" aria-pressed={on} onClick={() => set(p.key, on ? list.filter((x) => x !== o.value) : [...list, o.value])} className={cx("min-h-[40px] rounded-full border px-3.5 text-[13px]", on ? "border-[#0E1014] bg-[#0E1014] text-white" : "border-[#d9d6cb] bg-white")} data-testid={`choice-${p.key}-${o.value}`}>{o.label}</button>; })}</div>
                  : p.type === "faq" ? <FaqEditor value={(vals[p.key] as Faq[]) ?? []} onChange={(x) => set(p.key, x)} />
                  : <input id={`f-${p.key}`} className={input} type={p.type === "number" ? "number" : p.type === "url" ? "url" : "text"} inputMode={p.type === "number" ? "decimal" : undefined} value={String(vals[p.key] ?? "")} placeholder={p.placeholder} onChange={(e) => set(p.key, e.target.value)} data-testid={`param-${p.key}`} />}
                {p.help && <span className="text-[12px] text-ink/55">{p.help}</span>}
                {v.errors[p.key] && touched.has(p.key) && <span className="text-[12.5px] text-[#a33a2c]">{v.errors[p.key]}</span>}
              </div>
            ))}
          </div>
          {!v.ok && <p className="mt-5 text-[13px] text-ink/60">Preencha os campos com * para revisar.</p>}
          <div className="mt-3 flex flex-wrap gap-2"><Button disabled={!v.ok} onClick={() => setStep("review")} testid="review">Revisar</Button><Button kind="ghost" onClick={close}>Cancelar</Button>
            {existing && setStatus && <span className="ml-auto flex gap-1">{existing.status === "active" ? <Button kind="line" disabled={busy} onClick={() => setStatus("paused")} testid="pause-flow">Pausar</Button> : <Button kind="line" disabled={busy} onClick={() => setStatus("active")}>Reativar</Button>}<Button kind="ghost" disabled={busy} onClick={() => setStatus("archived")} testid="remove-flow">Remover da empresa</Button></span>}
          </div>
          {err && <p className="mt-3 text-[13.5px] text-[#a33a2c]" role="alert">{err}</p>}
        </> : <>
          <p className="text-[14px] text-ink/70">Confira antes de salvar. Estes dados ficam só em <b>{org.name}</b>.</p>
          <dl className="mt-4 grid gap-2 text-[13.5px]" data-testid="review-list">
            {t.params.map((p) => { const x = v.clean[p.key]; const shown = Array.isArray(x) ? (p.type === "faq" ? `${x.length} perguntas` : (x as string[]).map((y) => p.options?.find((o) => o.value === y)?.label ?? y).join(", ")) : p.type === "menu" && typeof x === "string" ? `${x.split(/\n/).filter((l) => l.trim()).length} itens` : x ?? "—"; return <div key={p.key} className="grid grid-cols-[minmax(0,200px)_minmax(0,1fr)] gap-3 rounded-xl bg-white px-3 py-2"><dt className="text-ink/55">{p.label}</dt><dd className="whitespace-pre-wrap break-words">{String(shown)}</dd></div>; })}
          </dl>
          <fieldset className="mt-4 flex flex-wrap gap-2 text-[13.5px]"><legend className="mb-2 font-medium">Status</legend>
            {(["active", "paused"] as const).map((s) => <label key={s} className={cx("flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border px-3.5", status === s ? "border-[#0E1014] bg-white" : "border-[#d9d6cb]")}><input type="radio" name="st" checked={status === s} onChange={() => setStatusSel(s)} />{s === "active" ? "Ativo" : "Pausado (salva sem efeito)"}</label>)}
          </fieldset>
          {err && <p className="mt-3 text-[13.5px] text-[#a33a2c]" role="alert">{err}</p>}
          <div className="mt-6 flex flex-wrap gap-2"><Button disabled={busy} onClick={() => save(v.clean, status)} testid="confirm-apply">{busy ? "Salvando…" : `Salvar em ${org.name}`}</Button><Button kind="ghost" onClick={() => setStep("form")}>Voltar</Button></div>
        </>}
    </Modal>
  );
}

function FaqEditor({ value, onChange }: { value: Faq[]; onChange: (v: Faq[]) => void }) {
  const set = (i: number, k: keyof Faq, x: string) => onChange(value.map((f, j) => (j === i ? { ...f, [k]: x } : f)));
  return (
    <div className="grid gap-2" data-testid="faq-editor">
      {value.map((f, i) => (
        <div key={i} className="grid gap-1.5 rounded-xl border border-[#e4e1d6] bg-white p-2.5">
          <input className={input} placeholder="Pergunta" value={f.q} onChange={(e) => set(i, "q", e.target.value)} aria-label={`Pergunta ${i + 1}`} />
          <textarea className={cx(input, "min-h-[60px]")} placeholder="Resposta" value={f.a} onChange={(e) => set(i, "a", e.target.value)} aria-label={`Resposta ${i + 1}`} />
          <button type="button" className="justify-self-start text-[12.5px] text-ink/60 underline" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remover</button>
        </div>
      ))}
      <button type="button" className="min-h-[40px] justify-self-start rounded-xl border border-dashed border-[#c9c6ba] px-3.5 text-[13px]" onClick={() => onChange([...value, { q: "", a: "" }])} data-testid="faq-add">+ Adicionar pergunta</button>
    </div>
  );
}
