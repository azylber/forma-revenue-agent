import { useMemo, useState } from "react";
import { assembleProposal } from "../../agent/orchestrator";
import { allowedActions, EDITABLE, STATUS_LABEL, type CampaignAction } from "../../domain/campaigns";
import { OBJECTIVE_LABEL } from "../../domain/catalog";
import { formatDateTimePt } from "../../domain/dates";
import { SYSTEM_SEGMENTS, describeRule } from "../../domain/segments";
import { renderMessage } from "../../domain/templates";
import type { CampaignObjective, CampaignStatus } from "../../domain/types";
import { addCampaignFromProposal, applyCampaignAction, duplicate, executeSimulatedSend, updateCampaign, workspaceContext } from "../../demo/state";
import { CampaignEditor } from "../campaign-editor";
import { Funnel } from "../charts";
import { navigate, useStore } from "../store";
import { ask, Badge, Button, Callout, Drawer, Empty, fmtBRL, fmtInt, fmtPct, PageHeader, Section, SimTag, Stat, StatusBadge, Tabs } from "../ui";
import { WhatsAppPreview } from "../whatsapp";

type Filter = "todas" | "atencao" | "agendadas" | "concluidas" | "outras";
const GROUP: Record<Filter, CampaignStatus[] | null> = {
  todas: null,
  atencao: ["rascunho", "aguardando_aprovacao", "aguardando_meta", "pausada"],
  agendadas: ["agendada", "em_andamento"],
  concluidas: ["concluida"],
  outras: ["falhou", "cancelada"],
};

export function CampaignsPage({ id }: { id?: string }) {
  const { state } = useStore();
  const [filter, setFilter] = useState<Filter>("todas");
  const [creating, setCreating] = useState(false);
  if (id) return <CampaignDetail id={id} />;
  const list = state.campaigns.filter((c) => !GROUP[filter] || GROUP[filter]!.includes(c.status));
  const count = (f: Filter) => state.campaigns.filter((c) => !GROUP[f] || GROUP[f]!.includes(c.status)).length;
  return (
    <div>
      <PageHeader eyebrow="Campanhas" title="Campanhas" subtitle="Tudo o que o agente propôs, o que você aprovou e os resultados de cada envio." actions={<Button variant="primary" onClick={() => setCreating(true)}>Nova campanha</Button>} />
      <Tabs
        value={filter}
        onChange={setFilter}
        tabs={[
          { id: "todas", label: `Todas · ${count("todas")}` },
          { id: "atencao", label: `Precisam de atenção · ${count("atencao")}` },
          { id: "agendadas", label: `Agendadas · ${count("agendadas")}` },
          { id: "concluidas", label: `Concluídas · ${count("concluidas")}` },
          { id: "outras", label: `Canceladas e falhas · ${count("outras")}` },
        ]}
      />
      {list.length === 0 ? (
        <Empty title="Nenhuma campanha aqui">Peça uma campanha ao agente ou prepare uma a partir das oportunidades da visão geral.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[13.5px]">
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-ink/50">
                <th className="py-2.5 pr-4 font-normal">Campanha</th>
                <th className="py-2.5 pr-4 font-normal">Status</th>
                <th className="py-2.5 pr-4 text-right font-normal">Público</th>
                <th className="py-2.5 pr-4 text-right font-normal">Resposta</th>
                <th className="py-2.5 pr-4 text-right font-normal">Receita atribuída</th>
                <th className="py-2.5 text-right font-normal">Custo est. / real</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => (
                <tr key={c.id} className="cursor-pointer border-b border-line hover:bg-soft/60" onClick={() => navigate(`/campanhas/${c.id}`)}>
                  <td className="py-3.5 pr-4">
                    <a href={`#/campanhas/${c.id}`} className="font-medium hover:underline">{c.name}</a>
                    <div className="text-[12px] text-ink/50">
                      {c.createdBy === "agente" ? "Proposta do agente" : c.createdBy === "automacao" ? "Automação" : "Manual"} · {c.scheduledAt ? formatDateTimePt(c.scheduledAt) : "sem data"}
                    </div>
                  </td>
                  <td className="py-3.5 pr-4"><StatusBadge status={c.status} /></td>
                  <td className="tnum py-3.5 pr-4 text-right">{fmtInt(c.audienceSize)}</td>
                  <td className="tnum py-3.5 pr-4 text-right">{c.metrics?.delivered ? fmtPct(c.metrics.responded / c.metrics.delivered) : "—"}</td>
                  <td className="tnum py-3.5 pr-4 text-right">{c.metrics ? <span className="inline-flex items-center gap-1.5">{fmtBRL(c.metrics.attributedRevenue, 0)} <SimTag /></span> : "—"}</td>
                  <td className="tnum py-3.5 text-right text-ink/70">{fmtBRL(c.estimatedCost)} / {c.actualCost !== undefined ? fmtBRL(c.actualCost) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NewCampaignDrawer open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function NewCampaignDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, stats, now, update, toast } = useStore();
  const [objective, setObjective] = useState<CampaignObjective | null>(null);
  const proposal = useMemo(() => {
    if (!objective) return null;
    const rule =
      objective === "reativacao" ? SYSTEM_SEGMENTS[0].rule
      : objective === "segunda_compra" ? SYSTEM_SEGMENTS[1].rule
      : objective === "vip" ? SYSTEM_SEGMENTS[2].rule
      : objective === "carrinho_abandonado" ? { match: "all" as const, conditions: [{ field: "tag" as const, op: "has" as const, value: "carrinho_aberto" }] }
      : { match: "all" as const, conditions: [{ field: "dias_sem_compra" as const, op: "lte" as const, value: 60 }] };
    return assembleProposal({ objective, rule, coupon: objective === "segunda_compra" ? "SEGUNDA10" : undefined, rationale: "Campanha criada manualmente." }, workspaceContext(state, stats, now));
  }, [objective, state, stats, now]);
  const close = () => { setObjective(null); onClose(); };
  return (
    <Drawer open={open} onClose={close} title="Nova campanha" wide>
      {!proposal ? (
        <div>
          <p className="mb-4 text-[14px] text-ink/65">Qual é o objetivo?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(OBJECTIVE_LABEL) as CampaignObjective[]).map((o) => (
              <button key={o} onClick={() => setObjective(o)} className="rounded-lg border border-line bg-card px-4 py-3.5 text-left text-[14px] hover:border-ink/30">{OBJECTIVE_LABEL[o]}</button>
            ))}
          </div>
        </div>
      ) : (
        <CampaignEditor
          initial={proposal}
          compact
          approveLabel="Enviar para aprovação"
          onApprove={(r) => {
            let id = "";
            update((s, t) => { const res = addCampaignFromProposal(s, r.proposal, "usuario", t, r.excluded, r.name); id = res.id; return res.state; });
            toast("Campanha criada · aguardando aprovação");
            close();
            setTimeout(() => navigate(`/campanhas/${id}`), 200);
          }}
          onDraft={(r) => {
            update((s, t) => { const res = addCampaignFromProposal(s, r.proposal, "usuario", t, r.excluded, r.name); return updateCampaign(res.state, res.id, { status: "rascunho" }); });
            toast("Rascunho salvo");
            close();
          }}
        />
      )}
    </Drawer>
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
  const preview = renderMessage(c.messageBody, c.variables, sample, stats.get(sample.id), { businessName: state.business.name, coupon: c.coupon, products: state.products, deliveryDay: "na segunda-feira" });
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
      <a href="#/campanhas" className="mb-6 inline-block text-[13px] text-ink/55 hover:text-ink">← Campanhas</a>
      <PageHeader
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
            <Button variant="ghost" onClick={() => { update((s, t) => duplicate(s, c.id, t)); toast("Campanha duplicada como rascunho"); navigate("/campanhas"); }}>Duplicar</Button>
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
          <div className="grid gap-10 lg:grid-cols-2">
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

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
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
          <WhatsAppPreview business={state.business.name} text={preview} template={tpl} />
        </div>
      </div>

      <Drawer open={editing} onClose={() => setEditing(false)} title="Editar campanha" wide>
        {editing && (
          <CampaignEditor
            compact
            approveLabel="Salvar alterações"
            initial={{ ...assembleProposal({ objective: c.objective, rule: c.segment, coupon: c.coupon, scheduledAt: c.scheduledAt ? new Date(c.scheduledAt) : undefined, manuallyExcluded: new Set(c.excludedCustomerIds), messageOverride: { body: c.messageBody, variables: c.variables } }, workspaceContext(state, stats, now)), excludedIds: c.excludedCustomerIds, nameOverride: c.name }}
            onApprove={(r) => {
              update((s, t) => {
                let st = updateCampaign(s, c.id, { name: r.name, segment: r.proposal.rule, messageBody: r.proposal.messageBody, variables: r.proposal.variables, coupon: r.proposal.coupon, scheduledAt: r.proposal.scheduledAt, excludedCustomerIds: r.excluded, estimatedCost: r.proposal.estimatedCost, audienceSize: r.proposal.eligibleIds.length });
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
