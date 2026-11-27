import { useMemo, useState } from "react";
import { formatDateTimePt, localParts } from "../../domain/dates";
import { findOpportunities, type Opportunity } from "../../domain/opportunities";
import { addDays } from "../../domain/dates";
import { hhmm, occurrencesBetween, WEEKDAY_SHORT } from "../../domain/schedule";
import type { CampaignObjective } from "../../domain/types";
import { metricsForRange } from "../../demo/state";
import { AgentFlow } from "../agent-art";
import { Insights } from "../insights";
import { CommandBar, SUGGESTIONS, useAgent } from "../agent-chat";
import { Icon, type IconName } from "../icons";
import { navigate, useStore } from "../store";
import { Button, cx, fmtBRL, fmtInt, fmtRelative, IconButton, Segmented, SimTag } from "../ui";

export function greeting(now: Date) {
  const h = localParts(now).hour;
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

const HEADLINE: Record<CampaignObjective, string> = {
  reativacao: "Recupere seus clientes inativos",
  segunda_compra: "Transforme novos clientes em recorrentes",
  vip: "Dê atenção aos clientes que mais compram",
  cardapio_semana: "Divulgue as novidades da semana",
  recomendacao: "Recomende pratos pelo histórico",
  carrinho_abandonado: "Recupere pedidos não finalizados",
};

export function useOpportunities() {
  const { state, stats, now } = useStore();
  return useMemo(() => {
    const open = new Set(state.campaigns.filter((c) => ["aguardando_aprovacao", "aguardando_meta", "agendada"].includes(c.status)).map((c) => c.objective));
    return findOpportunities(state.customers, stats, state.products, { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: state.deliveries, now }).filter((o) => !open.has(o.objective) && o.eligibleSize > 0);
  }, [state.customers, stats, state.products, state.rules, state.suppressed, state.deliveries, state.campaigns, now]);
}

function Metric({ icon, label, value, delta, hint }: { icon: IconName; label: string; value: string; delta?: number | null; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-4 sm:px-5">
      <Icon name={icon} size={18} className="text-sage" />
      <div className="mt-3 text-[12.5px] text-ink/55">{label}</div>
      <div className="tnum mt-1 text-[22px] font-semibold tracking-[-0.02em] sm:text-[24px]">{value}</div>
      <div className="mt-1 h-4 text-[11.5px] text-ink/50">
        {delta !== undefined && delta !== null ? <span className={delta >= 0 ? "text-good" : "text-bad"}>{delta >= 0 ? "↑" : "↓"} {Math.abs(Math.round(delta * 100))}% <span className="text-ink/45">vs. período anterior</span></span> : hint}
      </div>
    </div>
  );
}

function Performance() {
  const { state, now } = useStore();
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const m = useMemo(() => metricsForRange(state, now, Number(range)), [state, now, range]);
  // Comparisons only when both periods have enough campaigns to mean something.
  const comparable = m.cur.campaigns >= 3 && m.prev.campaigns >= 3;
  const d = (a: number, b: number) => (comparable && b > 0 ? (a - b) / b : null);
  return (
    <section aria-labelledby="perf" className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="perf" className="flex items-center gap-2 text-[15px] font-semibold">Desempenho do negócio <SimTag /></h2>
        <Segmented label="Período" value={range} onChange={setRange} options={[{ id: "7", label: "7 dias" }, { id: "30", label: "30 dias" }, { id: "90", label: "90 dias" }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric icon="chart" label="Receita atribuída às campanhas" value={fmtBRL(m.cur.revenue, 0)} delta={d(m.cur.revenue, m.prev.revenue)} hint="pedidos até 7 dias após a mensagem" />
        <Metric icon="repeat" label="Clientes reativados" value={fmtInt(m.cur.reactivated)} delta={d(m.cur.reactivated, m.prev.reactivated)} hint="voltaram após reativação" />
        <Metric icon="send" label="Mensagens entregues" value={fmtInt(m.cur.delivered)} delta={d(m.cur.delivered, m.prev.delivered)} hint={`de ${fmtInt(m.cur.sent)} enviadas`} />
        <Metric icon="coins" label="Investimento em disparos" value={fmtBRL(m.cur.cost)} hint={m.cur.revenue ? `≈ ${((m.cur.cost / m.cur.revenue) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da receita atribuída` : "tarifa Meta por mensagem entregue"} />
      </div>
      <p className="mt-2 text-[11.5px] text-ink/45">Resultados simulados no modo demonstração. Nenhuma mensagem real foi enviada.</p>
    </section>
  );
}

function Recommendations({ ops }: { ops: Opportunity[] }) {
  const { prepareOpportunity } = useAgent();
  const [dismissed, setDismissed] = useState<string[]>([]);
  const list = ops.filter((o) => !dismissed.includes(o.id));
  if (!list.length) return null;
  const [top, ...rest] = list;
  const go = (op: Opportunity) => { prepareOpportunity(op, true); navigate("/agente"); };
  return (
    <section aria-labelledby="recs" className="mt-10" id="oportunidades">
      <h2 id="recs" className="mb-3 text-[15px] font-semibold">Recomendações do agente</h2>
      <div className="relative rounded-2xl border border-sage-line bg-sage-soft/70 p-5 sm:p-6" data-testid="featured-opportunity">
        <div className="absolute right-3 top-3"><IconButton icon="x" label="Dispensar recomendação" size={32} onClick={() => setDismissed((d) => [...d, top.id])} /></div>
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-brand"><Icon name="sparkle" size={16} /> Oportunidade da semana</div>
        <div className="mt-2 grid gap-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0">
            <h3 className="display text-[22px] sm:text-[24px]">{HEADLINE[top.objective]}</h3>
            <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-ink/65">{top.title}. {top.why}</p>
          </div>
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div><div className="text-[11.5px] text-ink/55">Público elegível</div><div className="tnum text-[16px] font-semibold">{fmtInt(top.eligibleSize)}</div></div>
            <div><div className="text-[11.5px] text-ink/55">Custo estimado</div><div className="tnum text-[16px] font-semibold">{fmtBRL(top.estimatedCost)}</div></div>
            <div><div className="text-[11.5px] text-ink/55">Potencial (estimativa)</div><div className="tnum text-[16px] font-semibold">até {fmtBRL(top.potentialRevenue.high, 0)}</div></div>
            <Button variant="primary" iconRight="arrowRight" onClick={() => go(top)}>Revisar campanha</Button>
          </div>
        </div>
      </div>
      {rest.length > 0 && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
          {rest.map((op) => (
            <li key={op.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5 sm:px-5">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-medium">{HEADLINE[op.objective]}</div>
                <div className="text-[12.5px] text-ink/55">{fmtInt(op.eligibleSize)} elegíveis · ≈ {fmtBRL(op.estimatedCost)} · até {fmtBRL(op.potentialRevenue.high, 0)} (estimativa)</div>
              </div>
              <Button size="sm" onClick={() => go(op)}>Preparar</Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11.5px] text-ink/45">Potencial estimado com taxas de conversão conservadoras de referência e o ticket médio do grupo. Não é receita confirmada.</p>
    </section>
  );
}

function Upcoming() {
  const { state, now } = useStore();
  const items = useMemo(() => {
    const end = addDays(now, 7);
    const camp = state.campaigns
      .filter((c) => ["agendada", "aguardando_aprovacao", "aguardando_meta"].includes(c.status) && c.scheduledAt && new Date(c.scheduledAt) < addDays(now, 14))
      .map((c) => ({ key: c.id, at: new Date(c.scheduledAt!), name: c.name, sub: c.status === "agendada" ? `${fmtInt(c.audienceSize)} clientes · agendada` : c.status === "aguardando_meta" ? "aguardando a Meta" : "aguarda sua aprovação", href: `#/campanhas/${c.id}`, attention: c.status === "aguardando_aprovacao" }));
    const auto = state.automations.filter((a) => a.enabled).flatMap((a) => occurrencesBetween(a, now, end).filter((o) => !state.campaigns.some((c) => c.automationId === a.id && c.occurrenceAt === o.toISOString())).map((o) => ({ key: a.id + o.toISOString(), at: o, name: a.name, sub: `${a.audienceName} · o agente prepara antes`, href: "#/automacoes", attention: false })));
    return [...camp, ...auto].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 5);
  }, [state.campaigns, state.automations, now]);
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between"><h2 className="text-[15px] font-semibold">Próximas campanhas</h2><a href="#/automacoes" className="text-[12.5px] text-ink/55 hover:text-ink">Calendário →</a></div>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
        {items.map((i) => {
          const p = localParts(i.at);
          return (
            <li key={i.key}>
              <a href={i.href} className="flex items-center gap-3 px-4 py-3 hover:bg-soft/50">
                <span className="w-12 shrink-0 rounded-lg bg-soft py-1 text-center text-[11px] font-semibold text-ink/70">{WEEKDAY_SHORT[p.weekday]}<span className="block text-[10.5px] font-normal text-ink/50">{String(p.day).padStart(2, "0")}/{String(p.m + 1).padStart(2, "0")}</span></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13.5px] font-medium">{i.name} <span className="font-normal text-ink/45">· {hhmm(p.hour, p.minute)}</span></span><span className={cx("block truncate text-[12px]", i.attention ? "font-medium text-warn" : "text-ink/50")}>{i.sub}</span></span>
                <Icon name="chevronRight" size={16} className="text-ink/30" />
              </a>
            </li>
          );
        })}
        {!items.length && <li className="px-4 py-5 text-[13px] text-ink/55">Nada programado. Crie uma campanha ou uma automação semanal.</li>}
      </ul>
    </div>
  );
}

function Activity() {
  const { state, now } = useStore();
  const items = state.audit.filter((a) => !/Instrução ao agente|Workspace de demonstração/.test(a.action)).slice(0, 6);
  return (
    <div>
      <h2 className="mb-3 text-[15px] font-semibold">Atividade recente</h2>
      <ul className="space-y-0 overflow-hidden rounded-2xl border border-line bg-card">
        {items.map((a, i) => (
          <li key={i} className="flex gap-3 border-b border-line px-4 py-3 last:border-0">
            <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", a.actor.startsWith("Agente") ? "bg-sage" : a.actor === "Sistema" ? "bg-ink/25" : "bg-brand")} />
            <div className="min-w-0 flex-1">
              <div className="text-[13px]"><span className="font-medium">{a.action}</span> <span className="text-ink/45">· {fmtRelative(a.at, now)}</span></div>
              {a.detail && <div className="truncate text-[12px] text-ink/50">{a.detail}</div>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Overview() {
  const { state, now, busy } = useStore();
  const { send } = useAgent();
  const ops = useOpportunities();
  const pending = state.campaigns.filter((c) => c.status === "aguardando_aprovacao");
  const prepared = pending.filter((c) => c.createdBy !== "usuario").length;
  const ask = (t: string, voice = false) => { send(t, { fresh: true, voice }); navigate("/agente"); };
  const summary =
    ops.length || prepared
      ? `Identifiquei ${ops.length} oportunidade${ops.length === 1 ? "" : "s"}${prepared ? ` e preparei ${prepared} campanha${prepared > 1 ? "s" : ""} para sua revisão` : ""}.`
      : "Está tudo em dia. Quer que eu prepare algo novo?";

  return (
    <div className="mx-auto max-w-[1120px]">
      <section className="relative overflow-hidden rounded-3xl border border-line bg-card px-5 pb-6 pt-6 sm:px-8 sm:pb-8 sm:pt-8">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl" aria-hidden="true">
          <AgentFlow className="absolute -right-28 -top-16 h-[360px] w-[640px] opacity-80 max-sm:-right-56 max-sm:opacity-50" />
        </div>
        <div className="relative max-w-[640px]">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-brand" data-testid="agent-status">
            <span className="anim-pulse h-2 w-2 rounded-full bg-[#5f9a6a]" /> Agente ativo · {state.rules.executionMode === "automatico" ? "Modo automático" : state.rules.executionMode === "manual" ? "Modo manual" : "Modo assistido"}
          </div>
          <h2 className="display mt-3 text-[28px] sm:text-[38px]">{greeting(now)}, {state.business.ownerName}.<br />Vamos vender mais hoje?</h2>
          <p className="mt-2 text-[15px] text-ink/60">{summary}</p>
          <div className="mt-6"><CommandBar onSubmit={ask} busy={busy} /></div>
          <div className="mt-3 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border border-line bg-paper/80 px-3 py-1.5 text-[12.5px] text-ink/70 hover:border-ink/25">{s}</button>)}
          </div>
        </div>
      </section>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Button variant="primary" size="lg" icon="plus" onClick={() => navigate("/campanhas/nova")}>Nova campanha</Button>
        <Button size="lg" icon="calendar" onClick={() => navigate("/automacoes")}>Calendário de campanhas</Button>
      </div>

      {(pending.length > 0 || state.rules.emergencyStop) && (
        <div className="mt-4 space-y-2">
          {state.rules.emergencyStop && <a href="#/configuracoes/envio" className="block rounded-xl bg-bad-soft px-4 py-3 text-[13.5px] text-bad">Parada de emergência ativa — nenhum envio acontece até você reativar.</a>}
          {pending.slice(0, 2).map((c) => (
            <a key={c.id} href={`#/campanhas/${c.id}`} className="flex items-center gap-3 rounded-xl border border-warn/25 bg-warn-soft/60 px-4 py-3 text-[13.5px] hover:border-warn/50">
              <Icon name="clock" size={17} className="text-warn" />
              <span className="min-w-0 flex-1"><b className="font-medium">{c.name}</b> aguarda sua aprovação · {c.scheduledAt ? formatDateTimePt(c.scheduledAt) : "sem data"} · {fmtInt(c.audienceSize)} clientes</span>
              <span className="shrink-0 text-ink/60">Revisar →</span>
            </a>
          ))}
          {pending.length > 2 && <a href="#/campanhas" className="block px-1 text-[12.5px] text-ink/55 hover:text-ink">+{pending.length - 2} aguardando aprovação</a>}
        </div>
      )}

      <Performance />
      <Recommendations ops={ops} />
      <Insights ops={ops} />

      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <Upcoming />
        <Activity />
      </div>
    </div>
  );
}
