import { useState } from "react";
import { assembleProposal } from "../../agent/orchestrator";
import { allowedActions, EDITABLE, STATUS_LABEL, type CampaignAction } from "../../domain/campaigns";
import { OBJECTIVE_LABEL } from "../../domain/catalog";
import { formatDateTimePt } from "../../domain/dates";
import { describeRule } from "../../domain/segments";
import { renderMessage } from "../../domain/templates";
import type { CampaignStatus } from "../../domain/types";
import { applyCampaignAction, executeSimulatedSend, updateCampaign, workspaceContext } from "../../demo/state";
import { CampaignEditor } from "../campaign-editor";
import { Funnel } from "../charts";
import { navigate, useStore } from "../store";
import { ask, Badge, Button, Callout, Drawer, Empty, fmtBRL, fmtInt, fmtPct, Menu, PageHeader, Section, SimTag, Stat, StatusBadge, Tabs } from "../ui";
import { WhatsAppPreview } from "../whatsapp";

type Filter = "atencao" | "agendadas" | "enviadas" | "todas";
const GROUP: Record<Filter, CampaignStatus[] | null> = {
  atencao: ["rascunho", "aguardando_aprovacao", "aguardando_meta", "pausada", "falhou"],
  agendadas: ["agendada", "em_andamento"],
  enviadas: ["concluida"],
  todas: null,
};
const ORIGIN: Record<string, string> = { agente: "Agente", automacao: "Automação", usuario: "Você" };

export function CampaignsPage({ id }: { id?: string }) {
  const { state, update, toast } = useStore();
  const attention = state.campaigns.filter((c) => GROUP.atencao!.includes(c.status)).length;
  const [filter, setFilter] = useState<Filter>(attention ? "atencao" : "todas");
  if (id) return <CampaignDetail id={id} />;
  const list = state.campaigns
    .filter((c) => !GROUP[filter] || GROUP[filter]!.includes(c.status))
    .sort((a, b) => (filter === "enviadas" || filter === "todas" ? (b.scheduledAt ?? b.createdAt).localeCompare(a.scheduledAt ?? a.createdAt) : (a.scheduledAt ?? "9").localeCompare(b.scheduledAt ?? "9")));
  const count = (f: Filter) => state.campaigns.filter((c) => !GROUP[f] || GROUP[f]!.includes(c.status)).length;
  return (
    <div className="mx-auto max-w-[1080px]">
      <PageHeader subtitle="Tudo o que você e o agente prepararam, o que está agendado e os resultados." actions={<><Button icon="calendar" onClick={() => navigate("/automacoes")}>Calendário</Button><Button variant="primary" icon="plus" onClick={() => navigate("/campanhas/nova")}>Nova campanha</Button></>} />
      <Tabs
        value={filter}
        onChange={setFilter}
        tabs={[
          { id: "atencao", label: `Precisam de atenção · ${count("atencao")}` },
          { id: "agendadas", label: `Agendadas · ${count("agendadas")}` },
          { id: "enviadas", label: `Enviadas · ${count("enviadas")}` },
          { id: "todas", label: `Todas · ${count("todas")}` },
        ]}
      />
      {list.length === 0 ? (
        <Empty title="Nenhuma campanha aqui">Crie uma campanha ou peça uma ao agente.</Empty>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card" data-testid="campaign-list">
          {list.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3.5 hover:bg-soft/40 sm:px-5">
              <a href={`#/campanhas/${c.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><span className="truncate text-[14.5px] font-medium">{c.name}</span><StatusBadge status={c.status} /></div>
                <div className="mt-0.5 text-[12.5px] text-ink/50">
                  {ORIGIN[c.createdBy]} · {c.scheduledAt ? formatDateTimePt(c.scheduledAt) : "sem data"} · {fmtInt(c.audienceSize)} clientes
                </div>
              </a>
              <div className="hidden shrink-0 text-right sm:block">
                {c.metrics ? (
                  <>
                    <div className="tnum text-[14px] font-medium">{fmtBRL(c.metrics.attributedRevenue, 0)}</div>
                    <div className="flex items-center justify-end gap-1 text-[11.5px] text-ink/50">receita <SimTag /></div>
                  </>
                ) : (
                  <>
                    <div className="tnum text-[14px] font-medium">≈ {fmtBRL(c.estimatedCost)}</div>
                    <div className="text-[11.5px] text-ink/50">custo estimado</div>
                  </>
                )}
              </div>
              <Menu
                items={[
                  { label: "Abrir", icon: "arrowRight", onClick: () => navigate(`/campanhas/${c.id}`) },
                  { label: "Duplicar", icon: "copy", onClick: () => navigate(`/campanhas/nova?duplicar=${c.id}`) },
                  ...(c.status === "agendada" ? [{ label: "Pausar", icon: "pause" as const, onClick: () => { update((s, t) => applyCampaignAction(s, c.id, "pausar", t)); toast("Campanha pausada"); } }] : []),
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const ACTION_LABEL: Partial<Record<CampaignAction, string>> = {
  enviar_para_aprovacao: "Enviar para aprovação", aprovar: "Aprovar", rejeitar: "Rejeitar", pausar: "Pausar", retomar: "Retomar", cancelar: "Cancelar campanha",
};

function CampaignDetail({ id }: { id: string }) {
  const { state, stats, now, update, toast } = useStore();
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState<number | null>(null);
  const c = state.campaigns.find((x) => x.id === id);
  if (!c) return <Empty title="Campanha não encontrada"><a href="#/campanhas" className="underline">Voltar para campanhas</a></Empty>;
  const tpl = state.templates.find((t) => t.id === c.templateId);
  const actions = allowedActions(c.status).filter((a) => ACTION_LABEL[a]);
  const sample = state.customers.find((x) => x.consent === "opt_in")!;
  const preview = renderMessage(c.messageBody, c.variables, sample, stats.get(sample.id), { businessName: state.business.name, coupon: c.coupon, discountPercent: c.discountPercent, products: state.products, deliveryDay: "na segunda-feira" });
  const m = c.metrics;

  const act = (a: CampaignAction) => {
    try {
      update((s, t) => applyCampaignAction(s, c.id, a, t));
      const msg: Partial<Record<CampaignAction, string>> = {
        aprovar: tpl?.status === "aprovado" ? "Campanha aprovada e agendada" : "Aprovada · modelo enviado à Meta (simulado)",
        meta_aprovou: "Modelo aprovado pela Meta (simulado) · campanha agendada",
        meta_rejeitou: "Modelo rejeitado pela Meta (simulado) · volte e ajuste o texto",
        pausar: "Campanha pausada", retomar: "Campanha retomada", cancelar: "Campanha cancelada", rejeitar: "Campanha rejeitada", enviar_para_aprovacao: "Enviada para aprovação",
      };
      toast(msg[a] ?? "Feito");
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const simulate = () => {
    if (state.rules.emergencyStop) return toast("Parada de emergência ativa");
    setSending(0);
    update((s, t) => updateCampaign(s, c.id, { status: "em_andamento", history: [...c.history, { at: t.toISOString(), status: "em_andamento", note: "Envio simulado iniciado" }] }));
    let p = 0;
    const tick = setInterval(() => {
      p += 0.08 + Math.random() * 0.08;
      if (p >= 1) {
        clearInterval(tick);
        setSending(null);
        update((s, t) => executeSimulatedSend({ ...s, campaigns: s.campaigns.map((x) => (x.id === c.id ? { ...x, history: x.history.slice(0, -1) } : x)) }, c.id, t));
        toast("Envio simulado concluído — nenhuma mensagem real foi enviada");
      } else setSending(p);
    }, 180);
  };

  return (
    <div>
      <PageHeader
        back="#/campanhas"
        eyebrow={`${OBJECTIVE_LABEL[c.objective]} · ${c.createdBy === "agente" ? "proposta do agente" : c.createdBy === "automacao" ? "preparada pela automação" : "criada manualmente"}`}
        title={c.name}
        subtitle={<span className="inline-flex flex-wrap items-center gap-2"><StatusBadge status={c.status} /> {c.scheduledAt && <span className="text-[13.5px]">Envio: {formatDateTimePt(c.scheduledAt)}</span>} {c.simulated && <SimTag />}</span>}
        actions={
          <>
            {c.status === "aguardando_meta" && (
              <>
                <Button variant="primary" onClick={() => act("meta_aprovou")}>Simular aprovação da Meta</Button>
                <Button variant="ghost" onClick={() => act("meta_rejeitou")}>Simular rejeição</Button>
              </>
            )}
            {c.status === "agendada" && <Button variant="primary" onClick={simulate} disabled={sending !== null}>Simular envio agora</Button>}
            {EDITABLE.includes(c.status) && <Button onClick={() => setEditing(true)}>Editar</Button>}
            {actions.map((a) => (
              <Button key={a} variant={a === "aprovar" ? "primary" : a === "cancelar" ? "ghost" : "secondary"} onClick={async () => (a !== "cancelar" || (await ask("Cancelar esta campanha?", "Cancelar campanha"))) && act(a)}>
                {ACTION_LABEL[a]}
              </Button>
            ))}
            <Button variant="ghost" icon="copy" onClick={() => navigate(`/campanhas/nova?duplicar=${c.id}`)}>Duplicar</Button>
          </>
        }
      />

      {sending !== null && (
        <div className="mb-8 rounded-lg border border-line bg-card px-5 py-4">
          <div className="mb-2 flex justify-between text-[13px]"><span>Enviando (simulação)…</span><span className="tnum">{Math.round(sending * c.audienceSize)} / {c.audienceSize}</span></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink/8"><div className="h-full bg-ink transition-[width] duration-200" style={{ width: `${sending * 100}%` }} /></div>
          <p className="mt-2 text-[12px] text-ink/50">Respeitando o limite de envio por segundo. Cada cliente tem uma chave de idempotência: reiniciar o envio nunca duplica mensagens.</p>
        </div>
      )}
      {c.status === "aguardando_meta" && <div className="mb-6"><Callout tone="warn">O texto desta campanha é um modelo novo. No modo real, ele foi enviado à Meta para aprovação e o envio só acontece depois que a Meta aprovar.</Callout></div>}
      {c.status === "aguardando_aprovacao" && <div className="mb-6"><Callout>Revise o público e a mensagem. Só proprietários e administradores podem aprovar.</Callout></div>}

      {m && (
        <Section title="Resultados" aside={<SimTag />}>
          <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-4">
            <Stat label="Receita atribuída" value={fmtBRL(m.attributedRevenue, 0)} hint={`${fmtInt(m.conversions)} pedidos em até 7 dias`} tone="good" />
            <Stat label="Taxa de resposta" value={m.delivered ? fmtPct(m.responded / m.delivered) : "—"} hint={`${fmtInt(m.responded)} respostas`} />
            <Stat label="Opt-outs" value={fmtInt(m.optOuts)} hint="adicionados à supressão" />
            <Stat label="Custo real × estimado" value={fmtBRL(c.actualCost ?? 0)} hint={`estimado ${fmtBRL(c.estimatedCost)}${c.actualCost !== undefined && c.estimatedCost ? ` · ${fmtPct((c.actualCost) / c.estimatedCost, 0)}` : ""}`} />
          </div>
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
            <Funnel steps={[{ label: "Enviadas", value: m.sent }, { label: "Entregues", value: m.delivered }, { label: "Lidas", value: m.read }, { label: "Responderam", value: m.responded }, { label: "Compraram", value: m.conversions }]} />
            <div className="text-[13px] text-ink/65">
              <div className="flex justify-between border-b border-line py-2"><span>Falhas de entrega</span><span className="tnum">{fmtInt(m.failed)}</span></div>
              {Object.entries(failureReasons(state.deliveries.filter((d) => d.campaignId === c.id))).map(([r, n]) => (
                <div key={r} className="flex justify-between border-b border-line py-2 pl-3 text-ink/50"><span>{r}</span><span className="tnum">{n}</span></div>
              ))}
              <p className="mt-3 text-[12px] text-ink/45">Receita atribuída: pedidos feitos até 7 dias depois de receber a mensagem (último contato). Pedidos fora dessa janela não entram.</p>
            </div>
          </div>
        </Section>
      )}

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <Section title="Detalhes">
            <dl className="grid grid-cols-[140px_1fr] gap-y-3 text-[13.5px]">
              <dt className="text-ink/50">Público</dt><dd>{describeRule(c.segment) || "—"}<div className="text-[12px] text-ink/50">{fmtInt(c.audienceSize)} clientes · {c.excludedCustomerIds.length} removidos manualmente</div></dd>
              <dt className="text-ink/50">Modelo</dt><dd className="flex flex-wrap items-center gap-2">{tpl?.name ?? "—"} {tpl && <Badge tone={tpl.status === "aprovado" ? "good" : tpl.status === "rejeitado" ? "bad" : "warn"}>{tpl.status === "aprovado" ? "Aprovado pela Meta" : tpl.status === "pendente" ? "Em análise na Meta" : tpl.status === "rejeitado" ? "Rejeitado" : "Ainda não enviado"}</Badge>}</dd>
              <dt className="text-ink/50">Cupom</dt><dd>{c.coupon ?? "—"}</dd>
              <dt className="text-ink/50">Custo estimado</dt><dd className="tnum">{fmtBRL(c.estimatedCost)}</dd>
            </dl>
          </Section>
          <Section title="Histórico">
            <ol className="space-y-3">
              {[...c.history].reverse().map((h, i) => (
                <li key={i} className="flex gap-3 text-[13px]">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink/40" />
                  <div><span className="font-medium">{STATUS_LABEL[h.status]}</span> <span className="text-ink/50">· {formatDateTimePt(h.at)}</span>{h.note && <div className="text-ink/55">{h.note}</div>}</div>
                </li>
              ))}
            </ol>
          </Section>
        </div>
        <div>
          <div className="mb-3 text-[12.5px] text-ink/55">Prévia</div>
          <WhatsAppPreview business={state.business.name} text={preview} template={tpl} media={c.media} />
        </div>
      </div>

      <Drawer open={editing} onClose={() => setEditing(false)} title="Editar campanha" wide>
        {editing && (
          <CampaignEditor
            compact
            approveLabel="Salvar alterações"
            initial={{ ...assembleProposal({ objective: c.objective, rule: c.segment, coupon: c.coupon, scheduledAt: c.scheduledAt ? new Date(c.scheduledAt) : undefined, manuallyExcluded: new Set(c.excludedCustomerIds), messageOverride: { body: c.messageBody, variables: c.variables }, templateId: c.templateId, discountPercent: c.discountPercent }, workspaceContext(state, stats, now)), excludedIds: c.excludedCustomerIds, nameOverride: c.name }}
            onApprove={(r) => {
              update((s, t) => {
                let st = updateCampaign(s, c.id, { name: r.name, segment: r.proposal.rule, messageBody: r.proposal.messageBody, variables: r.proposal.variables, coupon: r.proposal.coupon, discountPercent: r.proposal.discountPercent, scheduledAt: r.proposal.scheduledAt, excludedCustomerIds: r.excluded, estimatedCost: r.proposal.estimatedCost, audienceSize: r.proposal.eligibleIds.length });
                if (r.proposal.requiresNewTemplate) {
                  const t2 = { ...r.proposal.template, id: `tpl_${c.id}_${t.getTime()}`, name: `${r.proposal.template.name.replace(/_v\d+$/, "")}_${c.id.slice(4)}`, status: "nao_enviado" as const, body: r.proposal.messageBody, variables: r.proposal.variables };
                  st = updateCampaign({ ...st, templates: [...st.templates, t2] }, c.id, { templateId: t2.id });
                } else st = updateCampaign(st, c.id, { templateId: r.proposal.template.id });
                return c.status === "aguardando_aprovacao" ? st : applyCampaignAction(st, c.id, "enviar_para_aprovacao", t);
              });
              setEditing(false);
              toast("Alterações salvas · aguardando aprovação");
            }}
          />
        )}
      </Drawer>
    </div>
  );
}

function failureReasons(ds: { status: string; failureReason?: string }[]) {
  const out: Record<string, number> = {};
  for (const d of ds) if (d.status === "falhou" && d.failureReason) out[d.failureReason] = (out[d.failureReason] ?? 0) + 1;
  return out;
}
