import { useMemo } from "react";
import { assembleProposal } from "../../agent/orchestrator";
import { localParts } from "../../domain/dates";
import { findOpportunities, type Opportunity } from "../../domain/opportunities";
import { dashboardMetrics, workspaceContext, type ChatEntry } from "../../demo/state";
import { RevenueChart } from "../charts";
import { navigate, useStore } from "../store";
import { Badge, Button, fmtBRL, fmtInt, fmtPct, PageHeader, Section, SimTag, Stat, StatusBadge } from "../ui";

export function greeting(now: Date) {
  const h = localParts(now).hour;
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export function usePrepareCampaign() {
  const { state, stats, now, update, toast } = useStore();
  return (op: Opportunity) => {
    const pr = assembleProposal({ objective: op.objective, rule: op.rule, coupon: op.objective === "segunda_compra" ? "SEGUNDA10" : undefined, rationale: op.why }, workspaceContext(state, stats, now));
    const entry: ChatEntry = { id: `chat_${Date.now()}`, role: "agent", at: new Date().toISOString(), text: `Preparei uma campanha para esta oportunidade: ${op.title.toLowerCase()}. Revise o público e a mensagem antes de aprovar.`, proposal: pr };
    update((s) => ({ ...s, chat: [...s.chat, { id: `chat_u_${Date.now()}`, role: "user", at: new Date().toISOString(), text: `Preparar campanha: ${op.title}` }, entry] }));
    toast("Proposta pronta para revisão");
    navigate("/agente");
  };
}

export function OpportunityList({ ops, compact }: { ops: Opportunity[]; compact?: boolean }) {
  const prepare = usePrepareCampaign();
  return (
    <ol className="divide-y divide-line border-b border-line">
      {ops.map((op, i) => (
        <li key={op.id} className="anim-rise grid gap-4 py-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center" style={{ animationDelay: `${i * 60}ms` }}>
          <div className="min-w-0">
            <div className="flex items-start gap-3">
              <span className="tnum mt-1 font-mono text-[11px] text-ink/35">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h3 className={compact ? "text-[15px] font-medium" : "display text-[20px] sm:text-[22px]"}>{op.title}</h3>
                {!compact && <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-ink/60">{op.why}</p>}
                <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink/55">
                  <span><b className="tnum font-medium text-ink">{fmtInt(op.eligibleSize)}</b> podem receber</span>
                  <span>{fmtInt(op.excludedSize)} excluídos (consentimento ou frequência)</span>
                  <span>custo até <b className="tnum font-medium text-ink">{fmtBRL(op.estimatedCost)}</b></span>
                  <span title="Estimativa com taxas de conversão conservadoras × ticket médio do grupo. Não é receita confirmada.">
                    potencial estimado <b className="tnum font-medium text-ink">{fmtBRL(op.potentialRevenue.low, 0)}–{fmtBRL(op.potentialRevenue.high, 0)}</b>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="pl-7 md:pl-0">
            <Button variant={i === 0 ? "primary" : "secondary"} onClick={() => prepare(op)}>Preparar campanha</Button>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Overview() {
  const { state, stats, now } = useStore();
  const ops = useMemo(
    () => findOpportunities(state.customers, stats, state.products, { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: state.deliveries, now }),
    [state.customers, stats, state.products, state.rules, state.suppressed, state.deliveries, now],
  );
  const m = useMemo(() => dashboardMetrics(state, now), [state, now]);
  const recent = state.campaigns.slice(0, 6);
  const pending = state.campaigns.filter((c) => c.status === "aguardando_aprovacao");

  return (
    <div>
      <PageHeader
        eyebrow={`${state.business.name} · agente em modo ${state.rules.executionMode}`}
        title={`${greeting(now)}, Adriano.`}
        subtitle={<>Analisei {fmtInt(state.customers.length)} clientes e {fmtInt(state.orders.length)} pedidos. Encontrei {ops.length} oportunidades de venda para esta semana.</>}
        actions={<Button variant="primary" onClick={() => navigate("/agente")}>Falar com o agente</Button>}
      />

      {state.rules.emergencyStop && (
        <div className="mb-8 rounded-md bg-bad-soft px-4 py-3 text-[13.5px] text-bad">Parada de emergência ativa — nenhum envio acontece até você reativar em Configurações.</div>
      )}
      {pending.length > 0 && (
        <a href="#/campanhas" className="mb-8 flex items-center justify-between rounded-md border border-line bg-card px-4 py-3 text-[13.5px] hover:border-ink/25">
          <span><b className="font-medium">{pending.length} campanha{pending.length > 1 ? "s" : ""}</b> aguardando sua aprovação</span>
          <span className="text-ink/50">Revisar →</span>
        </a>
      )}

      <Section title="Oportunidades identificadas pelo agente" aside="Atualizado agora · públicos calculados a partir dos seus dados" id="oportunidades">
        <OpportunityList ops={ops} />
        <p className="mt-3 text-[12px] text-ink/45">Potencial estimado usa taxas de conversão conservadoras de referência e o ticket médio de cada grupo. Não é receita confirmada.</p>
      </Section>

      <Section title="Resultados das campanhas" aside={<span className="inline-flex items-center gap-1.5">Últimos 90 dias <SimTag /></span>}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-3 xl:grid-cols-6">
          <Stat label="Receita atribuída" value={fmtBRL(m.attributedRevenue, 0)} hint="pedidos até 7 dias após a mensagem" tone="good" />
          <Stat label="Clientes reativados" value={fmtInt(m.reactivated)} hint="voltaram a comprar após reativação" />
          <Stat label="Mensagens entregues" value={fmtInt(m.delivered)} hint={`de ${fmtInt(m.sent)} enviadas`} />
          <Stat label="Taxa de resposta" value={fmtPct(m.responseRate)} hint={`${fmtInt(m.responded)} respostas`} />
          <Stat label="Conversão" value={fmtPct(m.conversionRate)} hint={`${fmtInt(m.conversions)} pedidos atribuídos`} />
          <Stat label="Custo de envio" value={fmtBRL(m.actualCost)} hint={`estimado ${fmtBRL(m.estimatedCost)}`} />
        </div>
      </Section>

      <div className="grid gap-x-12 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Section title="Receita por semana" aside={<SimTag />}>
          <RevenueChart weeks={m.weeks} />
        </Section>
        <Section title="Campanhas recentes" aside={<a href="#/campanhas" className="hover:text-ink">Ver todas →</a>}>
          <ul className="divide-y divide-line">
            {recent.map((c) => (
              <li key={c.id}>
                <a href={`#/campanhas/${c.id}`} className="flex items-center justify-between gap-3 py-3 hover:bg-soft/60">
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-medium">{c.name}</div>
                    <div className="text-[12px] text-ink/50">
                      {c.metrics ? <>{fmtInt(c.metrics.delivered)} entregues · {fmtInt(c.metrics.conversions)} pedidos · {fmtBRL(c.metrics.attributedRevenue, 0)}</> : <>{fmtInt(c.audienceSize)} clientes · {fmtBRL(c.estimatedCost)} estimado</>}
                    </div>
                  </div>
                  <StatusBadge status={c.status} />
                </a>
              </li>
            ))}
            {!recent.length && <li className="py-6 text-[13px] text-ink/50">Nenhuma campanha ainda.</li>}
          </ul>
          {state.campaigns.some((c) => c.createdBy === "automacao") && <Badge tone="outline" className="mt-3">Inclui campanhas preparadas pela automação</Badge>}
        </Section>
      </div>
    </div>
  );
}
