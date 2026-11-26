// Final review before a campaign is approved: recipients, cost, timing, relevant warnings, test message
// and an explicit confirmation. Shared by the manual campaign flow and the agent's proposals.
import { useMemo, useState } from "react";
import type { CampaignProposal } from "../agent/orchestrator";
import { RATE_CARD_NOTE } from "../domain/costs";
import { addDays, formatDateTimePt, fromLocal, localParts } from "../domain/dates";
import { formatPhone } from "../domain/phone";
import { evaluateSegment } from "../domain/segments";
import type { CampaignMedia } from "../domain/types";
import { sendTestMessage } from "../demo/state";
import { Icon } from "./icons";
import { useStore } from "./store";
import { ask, Button, Callout, cx, fmtBRL, fmtInt, inputCls } from "./ui";

export function toLocalInput(iso: string) {
  const p = localParts(new Date(iso));
  const z = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${z(p.m + 1)}-${z(p.day)}T${z(p.hour)}:${z(p.minute)}`;
}
export function fromLocalInput(v: string): Date {
  const [d, t] = v.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [hh, mm] = (t ?? "10:00").split(":").map(Number);
  return fromLocal(y, m - 1, day, hh, mm);
}

/** Only issues the owner can act on. Technical compliance checks stay in the backend. */
export function useSendWarnings(pr: CampaignProposal, at: Date, ignoreCampaignId?: string) {
  const { state, stats } = useStore();
  return useMemo(() => {
    const eligible = new Set(pr.eligibleIds);
    const since = addDays(at, -7).toISOString();
    const recent = new Set(state.deliveries.filter((d) => d.sentAt && d.sentAt >= since && d.status !== "falhou" && eligible.has(d.customerId)).map((d) => d.customerId)).size;
    const near = state.campaigns.filter(
      (c) => c.id !== ignoreCampaignId && ["agendada", "aguardando_aprovacao", "aguardando_meta"].includes(c.status) && c.scheduledAt && Math.abs(new Date(c.scheduledAt).getTime() - at.getTime()) < 3 * 86_400_000,
    );
    const overlaps = near
      .map((c) => ({ id: c.id, name: c.name, at: c.scheduledAt!, shared: evaluateSegment(c.segment, state.customers, stats).filter((x) => eligible.has(x.id)).length }))
      .filter((o) => o.shared > 0)
      .sort((a, b) => b.shared - a.shared);
    return { recent, overlaps };
  }, [pr.eligibleIds, at, state.deliveries, state.campaigns, state.customers, stats, ignoreCampaignId]);
}

export function ReviewPanel({ build, name, excludedCount = 0, media, onConfirm, onBack, onDraft, ignoreCampaignId }: {
  build: (at?: Date) => CampaignProposal;
  name: string;
  excludedCount?: number;
  media?: CampaignMedia;
  onConfirm: (r: { proposal: CampaignProposal; sendNow: boolean }) => void;
  onBack?: () => void;
  onDraft?: (pr: CampaignProposal) => void;
  ignoreCampaignId?: string;
}) {
  const { state, update, toast } = useStore();
  const initial = useMemo(() => build(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState<"agendar" | "agora">("agendar");
  const [when, setWhen] = useState(() => toLocalInput(initial.scheduledAt));
  const [testTo, setTestTo] = useState(state.testNumbers[0]?.phone ?? "");
  const pr = useMemo(() => build(mode === "agora" ? new Date() : fromLocalInput(when)), [mode, when]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = new Date(pr.scheduledAt);
  const warn = useSendWarnings(pr, at, ignoreCampaignId);
  const adjusted = mode === "agendar" && toLocalInput(pr.scheduledAt) !== when;
  const nowBlocked = pr.requiresNewTemplate;
  const blocking = [...pr.budget.problems, ...(state.rules.emergencyStop ? ["Parada de emergência ativa: nenhum envio pode ser aprovado."] : []), ...(pr.eligibleIds.length ? [] : ["Nenhum cliente elegível com esses critérios."])];
  const canConfirm = !blocking.length && !(mode === "agora" && nowBlocked);

  const confirm = async () => {
    const msg = mode === "agora"
      ? `Enviar agora “${name}” para ${fmtInt(pr.eligibleIds.length)} clientes? Custo estimado de ${fmtBRL(pr.estimatedCost)}. No modo demonstração o envio é simulado.`
      : pr.requiresNewTemplate
        ? `Aprovar “${name}”? O texto será enviado à Meta e a campanha só sai depois da aprovação, para ${fmtInt(pr.eligibleIds.length)} clientes (custo estimado de ${fmtBRL(pr.estimatedCost)}).`
        : `Agendar “${name}” para ${formatDateTimePt(pr.scheduledAt)}, para ${fmtInt(pr.eligibleIds.length)} clientes? Custo estimado de ${fmtBRL(pr.estimatedCost)}.`;
    if (await ask(msg, mode === "agora" ? "Enviar agora" : "Aprovar")) onConfirm({ proposal: pr, sendNow: mode === "agora" });
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-soft/70 px-4 py-3.5">
          <div className="text-[12px] text-ink/55">Destinatários elegíveis</div>
          <div className="tnum display mt-1 text-[28px]" data-testid="review-eligible">{fmtInt(pr.eligibleIds.length)}</div>
          <div className="text-[12px] text-ink/50">de {fmtInt(pr.audienceSize)} no público{excludedCount ? ` · ${excludedCount} removidos por você` : ""}</div>
        </div>
        <div className="rounded-xl bg-soft/70 px-4 py-3.5" title={RATE_CARD_NOTE}>
          <div className="text-[12px] text-ink/55">Custo estimado</div>
          <div className="tnum display mt-1 text-[28px]">≈ {fmtBRL(pr.estimatedCost)}</div>
          <div className="text-[12px] text-ink/50">só mensagens entregues são cobradas</div>
        </div>
        <div className="rounded-xl bg-soft/70 px-4 py-3.5">
          <div className="text-[12px] text-ink/55">Mensagem</div>
          <div className="mt-1.5 text-[14px] font-medium">{pr.requiresNewTemplate ? "Precisa de aprovação da Meta" : "Modelo aprovado"}</div>
          <div className="text-[12px] text-ink/50">{media ? `${media.type === "image" ? "Imagem" : "Vídeo"}: ${media.name}` : pr.template.name}</div>
        </div>
      </div>

      {pr.excluded.length > 0 && (
        <details className="rounded-xl border border-line px-4 py-3 text-[13px]">
          <summary className="cursor-pointer text-ink/70">{fmtInt(pr.audienceSize - pr.eligibleIds.length)} clientes não vão receber — por quê?</summary>
          <ul className="mt-2 space-y-1 text-ink/60">
            {pr.excluded.map((e) => <li key={e.code} className="flex justify-between gap-3"><span>{e.label}</span><span className="tnum">{fmtInt(e.count)}</span></li>)}
          </ul>
        </details>
      )}

      <div>
        <div className="mb-2 text-[13px] font-semibold">Quando enviar</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["agora", "agendar"] as const).map((m) => (
            <label key={m} className={cx("flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3", mode === m ? "border-brand/50 bg-sage-soft/60" : "border-line bg-card", m === "agora" && nowBlocked && "cursor-not-allowed opacity-50")}>
              <input type="radio" name="when" className="mt-1 accent-[var(--color-brand)]" checked={mode === m} disabled={m === "agora" && nowBlocked} onChange={() => setMode(m)} />
              <span>
                <span className="block text-[14px] font-medium">{m === "agora" ? "Enviar agora" : "Agendar"}</span>
                <span className="block text-[12.5px] text-ink/55">{m === "agora" ? (nowBlocked ? "Indisponível até a Meta aprovar o texto" : "Respeitando o horário de silêncio") : formatDateTimePt(pr.scheduledAt)}</span>
              </span>
            </label>
          ))}
        </div>
        {mode === "agendar" && (
          <div className="mt-3 max-w-xs">
            <input type="datetime-local" className={inputCls} value={when} onChange={(e) => e.target.value && setWhen(e.target.value)} aria-label="Data e hora do envio" />
            {adjusted && <p className="mt-1.5 text-[12.5px] text-warn">Ajustado para {formatDateTimePt(pr.scheduledAt)} por causa do horário de silêncio.</p>}
          </div>
        )}
      </div>

      {(warn.recent > 0 || warn.overlaps.length > 0 || pr.requiresNewTemplate || blocking.length > 0) && (
        <div className="space-y-2">
          {blocking.map((b) => <Callout key={b} tone="bad">{b}</Callout>)}
          {pr.requiresNewTemplate && <Callout tone="warn">O texto é diferente dos modelos aprovados. Ele será enviado à Meta para aprovação (normalmente de minutos a 24 h) e a campanha só sai depois disso.</Callout>}
          {warn.recent > 0 && <Callout tone="warn">{fmtInt(warn.recent)} destes clientes já receberam mensagem nos últimos 7 dias. O limite de {state.rules.frequencyCap.maxPerWindow} por semana é aplicado de novo na hora do envio.</Callout>}
          {warn.overlaps.slice(0, 2).map((o) => (
            <Callout key={o.id} tone="warn">{fmtInt(o.shared)} clientes também estão em “{o.name}” ({formatDateTimePt(o.at)}).</Callout>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-line px-4 py-3.5">
        <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><Icon name="phone" size={16} /> Mensagem de teste</div>
        {state.testNumbers.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <select className={inputCls + " !h-9 !w-auto"} value={testTo} onChange={(e) => setTestTo(e.target.value)} aria-label="Número autorizado para teste">
              {state.testNumbers.map((t) => <option key={t.phone} value={t.phone}>{t.label} · {formatPhone(t.phone)}</option>)}
            </select>
            <Button size="sm" onClick={() => { update((s, t) => sendTestMessage(s, testTo, name, t)); toast("Teste simulado — nenhuma mensagem real foi enviada"); }}>Enviar teste</Button>
          </div>
        ) : (
          <p className="text-[12.5px] text-ink/55">Cadastre um número autorizado em Configurações para enviar testes.</p>
        )}
        <p className="mt-1.5 text-[11.5px] text-ink/45">Testes só vão para números autorizados da sua equipe.</p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-5">
        {onBack && <Button variant="ghost" icon="arrowLeft" onClick={onBack}>Voltar</Button>}
        <div className="ml-auto flex flex-wrap gap-2">
          {onDraft && <Button onClick={() => onDraft(pr)}>Salvar rascunho</Button>}
          <Button variant="primary" disabled={!canConfirm} onClick={confirm} iconRight="arrowRight">
            {mode === "agora" ? "Enviar agora" : pr.requiresNewTemplate ? "Aprovar e enviar à Meta" : "Aprovar e agendar"}
          </Button>
        </div>
      </div>
    </div>
  );
}
