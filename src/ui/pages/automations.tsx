// Recurring weekly campaigns: weekly calendar (default), monthly calendar and list.
// The agent prepares each occurrence ahead of time; consent, opt-outs, approved templates, budgets and
// frequency limits are re-checked for every campaign it prepares and again at send time.
import { useMemo, useState } from "react";
import { parseAutomationText } from "../../agent/demo-interpreter";
import { CAMPAIGN_NAME, OBJECTIVE_LABEL } from "../../domain/catalog";
import { estimateCost } from "../../domain/costs";
import { addDays, fromLocal, localParts } from "../../domain/dates";
import { checkEligibility } from "../../domain/eligibility";
import { estimatePotential, findOpportunities } from "../../domain/opportunities";
import { describeAutomation, hhmm, nextOccurrence, occurrenceInWeek, weeklyOverlap, weekStart, WEEKDAY_NAME, WEEKDAY_SHORT, type WeeklyAutomation } from "../../domain/schedule";
import { evaluateSegment, segmentById, SYSTEM_SEGMENTS } from "../../domain/segments";
import type { Campaign, CampaignObjective, SegmentRule } from "../../domain/types";
import { removeAutomation, saveAutomation, ME } from "../../demo/state";
import { Icon, type IconName } from "../icons";
import { navigate, useStore } from "../store";
import { ask, Button, Callout, Card, cx, Drawer, fmtBRL, fmtInt, IconButton, inputCls, Menu, PageHeader, Tabs, Toggle } from "../ui";

const OBJ_ICON: Record<CampaignObjective, IconName> = { cardapio_semana: "utensils", reativacao: "users", segunda_compra: "bag", recomendacao: "sparkle", vip: "tag", carrinho_abandonado: "bag" };
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const AUDIENCES = ["seg_recorrentes", "seg_inativos_30", "seg_uma_compra", "seg_preferencias", "seg_vip", "seg_novos", "seg_risco", "seg_vip_ausentes"];
const fmtDM = (d: Date) => { const p = localParts(d); return `${String(p.day).padStart(2, "0")}/${String(p.m + 1).padStart(2, "0")}`; };

function useAudiences() {
  const { state, stats, now } = useStore();
  return useMemo(() => {
    const ctx = { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: [], now };
    const m = new Map<string, string[]>();
    for (const a of state.automations) m.set(a.id, checkEligibility({ audience: evaluateSegment(a.rule, state.customers, stats), ...ctx }).eligible.map((c) => c.id));
    return m;
  }, [state.automations, state.customers, stats, state.rules, state.suppressed, now]);
}

function occurrenceStatus(c: Campaign | undefined, a: WeeklyAutomation, occ: Date, now: Date): { label: string; tone: "done" | "wait" | "ok" | "muted" } {
  if (c) {
    if (c.status === "concluida") return { label: `Enviada · ${fmtInt(c.metrics?.delivered ?? 0)} entregues`, tone: "done" };
    if (c.status === "aguardando_aprovacao") return { label: "Aguarda sua aprovação", tone: "wait" };
    if (c.status === "aguardando_meta") return { label: "Aguarda a Meta", tone: "wait" };
    if (c.status === "agendada") return { label: "Agendada", tone: "ok" };
    if (c.status === "cancelada") return { label: "Cancelada", tone: "muted" };
    return { label: c.status.replace("_", " "), tone: "muted" };
  }
  if (!a.enabled) return { label: "Pausada", tone: "muted" };
  if (occ.getTime() < now.getTime()) return { label: "Não executada", tone: "muted" };
  return { label: `Preparo em ${fmtDM(addDays(occ, -3))}`, tone: "muted" };
}

export function AutomationsPage() {
  const { state, stats, now, update, toast } = useStore();
  const [tab, setTab] = useState<"semana" | "mes" | "lista">("semana");
  const [editing, setEditing] = useState<WeeklyAutomation | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const audiences = useAudiences();
  const cap = state.rules.frequencyCap.maxPerWindow;
  const overlap = useMemo(() => weeklyOverlap(state.automations, audiences, cap), [state.automations, audiences, cap]);
  const active = state.automations.filter((a) => a.enabled);
  const perRun = (a: WeeklyAutomation) => estimateCost((audiences.get(a.id) ?? []).length);
  const monthlyCost = active.reduce((s, a) => s + perRun(a), 0) * 4.33;
  const weekly = active.reduce((acc, a) => { const e = estimatePotential(a.objective, audiences.get(a.id) ?? [], stats); return { low: acc.low + e.low, high: acc.high + e.high }; }, { low: 0, high: 0 });
  const pending = state.campaigns.filter((c) => c.automationId && ["aguardando_aprovacao", "aguardando_meta"].includes(c.status));

  const blank = (weekday: number): WeeklyAutomation => ({
    id: `aut_${Date.now().toString(36)}`, name: "Nova automação", objective: "cardapio_semana", weekday, hour: 10, minute: 0,
    segmentId: "seg_recorrentes", rule: segmentById("seg_recorrentes")!.rule, audienceName: "Clientes recorrentes", enabled: true, mode: "assistido",
    maxCostPerRun: Math.min(300, state.rules.perCampaignBudget), createdAt: new Date().toISOString(),
  });
  const openDay = (weekday: number) => setEditing(state.automations.find((a) => a.weekday === weekday) ?? blank(weekday));
  const toggle = (a: WeeklyAutomation, v: boolean) => { update((s, t) => saveAutomation(s, { ...a, enabled: v }, t)); toast(v ? `“${a.name}” retomada` : `“${a.name}” pausada`); };
  const duplicateA = (a: WeeklyAutomation) => setEditing({ ...a, id: `aut_${Date.now().toString(36)}`, name: `${a.name} (cópia)`, weekday: (a.weekday + 1) % 7, authorizedAt: undefined, authorizedBy: undefined, createdAt: new Date().toISOString() });
  const menu = (a: WeeklyAutomation) => [
    { label: "Editar", icon: "edit" as const, onClick: () => setEditing(a) },
    { label: "Duplicar", icon: "copy" as const, onClick: () => duplicateA(a) },
    { label: a.enabled ? "Pausar" : "Retomar", icon: (a.enabled ? "pause" : "play") as IconName, onClick: () => toggle(a, !a.enabled) },
    { label: "Excluir", icon: "trash" as const, danger: true, onClick: async () => { if (await ask(`Excluir a automação “${a.name}”? Campanhas já preparadas continuam em Campanhas.`, "Excluir")) { update((s, t) => removeAutomation(s, a.id, t)); toast("Automação excluída"); } } },
  ];

  // Suggestion from data: an opportunity no active automation covers.
  const suggestion = useMemo(() => {
    const covered = new Set(active.map((a) => a.objective));
    const op = findOpportunities(state.customers, stats, state.products, { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: state.deliveries, now }).find((o) => !covered.has(o.objective) && o.eligibleSize >= 20);
    const free = [5, 6, 1, 2, 3, 4, 0].find((d) => !active.some((a) => a.weekday === d));
    if (op && free !== undefined) return { text: `${op.title}. Uma automação na ${WEEKDAY_NAME[free]} pode cuidar disso toda semana.`, apply: () => setEditing({ ...blank(free), name: CAMPAIGN_NAME[op.objective], objective: op.objective, rule: op.rule, segmentId: undefined, audienceName: op.title.replace(/^\d+[\d.]*\s/, "").replace(/^clientes /, "Clientes ") }) };
    if (overlap.overCap > 0) return { text: `${fmtInt(overlap.overCap)} clientes entram em mais automações do que o limite de ${cap} por semana. Vale espaçar os públicos para ninguém ficar de fora sem querer.`, apply: () => setTab("lista") };
    return null;
  }, [active, state.customers, stats, state.products, state.rules, state.suppressed, state.deliveries, now, overlap.overCap, cap]); // eslint-disable-line react-hooks/exhaustive-deps

  const sunday = addDays(weekStart(now), weekOffset * 7);
  const oneOffs = state.campaigns.filter((c) => !c.automationId && c.scheduledAt && ["agendada", "aguardando_aprovacao", "aguardando_meta", "concluida"].includes(c.status));

  const Week = (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-semibold">Sua semana comercial</h2>
          <p className="text-[12.5px] text-ink/55">Cada dia com um objetivo. Clique em um dia para criar ou editar.</p>
        </div>
        <div className="flex items-center gap-1">
          <IconButton icon="arrowLeft" label="Semana anterior" size={32} onClick={() => setWeekOffset((w) => w - 1)} />
          <button className="rounded-md px-2 py-1 text-[12.5px] text-ink/65 hover:bg-soft" onClick={() => setWeekOffset(0)}>{weekOffset === 0 ? "Esta semana" : `${fmtDM(sunday)} – ${fmtDM(addDays(sunday, 6))}`}</button>
          <IconButton icon="arrowRight" label="Próxima semana" size={32} onClick={() => setWeekOffset((w) => w + 1)} />
        </div>
      </div>
      <ol className="divide-y divide-line" data-testid="week">
        {[0, 1, 2, 3, 4, 5, 6].map((d) => {
          const day = addDays(sunday, d);
          const isToday = localParts(day).day === localParts(now).day && weekOffset === 0 && localParts(now).weekday === d;
          const autos = state.automations.filter((a) => a.weekday === d);
          const extras = oneOffs.filter((c) => { const at = new Date(c.scheduledAt!); return at >= day && at < addDays(day, 1); });
          return (
            <li key={d} className="flex gap-3 py-3" data-testid={`day-${d}`}>
              <button onClick={() => openDay(d)} className={cx("flex w-12 shrink-0 flex-col items-center rounded-lg py-1.5 text-[12px] font-semibold", isToday ? "bg-brand text-white" : "bg-soft text-ink/70 hover:bg-sage-soft")} aria-label={`${WEEKDAY_NAME[d]}, ${fmtDM(day)}`}>
                {WEEKDAY_SHORT[d]}<span className={cx("text-[10.5px] font-normal", isToday ? "text-white/80" : "text-ink/45")}>{fmtDM(day)}</span>
              </button>
              <div className="min-w-0 flex-1 space-y-2">
                {autos.map((a) => {
                  const occ = occurrenceInWeek(a, sunday);
                  const c = state.campaigns.find((x) => x.automationId === a.id && x.occurrenceAt === occ.toISOString());
                  const st = occurrenceStatus(c, a, occ, now);
                  return (
                    <div key={a.id} className={cx("flex items-center gap-3", !a.enabled && "opacity-55")}>
                      <Icon name={OBJ_ICON[a.objective]} size={19} className="hidden shrink-0 text-ink/50 sm:block" />
                      <button onClick={() => (c && c.status !== "cancelada" ? navigate(`/campanhas/${c.id}`) : setEditing(a))} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-[14px] font-medium">{a.name}</span>
                        <span className="block truncate text-[12px] text-ink/55">{a.audienceName} · {hhmm(a.hour, a.minute)}{a.mode === "automatico" ? " · automático" : ""}</span>
                        <span className={cx("mt-0.5 inline-block text-[11.5px]", st.tone === "wait" ? "font-medium text-warn" : st.tone === "done" ? "text-good" : st.tone === "ok" ? "text-brand" : "text-ink/45")}>{st.label}</span>
                      </button>
                      <Toggle checked={a.enabled} onChange={(v) => toggle(a, v)} label={<span className="sr-only">Ativar {a.name}</span>} />
                      <Menu items={menu(a)} label={`Ações de ${a.name}`} />
                    </div>
                  );
                })}
                {extras.map((c) => (
                  <a key={c.id} href={`#/campanhas/${c.id}`} className="flex items-center gap-3 text-[12.5px] text-ink/60 hover:text-ink">
                    <Icon name="send" size={15} className="hidden shrink-0 sm:block" /> {c.name} · {hhmm(localParts(new Date(c.scheduledAt!)).hour, localParts(new Date(c.scheduledAt!)).minute)} <span className="text-ink/40">(campanha avulsa)</span>
                  </a>
                ))}
                {!autos.length && (
                  <button onClick={() => setEditing(blank(d))} className={cx("flex items-center gap-1.5 text-[13px] text-ink/40 hover:text-brand", !extras.length && "h-full min-h-10")}><Icon name="plus" size={15} /> Adicionar automação</button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );

  return (
    <div className="mx-auto max-w-[1180px]">
      <PageHeader subtitle="Programe campanhas recorrentes e deixe o agente cuidar da sua semana comercial." actions={<Button variant="primary" icon="plus" onClick={() => setEditing(blank(5))}>Nova automação</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "semana", label: "Calendário semanal" }, { id: "mes", label: "Calendário mensal" }, { id: "lista", label: `Automações ativas · ${active.length}` }]} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {tab === "semana" && Week}
          {tab === "mes" && <Month onDay={openDay} oneOffs={oneOffs} />}
          {tab === "lista" && (
            <ul className="space-y-2">
              {state.automations.map((a) => (
                <li key={a.id}>
                  <Card className={cx("flex items-start gap-3 p-4", !a.enabled && "opacity-60")}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sage-soft text-brand"><Icon name={OBJ_ICON[a.objective]} size={18} /></span>
                    <button onClick={() => setEditing(a)} className="min-w-0 flex-1 text-left">
                      <span className="block text-[14px] font-medium">{a.name}</span>
                      <span className="block text-[12.5px] leading-relaxed text-ink/60">{describeAutomation(a)}</span>
                      <span className="mt-1 block text-[12px] text-ink/45">{fmtInt((audiences.get(a.id) ?? []).length)} elegíveis hoje · ≈ {fmtBRL(perRun(a))} por envio · próxima: {fmtDM(nextOccurrence(a, now))}</span>
                    </button>
                    <Toggle checked={a.enabled} onChange={(v) => toggle(a, v)} label={<span className="sr-only">Ativar {a.name}</span>} />
                    <Menu items={menu(a)} label={`Ações de ${a.name}`} />
                  </Card>
                </li>
              ))}
              {!state.automations.length && <li className="rounded-2xl border border-dashed border-line px-5 py-8 text-center text-[13.5px] text-ink/55">Nenhuma automação. Crie a primeira para a sua semana.</li>}
            </ul>
          )}
          {pending.length > 0 && (
            <Card className="p-4 sm:p-5">
              <h2 className="mb-2 text-[15px] font-semibold">Aguardando sua aprovação</h2>
              <ul className="divide-y divide-line">
                {pending.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-medium">{c.name}</div><div className="text-[12px] text-ink/50">{c.occurrenceAt ? `${WEEKDAY_NAME[localParts(new Date(c.occurrenceAt)).weekday]}, ${fmtDM(new Date(c.occurrenceAt))}` : ""} · {fmtInt(c.audienceSize)} clientes · ≈ {fmtBRL(c.estimatedCost)}</div></div>
                    <Button size="sm" variant="primary" onClick={() => navigate(`/campanhas/${c.id}`)}>Revisar</Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card className="p-5" data-testid="automation-summary">
            <h2 className="text-[15px] font-semibold">Resumo das automações</h2>
            <dl className="mt-3 divide-y divide-line text-[13px]">
              <div className="flex items-center gap-3 py-2.5"><Icon name="calendar" size={17} className="text-ink/50" /><dt className="flex-1 text-ink/60">Automações ativas</dt><dd className="tnum font-semibold">{active.length}</dd></div>
              <div className="flex items-center gap-3 py-2.5"><Icon name="users" size={17} className="text-ink/50" /><dt className="flex-1 text-ink/60">Clientes alcançados por semana</dt><dd className="tnum font-semibold">≈ {fmtInt(overlap.uniqueReach)}</dd></div>
              <div className="flex items-center gap-3 py-2.5"><Icon name="coins" size={17} className="text-ink/50" /><dt className="flex-1 text-ink/60">Custo estimado</dt><dd className="tnum font-semibold">{fmtBRL(monthlyCost, 0)}/mês</dd></div>
              <div className="flex items-center gap-3 py-2.5"><Icon name="chart" size={17} className="text-ink/50" /><dt className="flex-1 text-ink/60">Potencial estimado por semana</dt><dd className="tnum text-right font-semibold">{fmtBRL(weekly.low, 0)}–{fmtBRL(weekly.high, 0)}</dd></div>
            </dl>
            {monthlyCost > state.rules.monthlyBudget && <p className="mt-2 text-[12px] text-warn">A projeção passa do orçamento mensal ({fmtBRL(state.rules.monthlyBudget, 0)}). Campanhas acima do saldo vão pedir sua aprovação.</p>}
            <p className="mt-2 text-[11.5px] text-ink/45">Estimativas com o público elegível de hoje. Potencial não é receita confirmada.</p>
          </Card>
          {overlap.inMultiple > 0 && (
            <Card className="p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Icon name="alert" size={16} className="text-warn" /> Sobreposição de públicos</h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/60">
                {fmtInt(overlap.inMultiple)} clientes estão em mais de uma automação.{overlap.overCap > 0 ? ` ${fmtInt(overlap.overCap)} passam do limite de ${cap} mensagens por semana e serão pulados nos envios seguintes.` : ` O limite de ${cap} por semana evita excesso.`}
              </p>
              <ul className="mt-2 space-y-1 text-[12px] text-ink/55">
                {overlap.pairs.slice(0, 3).map((p) => {
                  const a = state.automations.find((x) => x.id === p.a)!;
                  const b = state.automations.find((x) => x.id === p.b)!;
                  return <li key={p.a + p.b}>{WEEKDAY_SHORT[a.weekday]} {a.name} × {WEEKDAY_SHORT[b.weekday]} {b.name}: <span className="tnum">{fmtInt(p.shared)}</span></li>;
                })}
              </ul>
            </Card>
          )}
          {suggestion && (
            <Card tone="sage" className="p-5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-brand"><Icon name="sparkle" size={16} /> Sugestão do agente</div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink/70">{suggestion.text}</p>
              <button onClick={suggestion.apply} className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-brand">Aplicar sugestão <Icon name="arrowRight" size={14} /></button>
            </Card>
          )}
          <p className="px-1 text-[11.5px] leading-relaxed text-ink/45">O agente prepara cada envio 3 dias antes. Consentimento, descadastros, modelos aprovados, orçamento e limite de frequência são verificados em toda campanha e de novo na hora do envio.</p>
        </div>
      </div>
      {editing && <AutomationEditor initial={editing} isNew={!state.automations.some((a) => a.id === editing.id)} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Month({ onDay, oneOffs }: { onDay: (weekday: number) => void; oneOffs: Campaign[] }) {
  const { state, now } = useStore();
  const [offset, setOffset] = useState(0);
  const p = localParts(now);
  const first = fromLocal(p.y, p.m + offset, 1, 12);
  const fp = localParts(first);
  const days = new Date(Date.UTC(fp.y, fp.m + 1, 0)).getUTCDate();
  const cells: (Date | null)[] = [...Array(fp.weekday).fill(null), ...Array.from({ length: days }, (_, i) => fromLocal(fp.y, fp.m, i + 1, 0))];
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[16px] font-semibold capitalize">{MONTHS[fp.m]} de {fp.y}</h2>
        <div className="flex gap-1"><IconButton icon="arrowLeft" label="Mês anterior" size={32} onClick={() => setOffset((o) => o - 1)} /><IconButton icon="arrowRight" label="Próximo mês" size={32} onClick={() => setOffset((o) => o + 1)} /></div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-ink/45">{WEEKDAY_SHORT.map((d) => <div key={d} className="py-1">{d}</div>)}</div>
      <div className="grid grid-cols-7 gap-1" data-testid="month">
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const dp = localParts(d);
          const autos = state.automations.filter((a) => a.enabled && a.weekday === dp.weekday);
          const extras = oneOffs.filter((c) => { const at = localParts(new Date(c.scheduledAt!)); return at.day === dp.day && at.m === dp.m && at.y === dp.y; });
          const today = dp.day === p.day && dp.m === p.m && dp.y === p.y;
          return (
            <button key={i} onClick={() => onDay(dp.weekday)} className={cx("min-h-16 rounded-lg border p-1.5 text-left align-top sm:min-h-24", today ? "border-brand/60 bg-sage-soft/50" : "border-line bg-card hover:border-ink/20")} aria-label={`${dp.day} de ${MONTHS[dp.m]}: ${autos.map((a) => a.name).join(", ") || "sem automações"}`}>
              <span className={cx("text-[11.5px] font-medium", today ? "text-brand" : "text-ink/55")}>{dp.day}</span>
              <span className="mt-1 hidden space-y-0.5 sm:block">
                {autos.map((a) => <span key={a.id} className="block truncate rounded bg-sage-soft px-1 py-0.5 text-[10.5px] text-brand">{a.name}</span>)}
                {extras.map((c) => <span key={c.id} className="block truncate rounded bg-soft px-1 py-0.5 text-[10.5px] text-ink/60">{c.name}</span>)}
              </span>
              <span className="mt-1 flex gap-0.5 sm:hidden">{[...autos, ...extras].slice(0, 3).map((_, k) => <span key={k} className="h-1.5 w-1.5 rounded-full bg-sage" />)}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function AutomationEditor({ initial, isNew, onClose }: { initial: WeeklyAutomation; isNew: boolean; onClose: () => void }) {
  const { state, stats, now, update, toast } = useStore();
  const [a, setA] = useState<WeeklyAutomation>(initial);
  const [nl, setNl] = useState("");
  const [understood, setUnderstood] = useState<string | null>(null);
  const [authorize, setAuthorize] = useState(!!initial.authorizedAt);
  const set = (patch: Partial<WeeklyAutomation>) => setA((x) => ({ ...x, ...patch }));
  const segments = [...AUDIENCES.map((id) => SYSTEM_SEGMENTS.find((s) => s.id === id)!), ...state.segments];
  const eligible = useMemo(() => checkEligibility({ audience: evaluateSegment(a.rule, state.customers, stats), rules: state.rules, suppressed: new Set(state.suppressed), deliveries: [], now }).eligible.map((c) => c.id), [a.rule, state.customers, stats, state.rules, state.suppressed, now]);
  const others = useMemo(() => {
    const mine = new Set(eligible);
    return state.automations.filter((x) => x.id !== a.id && x.enabled).map((x) => ({ x, shared: evaluateSegment(x.rule, state.customers, stats).filter((c) => mine.has(c.id)).length })).filter((o) => o.shared > 0).sort((p, q) => q.shared - p.shared);
  }, [eligible, state.automations, state.customers, stats, a.id]);
  const cost = estimateCost(eligible.length);
  const templates = state.templates.filter((t) => t.status === "aprovado");
  const tpl = templates.find((t) => t.id === a.templateId);
  const wantsCoupon = (tpl ? tpl.variables.includes("cupom") : ["reativacao", "segunda_compra"].includes(a.objective));
  const next = [0, 1, 2].map((k) => addDays(nextOccurrence(a, now), k * 7));

  const interpret = () => {
    const r = parseAutomationText(nl);
    const patch: Partial<WeeklyAutomation> = {};
    if (r.weekday !== undefined) patch.weekday = r.weekday;
    if (r.hour !== undefined) { patch.hour = r.hour; patch.minute = r.minute ?? 0; }
    if (r.segmentId) {
      const seg = segmentById(r.segmentId)!;
      let rule: SegmentRule = seg.rule;
      let audienceName = seg.name;
      if (r.inactiveDays && r.objective === "reativacao") {
        rule = { match: "all", conditions: [{ field: "dias_sem_compra", op: "gte", value: r.inactiveDays }, { field: "dias_sem_compra", op: "lte", value: Math.max(120, r.inactiveDays + 60) }] };
        audienceName = `Clientes que não compram há mais de ${r.inactiveDays} dias`;
      }
      Object.assign(patch, { segmentId: r.inactiveDays ? undefined : r.segmentId, rule, audienceName, objective: r.objective as CampaignObjective });
      if (a.name === "Nova automação" || isNew) patch.name = CAMPAIGN_NAME[r.objective as CampaignObjective];
    }
    if (r.discountPercent) patch.discountPercent = r.discountPercent;
    if (r.automatic) patch.mode = "automatico";
    set(patch);
    setUnderstood(r.understood.length ? `Entendi: ${r.understood.join(", ")}. Revise os campos abaixo.` : "Não entendi bem. Tente algo como “Toda segunda às 10h, clientes que não compram há 30 dias”.");
  };

  const save = () => {
    const final: WeeklyAutomation = {
      ...a,
      name: a.name.trim() || OBJECTIVE_LABEL[a.objective],
      authorizedAt: a.mode === "automatico" && authorize ? a.authorizedAt ?? new Date().toISOString() : undefined,
      authorizedBy: a.mode === "automatico" && authorize ? ME : undefined,
    };
    update((s, t) => saveAutomation(s, final, t));
    toast(isNew ? "Automação criada" : "Automação salva");
    onClose();
  };

  return (
    <Drawer open onClose={onClose} title={isNew ? "Nova automação" : `Editar · ${initial.name}`} wide>
      <div className="space-y-6">
        <div className="rounded-xl border border-sage-line bg-sage-soft/50 p-4">
          <label className="text-[12.5px] font-medium text-ink/70" htmlFor="nl">Descreva a automação em uma frase</label>
          <textarea id="nl" className={inputCls + " mt-1.5 !h-20 resize-none py-2"} placeholder="Toda segunda-feira às 10h, preparar uma campanha para clientes que não compram há mais de 30 dias." value={nl} onChange={(e) => setNl(e.target.value)} />
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button size="sm" icon="sparkle" disabled={!nl.trim()} onClick={interpret}>Preencher com o agente</Button>
            {understood && <span className="text-[12.5px] text-ink/60">{understood}</span>}
          </div>
        </div>

        <label className="block"><span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">Nome</span><input className={inputCls} value={a.name} onChange={(e) => set({ name: e.target.value })} aria-label="Nome da automação" /></label>

        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-ink/70">Dia e horário</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {WEEKDAY_SHORT.map((d, i) => (
              <button key={d} onClick={() => set({ weekday: i })} aria-pressed={a.weekday === i} className={cx("h-9 w-12 rounded-lg border text-[12px] font-semibold", a.weekday === i ? "border-brand bg-brand text-white" : "border-line bg-card text-ink/65 hover:border-ink/25")}>{d}</button>
            ))}
            <input type="time" className={inputCls + " !h-9 !w-28"} value={`${String(a.hour).padStart(2, "0")}:${String(a.minute).padStart(2, "0")}`} onChange={(e) => { const [h, m] = e.target.value.split(":").map(Number); if (!Number.isNaN(h)) set({ hour: h, minute: m || 0 }); }} aria-label="Horário" />
          </div>
          {(a.hour >= state.rules.quietHours.start || a.hour < state.rules.quietHours.end) && <p className="mt-1.5 text-[12px] text-warn">Esse horário cai no silêncio ({state.rules.quietHours.start}h–{state.rules.quietHours.end}h): o envio será movido para {state.rules.quietHours.end}h.</p>}
          {a.weekday === 0 && !state.rules.allowSunday && <p className="mt-1.5 text-[12px] text-warn">Envios aos domingos estão desligados nas regras de envio: será movido para segunda.</p>}
        </div>

        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-ink/70">Público</div>
          <select className={inputCls} value={a.segmentId ?? "custom"} onChange={(e) => { const s = segments.find((x) => x.id === e.target.value); if (s) set({ segmentId: s.id, rule: s.rule, audienceName: s.name }); }} aria-label="Público">
            {!a.segmentId && <option value="custom">{a.audienceName}</option>}
            {segments.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <p className="mt-1.5 text-[12.5px] text-ink/55"><b className="tnum font-semibold text-ink">{fmtInt(eligible.length)}</b> clientes elegíveis hoje · ≈ {fmtBRL(cost)} por envio</p>
          {others.length > 0 && <p className="mt-1 text-[12px] text-warn">{fmtInt(others[0].shared)} também estão em “{others[0].x.name}” ({WEEKDAY_SHORT[others[0].x.weekday]}). O limite de {state.rules.frequencyCap.maxPerWindow} por semana é aplicado em cada envio.</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">Objetivo</span>
            <select className={inputCls} value={a.objective} onChange={(e) => set({ objective: e.target.value as CampaignObjective, templateId: undefined })}>
              {(Object.keys(OBJECTIVE_LABEL) as CampaignObjective[]).filter((o) => o !== "carrinho_abandonado").map((o) => <option key={o} value={o}>{OBJECTIVE_LABEL[o]}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">Modelo aprovado</span>
            <select className={inputCls} value={a.templateId ?? ""} onChange={(e) => set({ templateId: e.target.value || undefined })}>
              <option value="">Escolhido pelo agente para o objetivo</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          {wantsCoupon && <label className="block"><span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">Cupom</span><input className={inputCls + " uppercase"} value={a.coupon ?? ""} onChange={(e) => set({ coupon: e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 15) || undefined })} /></label>}
          <label className="block"><span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">Limite de custo por envio (R$)</span><input type="number" min={1} className={inputCls} value={a.maxCostPerRun} onChange={(e) => set({ maxCostPerRun: Math.max(1, Number(e.target.value) || 1) })} /></label>
        </div>

        <div>
          <div className="mb-1.5 text-[12.5px] font-medium text-ink/70">Como o agente age</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {([["assistido", "Preparar para minha aprovação", "Recomendado. Você revisa e aprova cada envio."], ["automatico", "Enviar automaticamente", "Dentro das regras e do orçamento que você autorizar."]] as const).map(([m, t, d]) => (
              <label key={m} className={cx("flex cursor-pointer gap-3 rounded-xl border px-4 py-3", a.mode === m ? "border-brand/50 bg-sage-soft/60" : "border-line bg-card")}>
                <input type="radio" name="mode" checked={a.mode === m} onChange={() => set({ mode: m })} className="mt-1 accent-[var(--color-brand)]" />
                <span><span className="block text-[13.5px] font-medium">{t}</span><span className="block text-[12px] text-ink/55">{d}</span></span>
              </label>
            ))}
          </div>
          {a.mode === "automatico" && (
            <div className="mt-3 space-y-2">
              <label className="flex gap-2.5 rounded-xl border border-line bg-card px-4 py-3 text-[12.5px] leading-relaxed">
                <input type="checkbox" checked={authorize} onChange={(e) => setAuthorize(e.target.checked)} className="mt-0.5 accent-[var(--color-brand)]" />
                <span>Autorizo o envio automático desta automação até <b>{fmtBRL(a.maxCostPerRun, 0)}</b> por envio, somente com modelos aprovados e respeitando consentimento, descadastros, orçamento mensal e limite de frequência.</span>
              </label>
              {state.rules.executionMode !== "automatico" && <Callout tone="warn">O envio automático está desligado nas regras do negócio. Até você ligar em Configurações › Envio e limites, o agente prepara esta automação para sua aprovação.</Callout>}
            </div>
          )}
        </div>

        <div className="rounded-xl bg-soft/70 px-4 py-3.5">
          <div className="text-[12px] font-medium text-ink/55">Resumo</div>
          <p className="mt-1 text-[14px] leading-relaxed">{describeAutomation(a)}</p>
          <p className="mt-1.5 text-[12px] text-ink/55">Próximos envios: {next.map((d) => `${WEEKDAY_SHORT[localParts(d).weekday].toLowerCase()} ${fmtDM(d)}`).join(" · ")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-5">
          {!isNew && <Button variant="ghost" icon="trash" onClick={async () => { if (await ask(`Excluir a automação “${initial.name}”?`, "Excluir")) { update((s, t) => removeAutomation(s, initial.id, t)); toast("Automação excluída"); onClose(); } }}>Excluir</Button>}
          <div className="ml-auto flex gap-2">
            <Button onClick={onClose}>Cancelar</Button>
            <Button variant="primary" disabled={a.mode === "automatico" && !authorize} onClick={save}>{isNew ? "Criar automação" : "Salvar"}</Button>
          </div>
        </div>
      </div>
    </Drawer>
  );
}
