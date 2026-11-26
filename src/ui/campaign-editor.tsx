import { useMemo, useState } from "react";
import { assembleProposal, type CampaignProposal } from "../agent/orchestrator";
import { fromNamed, OBJECTIVE_LABEL, toNamed } from "../domain/catalog";
import { RATE_CARD_NOTE } from "../domain/costs";
import { fromLocal, localParts, WEEKDAYS_PT } from "../domain/dates";
import { formatPhone } from "../domain/phone";
import { evaluateSegment } from "../domain/segments";
import { LIFECYCLE_LABEL } from "../domain/stats";
import { renderMessage, VARIABLE_LABEL } from "../domain/templates";
import type { TemplateVariable } from "../domain/types";
import { workspaceContext } from "../demo/state";
import { toLocalInput } from "./review";
import { RuleEditor } from "./rule-editor";
import { useStore } from "./store";
import { Badge, Button, Callout, cx, Drawer, fmtBRL, fmtInt, inputCls } from "./ui";
import { WhatsAppPreview } from "./whatsapp";

const VARS: TemplateVariable[] = ["primeiro_nome", "prato_favorito", "cupom", "desconto", "dia_entrega", "nome_negocio"];

export interface EditorResult { proposal: CampaignProposal; excluded: string[]; name: string }

export function CampaignEditor({ initial, onApprove, onDraft, onReject, approveLabel = "Aprovar e agendar", compact }: {
  initial: CampaignProposal & { excludedIds?: string[]; nameOverride?: string };
  onApprove?: (r: EditorResult) => void;
  onDraft?: (r: EditorResult) => void;
  onReject?: () => void;
  approveLabel?: string;
  compact?: boolean;
}) {
  const { state, stats, now } = useStore();
  const [rule, setRule] = useState(initial.rule);
  const [text, setText] = useState(() => toNamed(initial.messageBody, initial.variables));
  const [coupon, setCoupon] = useState(initial.coupon ?? "");
  const [discount, setDiscount] = useState(initial.discountPercent ?? 10);
  const [when, setWhen] = useState(() => toLocalInput(initial.scheduledAt));
  const [excluded, setExcluded] = useState<Set<string>>(new Set(initial.excludedIds ?? []));
  const [name, setName] = useState(initial.nameOverride ?? initial.name);
  const [sample, setSample] = useState(0);
  const [showAudience, setShowAudience] = useState(false);

  const named = useMemo(() => fromNamed(text), [text]);
  const proposal = useMemo(() => {
    const [d, t] = when.split("T");
    const [y, m, day] = d.split("-").map(Number);
    const [hh, mm] = (t ?? "11:00").split(":").map(Number);
    const at = fromLocal(y, m - 1, day, hh, mm);
    return assembleProposal(
      {
        objective: initial.objective, rule, coupon: coupon.trim().toUpperCase() || undefined, scheduledAt: at, manuallyExcluded: excluded,
        messageOverride: { body: named.body, variables: named.variables }, rationale: initial.rationale, templateId: initial.template.id,
        discountPercent: named.variables.includes("desconto") ? discount : undefined,
      },
      workspaceContext(state, stats, now),
    );
  }, [rule, coupon, discount, when, excluded, named, state, stats, now, initial.objective, initial.rationale, initial.template.id]);

  const eligible = proposal.eligibleIds;
  const sampleCustomer = state.customers.find((c) => c.id === eligible[sample % Math.max(1, eligible.length)]);
  const preview = sampleCustomer
    ? renderMessage(proposal.messageBody, proposal.variables, sampleCustomer, stats.get(sampleCustomer.id), { businessName: state.business.name, coupon: proposal.coupon, discountPercent: proposal.discountPercent, products: state.products, deliveryDay: "na segunda-feira" })
    : proposal.messageBody;
  const sched = localParts(new Date(proposal.scheduledAt));
  const scheduledChanged = toLocalInput(proposal.scheduledAt) !== when;
  const blocking = proposal.warnings.filter((w) => /vazia|1\.024|sequência|precisa de um campo/.test(w));
  const canApprove = eligible.length > 0 && proposal.budget.ok && !state.rules.emergencyStop && !blocking.length && named.unknown.length === 0;
  const result = (): EditorResult => ({ proposal, excluded: [...excluded], name });
  const insertVar = (v: TemplateVariable) => setText((t) => `${t}${t.endsWith(" ") || !t ? "" : " "}{{${v}}}`);

  return (
    <div className={cx("grid gap-8", !compact && "lg:grid-cols-[minmax(0,1fr)_340px]")}>
      <div className="min-w-0 space-y-7">
        <div>
          <div className="eyebrow mb-1.5">{OBJECTIVE_LABEL[initial.objective]}</div>
          <input className="display w-full bg-transparent text-[22px] outline-none" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nome da campanha" />
          <p className="mt-1 text-[13.5px] text-ink/60">{proposal.rationale}</p>
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-[13px] font-semibold">Público</h3>
            <button className="text-[12.5px] text-ink/60 underline-offset-2 hover:underline" onClick={() => setShowAudience(true)}>Ver e ajustar clientes</button>
          </div>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1">
            <div><span className="tnum display text-[32px]">{fmtInt(eligible.length)}</span> <span className="text-[13px] text-ink/60">clientes receberão</span></div>
            <div className="text-[13px] text-ink/50">de {fmtInt(proposal.audienceSize)} no segmento</div>
          </div>
          <RuleEditor rule={rule} onChange={setRule} />
          {proposal.excluded.length > 0 && (
            <div className="mt-3 rounded-md border border-line px-3.5 py-2.5">
              <div className="mb-1 text-[12.5px] font-medium text-ink/70">Excluídos automaticamente</div>
              <ul className="grid gap-x-6 gap-y-0.5 text-[12.5px] text-ink/60 sm:grid-cols-2">
                {proposal.excluded.map((e) => (
                  <li key={e.code} className="flex justify-between gap-3"><span>{e.label}</span><span className="tnum">{fmtInt(e.count)}</span></li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[13px] font-semibold">Mensagem</h3>
            {proposal.requiresNewTemplate ? (
              <Badge tone="warn">Novo modelo · requer aprovação da Meta</Badge>
            ) : (
              <Badge tone="good">Modelo aprovado · {proposal.template.name}</Badge>
            )}
          </div>
          <textarea className={inputCls + " !h-36 resize-y py-2.5 leading-relaxed"} value={text} onChange={(e) => setText(e.target.value)} aria-label="Texto da mensagem" />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-[12px] text-ink/50">Personalizar:</span>
            {VARS.map((v) => (
              <button key={v} className="rounded-full border border-line px-2 py-0.5 text-[12px] text-ink/70 hover:border-ink/30" onClick={() => insertVar(v)}>{VARIABLE_LABEL[v]}</button>
            ))}
            {text !== toNamed(proposal.template.body, proposal.template.variables) && (
              <button className="ml-auto text-[12px] text-ink/50 underline" onClick={() => setText(toNamed(proposal.template.body, proposal.template.variables))}>Voltar ao modelo aprovado</button>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            {named.variables.includes("desconto") && (
              <label className="flex items-center gap-2">
                <span className="text-[12.5px] text-ink/60">Desconto</span>
                <input type="number" min={5} max={30} className={inputCls + " !h-8 !w-20"} value={discount} onChange={(e) => setDiscount(Math.max(5, Math.min(30, Number(e.target.value) || 5)))} aria-label="Desconto (%)" />
                <span className="text-[12.5px] text-ink/60">%</span>
              </label>
            )}
            {named.variables.includes("cupom") && (
              <label className="flex items-center gap-2">
                <span className="text-[12.5px] text-ink/60">Cupom</span>
                <input className={inputCls + " !h-8 !w-40 uppercase"} value={coupon} onChange={(e) => setCoupon(e.target.value.replace(/[^a-z0-9]/gi, "").slice(0, 15))} aria-label="Cupom" />
              </label>
            )}
          </div>
          {named.unknown.length > 0 && <div className="mt-2"><Callout tone="bad">Variável desconhecida: {named.unknown.map((u) => `{{${u}}}`).join(", ")}</Callout></div>}
        </div>

        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[13px] font-semibold">Envio</h3>
            <input type="datetime-local" className={inputCls} value={when} onChange={(e) => e.target.value && setWhen(e.target.value)} aria-label="Data e hora do envio" />
            <p className="mt-1.5 text-[12.5px] text-ink/55">
              {scheduledChanged ? "Ajustado para respeitar o horário de silêncio: " : ""}
              {WEEKDAYS_PT[sched.weekday]}, {String(sched.day).padStart(2, "0")}/{String(sched.m + 1).padStart(2, "0")} às {String(sched.hour).padStart(2, "0")}:{String(sched.minute).padStart(2, "0")}
            </p>
          </div>
          <div>
            <h3 className="mb-2 text-[13px] font-semibold">Custo estimado</h3>
            <div className="tnum display text-[26px]">{fmtBRL(proposal.estimatedCost)}</div>
            <p className="mt-1 text-[12px] text-ink/50" title={RATE_CARD_NOTE}>Teto: Meta cobra só mensagens entregues · pago na conta da {state.business.name}</p>
          </div>
        </div>

        {(proposal.warnings.length > 0 || !proposal.budget.ok) && (
          <div className="space-y-1.5">
            {proposal.budget.problems.map((p) => <Callout key={p} tone="bad">{p}</Callout>)}
            {proposal.warnings.map((w) => <Callout key={w} tone={/emergência/.test(w) ? "bad" : "warn"}>{w}</Callout>)}
          </div>
        )}

        {(onApprove || onDraft || onReject) && (
          <div className="flex flex-wrap gap-2 border-t border-line pt-5">
            {onApprove && (
              <Button variant="primary" disabled={!canApprove} onClick={() => onApprove(result())}>
                {proposal.requiresNewTemplate ? "Aprovar e enviar modelo à Meta" : approveLabel}
              </Button>
            )}
            {onDraft && <Button onClick={() => onDraft(result())}>Salvar rascunho</Button>}
            {onReject && <Button variant="ghost" onClick={onReject}>Rejeitar</Button>}
            {!canApprove && eligible.length === 0 && <span className="self-center text-[12.5px] text-ink/50">Nenhum cliente elegível com esses critérios.</span>}
          </div>
        )}
      </div>

      <div className={cx(compact && "hidden")}>
        <div className="sticky top-24">
          <div className="mb-3 flex items-center justify-between text-[12.5px] text-ink/60">
            <span>Prévia para {sampleCustomer ? sampleCustomer.name.split(" ")[0] : "—"}</span>
            {eligible.length > 1 && (
              <span className="flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setSample((s) => (s - 1 + eligible.length) % eligible.length)} aria-label="Cliente anterior">←</Button>
                <Button size="sm" variant="ghost" onClick={() => setSample((s) => (s + 1) % eligible.length)} aria-label="Próximo cliente">→</Button>
              </span>
            )}
          </div>
          <WhatsAppPreview business={state.business.name} text={preview} template={proposal.template} time={`${String(sched.hour).padStart(2, "0")}:${String(sched.minute).padStart(2, "0")}`} />
          <p className="mt-3 text-center text-[11.5px] text-ink/45">Personalização feita por regras, sem IA por mensagem.</p>
        </div>
      </div>

      <AudienceDrawer open={showAudience} onClose={() => setShowAudience(false)} rule={rule} excluded={excluded} setExcluded={setExcluded} eligibleIds={new Set(eligible)} />
    </div>
  );
}

function AudienceDrawer({ open, onClose, rule, excluded, setExcluded, eligibleIds }: { open: boolean; onClose: () => void; rule: CampaignProposal["rule"]; excluded: Set<string>; setExcluded: (s: Set<string>) => void; eligibleIds: Set<string> }) {
  const { state, stats } = useStore();
  const [q, setQ] = useState("");
  const audience = useMemo(() => (open ? evaluateSegment(rule, state.customers, stats) : []), [open, rule, state.customers, stats]);
  const list = audience.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Drawer open={open} onClose={onClose} title={`Público do segmento · ${fmtInt(audience.length)}`}>
      <input className={inputCls + " mb-4"} placeholder="Buscar por nome" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar cliente" />
      <p className="mb-3 text-[12.5px] text-ink/55">Desmarque para remover alguém desta campanha. Clientes sem consentimento ou que pediram para sair nunca recebem.</p>
      <ul className="divide-y divide-line">
        {list.slice(0, 300).map((c) => {
          const s = stats.get(c.id);
          const isElig = eligibleIds.has(c.id);
          const manual = excluded.has(c.id);
          const blocked = !isElig && !manual;
          return (
            <li key={c.id} className="flex items-center gap-3 py-2.5 text-[13px]">
              <input
                type="checkbox"
                disabled={blocked}
                checked={isElig}
                aria-label={`Incluir ${c.name}`}
                onChange={(e) => {
                  const n = new Set(excluded);
                  if (e.target.checked) n.delete(c.id);
                  else n.add(c.id);
                  setExcluded(n);
                }}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{c.name}</div>
                <div className="text-[12px] text-ink/50">{formatPhone(c.phone)} · {s ? LIFECYCLE_LABEL[s.lifecycle] : ""} · {s?.totalPurchases ?? 0} compras</div>
              </div>
              {blocked && <Badge tone="outline">{c.consent === "opt_out" ? "Saiu" : c.consent === "unknown" ? "Sem consentimento" : "Bloqueado"}</Badge>}
              {manual && <Badge tone="neutral">Removido</Badge>}
            </li>
          );
        })}
      </ul>
      {list.length > 300 && <p className="mt-3 text-[12px] text-ink/50">Mostrando 300 de {fmtInt(list.length)}. Use a busca para encontrar alguém.</p>}
    </Drawer>
  );
}
