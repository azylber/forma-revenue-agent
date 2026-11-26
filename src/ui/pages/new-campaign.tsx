// Manual campaign creation in three steps: Público → Mensagem → Revisão e envio.
// The owner never needs the agent to create a campaign; AI help is optional and clearly marked.
import { useEffect, useMemo, useState } from "react";
import { assembleProposal, type CampaignProposal } from "../../agent/orchestrator";
import { draftProblems } from "../../agent/schema";
import { CAMPAIGN_NAME, fromNamed, toNamed } from "../../domain/catalog";
import { parseCsv } from "../../domain/csv";
import { checkEligibility } from "../../domain/eligibility";
import { autoMapColumns } from "../../domain/import";
import { normalizeBrazilPhone } from "../../domain/phone";
import { evaluateSegment, segmentById } from "../../domain/segments";
import { renderMessage, VARIABLE_LABEL } from "../../domain/templates";
import type { CampaignMedia, CampaignObjective, MessageTemplate, SegmentRule, TemplateVariable } from "../../domain/types";
import { readXlsx } from "../../domain/xlsx";
import { addCampaignFromProposal, approveProposal, logAction, updateCampaign, workspaceContext } from "../../demo/state";
import { Icon } from "../icons";
import { ReviewPanel } from "../review";
import { RuleEditor } from "../rule-editor";
import { navigate, useStore } from "../store";
import { Badge, Button, Callout, cx, fmtBRL, fmtInt, inputCls } from "../ui";
import { WhatsAppPreview } from "../whatsapp";

type Source = { kind: "todos" } | { kind: "segmento"; id: string } | { kind: "personalizado"; rule: SegmentRule } | { kind: "lista"; tag: string; matched: number; unknown: number; fileName: string };

const ALL: SegmentRule = { match: "all", conditions: [{ field: "todos", op: "all", value: true }] };
const AUDIENCE_OPTIONS = ["seg_inativos_30", "seg_recorrentes", "seg_novos", "seg_vip", "seg_uma_compra", "seg_risco"];
const OBJECTIVE_FOR: Record<string, CampaignObjective> = {
  seg_inativos_30: "reativacao", seg_risco: "reativacao", seg_uma_compra: "segunda_compra", seg_novos: "segunda_compra",
  seg_vip: "vip", seg_vip_ausentes: "vip", seg_recorrentes: "cardapio_semana", seg_preferencias: "recomendacao",
};
const VARS: TemplateVariable[] = ["primeiro_nome", "prato_favorito", "cupom", "desconto", "dia_entrega", "nome_negocio"];

/** Local copy suggestions (demo). With an AI provider connected they come from the model, through the same checks. */
const COPY: Record<CampaignObjective, string[]> = {
  reativacao: [
    "Oi, {{primeiro_nome}}! Sentimos sua falta por aqui. Preparamos {{desconto}} de desconto para você voltar: use o cupom {{cupom}} no próximo pedido.",
    "{{primeiro_nome}}, faz tempo que você não pede com a gente! O cardápio da semana está com novidades e o cupom {{cupom}} garante {{desconto}} de desconto.",
  ],
  segunda_compra: ["Oi, {{primeiro_nome}}! Que bom ter você com a gente. Para o seu segundo pedido, o cupom {{cupom}} vale {{desconto}} de desconto. Quer repetir {{prato_favorito}}?"],
  vip: ["{{primeiro_nome}}, você é um dos nossos clientes mais especiais. Separamos {{prato_favorito}} do novo cardápio para você provar em primeira mão. Quer reservar?"],
  recomendacao: ["Oi, {{primeiro_nome}}! Pelo que você mais pede, achamos que vai gostar de {{prato_favorito}}. Quer incluir no próximo pedido?"],
  cardapio_semana: ["Oi, {{primeiro_nome}}! O cardápio da semana chegou, com {{prato_favorito}} entre as novidades. Pedidos para entrega {{dia_entrega}} até quinta. Quer ver as opções?"],
  carrinho_abandonado: ["Oi, {{primeiro_nome}}! Seu pedido ficou pela metade. Quer ajuda para finalizar?"],
};

function Stepper({ step, go }: { step: number; go: (n: number) => void }) {
  const steps = ["Público", "Mensagem", "Revisão e envio"];
  return (
    <ol className="mb-6 flex items-center gap-2 sm:gap-3" aria-label="Etapas">
      {steps.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2 sm:gap-3 last:flex-none">
          <button disabled={i + 1 > step} onClick={() => go(i + 1)} aria-current={step === i + 1 ? "step" : undefined} className="flex items-center gap-2 disabled:cursor-default">
            <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[12.5px] font-semibold", step === i + 1 ? "border-brand bg-brand text-white" : step > i + 1 ? "border-brand/40 bg-sage-soft text-brand" : "border-ink/15 text-ink/45")}>{step > i + 1 ? <Icon name="check" size={14} /> : i + 1}</span>
            <span className={cx("whitespace-nowrap text-[13.5px]", step === i + 1 ? "font-medium" : "text-ink/50", step !== i + 1 && "max-sm:hidden")}>{s}</span>
          </button>
          {i < steps.length - 1 && <span className="h-px flex-1 bg-line" />}
        </li>
      ))}
    </ol>
  );
}

export function NewCampaignPage({ query }: { query: URLSearchParams }) {
  const { state, stats, now, update, toast } = useStore();
  const dup = query.get("duplicar") ? state.campaigns.find((c) => c.id === query.get("duplicar")) : undefined;
  const preSeg = query.get("segmento");
  const [step, setStep] = useState(1);
  const [source, setSource] = useState<Source>(() =>
    dup ? { kind: "personalizado", rule: dup.segment } : preSeg && segmentById(preSeg, state.segments) ? { kind: "segmento", id: preSeg } : { kind: "segmento", id: "seg_inativos_30" },
  );
  const [customRule, setCustomRule] = useState<SegmentRule>(dup?.segment ?? { match: "all", conditions: [{ field: "dias_sem_compra", op: "gte", value: 45 }] });
  const rule: SegmentRule = source.kind === "todos" ? ALL : source.kind === "segmento" ? segmentById(source.id, state.segments)!.rule : source.kind === "personalizado" ? customRule : { match: "all", conditions: [{ field: "tag", op: "has", value: source.tag }] };
  const objective: CampaignObjective = dup?.objective ?? (source.kind === "segmento" ? OBJECTIVE_FOR[source.id] ?? "cardapio_semana" : source.kind === "personalizado" && customRule.conditions.some((c) => c.field === "dias_sem_compra" && c.op === "gte") ? "reativacao" : "cardapio_semana");

  const approved = state.templates.filter((t) => t.status === "aprovado");
  const defaultTpl = (o: CampaignObjective) => approved.find((t) => t.id === (o === "reativacao" ? "tpl_reativacao_desconto" : o === "segunda_compra" ? "tpl_segunda" : o === "vip" ? "tpl_vip" : o === "recomendacao" ? "tpl_recomendacao" : "tpl_cardapio")) ?? approved[0];
  const [tplId, setTplId] = useState(dup?.templateId ?? defaultTpl(objective).id);
  const tpl = state.templates.find((t) => t.id === tplId) ?? approved[0];
  const [text, setText] = useState(() => (dup ? toNamed(dup.messageBody, dup.variables) : toNamed(tpl.body, tpl.variables)));
  const [touched, setTouched] = useState(!!dup);
  const [coupon, setCoupon] = useState(dup?.coupon ?? "VOLTA10");
  const [discount, setDiscount] = useState(dup?.discountPercent ?? 10);
  const [media, setMedia] = useState<CampaignMedia | undefined>(dup?.media);
  const [mediaUrl, setMediaUrl] = useState<string>();
  const [extraButton, setExtraButton] = useState<{ text: string; url: string } | null>(null);
  const [name, setName] = useState(dup ? `${dup.name} (cópia)` : CAMPAIGN_NAME[objective]);
  const [nameTouched, setNameTouched] = useState(!!dup);
  const [sample, setSample] = useState(0);
  const [aiOpen, setAiOpen] = useState(false);

  // Keep template and name aligned with the audience until the owner changes them.
  useEffect(() => {
    if (!touched && !dup) {
      const t = defaultTpl(objective);
      setTplId(t.id);
      setText(toNamed(t.body, t.variables));
      setCoupon(objective === "segunda_compra" ? "SEGUNDA10" : objective === "reativacao" ? "VOLTA10" : "LEVE10");
    }
    if (!nameTouched) setName(CAMPAIGN_NAME[objective]);
  }, [objective]); // eslint-disable-line react-hooks/exhaustive-deps

  const named = useMemo(() => fromNamed(text), [text]);
  const buttons = useMemo(() => [...(tpl.buttons ?? []), ...(extraButton?.text ? [{ type: "url" as const, text: extraButton.text, url: extraButton.url }] : [])], [tpl.buttons, extraButton]);
  const structureChanged = (!!media && tpl.header !== media.type) || !!extraButton?.text;

  const build = (at?: Date): CampaignProposal => {
    const pr = assembleProposal(
      {
        objective, rule, coupon: named.variables.includes("cupom") ? coupon || undefined : undefined,
        discountPercent: named.variables.includes("desconto") ? discount : undefined, scheduledAt: at, templateId: tpl.id,
        messageOverride: { body: named.body, variables: named.variables }, rationale: "Campanha criada manualmente.",
      },
      workspaceContext(state, stats, now),
    );
    const template: MessageTemplate = { ...pr.template, buttons, header: media?.type ?? pr.template.header };
    return { ...pr, name, template, requiresNewTemplate: pr.requiresNewTemplate || structureChanged };
  };
  const proposal = useMemo(() => build(), [rule, named, coupon, discount, tpl, buttons, media, name, state, stats, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const sampleC = state.customers.find((c) => c.id === proposal.eligibleIds[sample % Math.max(1, proposal.eligibleIds.length)]);
  const preview = sampleC ? renderMessage(proposal.messageBody, proposal.variables, sampleC, stats.get(sampleC.id), { businessName: state.business.name, coupon: proposal.coupon, discountPercent: proposal.discountPercent, products: state.products, deliveryDay: "na segunda-feira" }) : proposal.messageBody;

  // Eligible counts for each audience option.
  const counts = useMemo(() => {
    const ctx = { rules: state.rules, suppressed: new Set(state.suppressed), deliveries: state.deliveries, now };
    const m = new Map<string, { total: number; eligible: number }>();
    for (const [id, r] of [["todos", ALL], ...AUDIENCE_OPTIONS.map((x) => [x, segmentById(x)!.rule]), ...state.segments.map((s) => [s.id, s.rule])] as [string, SegmentRule][]) {
      const a = evaluateSegment(r, state.customers, stats);
      m.set(id, { total: a.length, eligible: checkEligibility({ audience: a, ...ctx }).eligible.length });
    }
    return m;
  }, [state.customers, stats, state.rules, state.suppressed, state.deliveries, state.segments, now]);

  const onListFile = async (f: File) => {
    try {
      const rows = /\.xlsx$/i.test(f.name) ? await readXlsx(await f.arrayBuffer()) : parseCsv(await f.text());
      const map = autoMapColumns(rows[0] ?? []);
      const col = map.indexOf("telefone");
      if (col < 0) return toast("Não encontrei uma coluna de telefone na planilha.");
      const phones = new Set(rows.slice(1).map((r) => normalizeBrazilPhone(r[col] ?? "")).filter((p) => p.ok).map((p) => (p as { e164: string }).e164));
      const byPhone = new Map(state.customers.map((c) => [c.phone, c.id]));
      const ids = [...phones].map((p) => byPhone.get(p)).filter(Boolean) as string[];
      const tag = `lista_${Date.now().toString(36)}`;
      const idSet = new Set(ids);
      update((s, t) => logAction({ ...s, customers: s.customers.map((c) => (idSet.has(c.id) ? { ...c, tags: [...c.tags, tag] } : c)) }, "Lista de contatos carregada", `${f.name}: ${ids.length} clientes encontrados`, t));
      setSource({ kind: "lista", tag, matched: ids.length, unknown: phones.size - ids.length, fileName: f.name });
    } catch (e) {
      toast(`Não consegui ler o arquivo: ${(e as Error).message}`);
    }
  };
  const onMedia = (f: File) => {
    const type = f.type.startsWith("video") ? "video" : f.type.startsWith("image") ? "image" : null;
    if (!type) return toast("Envie uma imagem (JPG/PNG) ou um vídeo (MP4).");
    if (f.size > (type === "image" ? 5 : 16) * 1024 * 1024) return toast(`Arquivo grande demais para o WhatsApp (máx. ${type === "image" ? 5 : 16} MB).`);
    setMedia({ type, name: f.name });
    setMediaUrl(URL.createObjectURL(f));
  };

  const finish = (pr: CampaignProposal, sendNow: boolean) => {
    let id = "";
    update((s, t) => { const r = approveProposal(s, pr, { name, excluded: [], by: "usuario", sendNow, media, note: "Aprovada por Adriano na revisão" }, t); id = r.id; return r.state; });
    toast(sendNow ? "Envio simulado concluído — nenhuma mensagem real foi enviada" : pr.requiresNewTemplate ? "Aprovada · texto enviado à Meta (simulado)" : "Campanha aprovada e agendada");
    setTimeout(() => navigate(`/campanhas/${id}`), 300);
  };
  const draft = (pr: CampaignProposal) => {
    let id = "";
    update((s, t) => { const r = addCampaignFromProposal(s, pr, "usuario", t, [], name); id = r.id; return updateCampaign(r.state, r.id, { status: "rascunho", media }); });
    toast("Rascunho salvo em Campanhas");
    setTimeout(() => navigate(`/campanhas/${id}`), 300);
  };

  const summary = (
    <div className="rounded-2xl border border-line bg-card p-5" data-testid="audience-summary">
      <div className="text-[13px] font-semibold">Resumo do público</div>
      <div className="mt-3 rounded-xl bg-soft/70 px-4 py-3">
        <div className="tnum display text-[30px]" data-testid="audience-eligible">{fmtInt(proposal.eligibleIds.length)}</div>
        <div className="text-[12.5px] text-ink/55">clientes elegíveis</div>
      </div>
      <div className="mt-2 rounded-xl bg-soft/70 px-4 py-3">
        <div className="tnum text-[18px] font-semibold">≈ {fmtBRL(proposal.estimatedCost)}</div>
        <div className="text-[12.5px] text-ink/55">custo estimado</div>
      </div>
      {proposal.excluded.length > 0 && (
        <div className="mt-4">
          <div className="text-[12px] font-medium text-ink/60">Fora deste envio</div>
          <ul className="mt-1.5 space-y-1 text-[12.5px] text-ink/60">
            {proposal.excluded.map((e) => <li key={e.code} className="flex justify-between gap-2"><span>{e.label}</span><span className="tnum">{fmtInt(e.count)}</span></li>)}
          </ul>
        </div>
      )}
      <p className="mt-4 flex gap-2 text-[12px] leading-relaxed text-ink/55"><Icon name="shield" size={15} className="mt-0.5 shrink-0 text-sage" /> Só recebem clientes com consentimento registrado, fora da lista de saída e dentro do limite de frequência.</p>
    </div>
  );

  const option = (id: string, label: string, desc: string, icon: Parameters<typeof Icon>[0]["name"], selected: boolean, onPick: () => void) => (
    <label key={id} className={cx("flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 transition-colors", selected ? "border-brand/50 bg-sage-soft/60" : "border-line bg-card hover:border-ink/20")}>
      <input type="radio" name="audience" checked={selected} onChange={onPick} className="accent-[var(--color-brand)]" />
      <Icon name={icon} size={18} className="shrink-0 text-ink/55" />
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium">{label}</span><span className="block text-[12.5px] text-ink/55">{desc}</span></span>
      {counts.get(id) && <span className="tnum shrink-0 text-right text-[12.5px] text-ink/60"><b className="font-semibold text-ink">{fmtInt(counts.get(id)!.eligible)}</b> elegíveis</span>}
    </label>
  );

  return (
    <div className="mx-auto max-w-[1080px]">
      <a href="#/campanhas" className="mb-4 inline-flex items-center gap-1 text-[13px] text-ink/55 hover:text-ink"><Icon name="arrowLeft" size={15} /> Campanhas</a>
      <Stepper step={step} go={setStep} />

      {step === 1 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div>
            <h2 className="display text-[22px]">Quem vai receber a campanha?</h2>
            <p className="mt-1 text-[13.5px] text-ink/55">Escolha um segmento, monte um público ou envie uma lista.</p>
            <div className="mt-5 space-y-2" role="radiogroup" aria-label="Público">
              {option("todos", "Todos os clientes elegíveis", "Toda a base com consentimento para marketing", "users", source.kind === "todos", () => setSource({ kind: "todos" }))}
              {AUDIENCE_OPTIONS.map((id) => {
                const s = segmentById(id)!;
                const label = id === "seg_inativos_30" ? "Clientes inativos (30+ dias)" : s.name;
                return option(id, label, s.description, id === "seg_vip" ? "star" : id === "seg_novos" ? "user" : id === "seg_recorrentes" ? "repeat" : id === "seg_risco" ? "alert" : id === "seg_uma_compra" ? "bag" : "clock", source.kind === "segmento" && source.id === id, () => setSource({ kind: "segmento", id }));
              })}
              {state.segments.length > 0 && <div className="pt-2 text-[12px] font-medium text-ink/50">Segmentos salvos</div>}
              {state.segments.map((s) => option(s.id, s.name, s.description, "filter", source.kind === "segmento" && source.id === s.id, () => setSource({ kind: "segmento", id: s.id })))}
              <div className={cx("rounded-xl border px-4 py-3.5", source.kind === "personalizado" ? "border-brand/50 bg-sage-soft/60" : "border-line bg-card")}>
                <label className="flex cursor-pointer items-center gap-3">
                  <input type="radio" name="audience" checked={source.kind === "personalizado"} onChange={() => setSource({ kind: "personalizado", rule: customRule })} className="accent-[var(--color-brand)]" />
                  <Icon name="filter" size={18} className="text-ink/55" />
                  <span className="text-[14px] font-medium">Seleção personalizada</span>
                </label>
                {source.kind === "personalizado" && <div className="mt-3 pl-7"><RuleEditor rule={customRule} onChange={setCustomRule} /></div>}
              </div>
              <div className={cx("rounded-xl border px-4 py-3.5", source.kind === "lista" ? "border-brand/50 bg-sage-soft/60" : "border-line bg-card")}>
                <label className="flex cursor-pointer items-center gap-3">
                  <Icon name="upload" size={18} className="ml-7 text-ink/55" />
                  <span className="min-w-0 flex-1"><span className="block text-[14px] font-medium">Importar lista de contatos</span><span className="block text-[12.5px] text-ink/55">{source.kind === "lista" ? `${source.fileName}: ${fmtInt(source.matched)} clientes encontrados${source.unknown ? ` · ${fmtInt(source.unknown)} fora da sua base` : ""}` : "CSV ou Excel com uma coluna de telefone"}</span></span>
                  <span className="text-[12.5px] font-medium text-brand underline-offset-2 hover:underline">Escolher arquivo</span>
                  <input type="file" accept=".csv,.txt,.xlsx" className="sr-only" onChange={(e) => e.target.files?.[0] && onListFile(e.target.files[0])} aria-label="Lista de contatos" />
                </label>
                {source.kind === "lista" && source.unknown > 0 && <p className="mt-2 pl-7 text-[12px] text-ink/55">Contatos fora da sua base precisam ser importados em Clientes, com o consentimento registrado, antes de receber campanhas.</p>}
              </div>
            </div>
          </div>
          <div className="lg:sticky lg:top-20 lg:self-start">{summary}</div>
          <div className="flex items-center justify-between gap-2 border-t border-line pt-5 lg:col-span-2">
            <Button variant="ghost" onClick={() => navigate("/campanhas")}>Cancelar</Button>
            <Button variant="primary" iconRight="arrowRight" disabled={!proposal.audienceSize} onClick={() => setStep(2)}>Avançar: Mensagem</Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-6">
            <div>
              <h2 className="display text-[22px]">O que vamos dizer?</h2>
              <p className="mt-1 text-[13.5px] text-ink/55">Use um modelo aprovado pela Meta para enviar sem espera.</p>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[12.5px] font-medium text-ink/70">Nome da campanha</span>
              <input className={inputCls} value={name} onChange={(e) => { setName(e.target.value); setNameTouched(true); }} />
            </label>
            <div>
              <div className="mb-1.5 text-[12.5px] font-medium text-ink/70">Modelo de mensagem</div>
              <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {approved.map((t) => (
                  <button key={t.id} onClick={() => { setTplId(t.id); setText(toNamed(t.body, t.variables)); setTouched(true); setExtraButton(null); }} className={cx("w-56 shrink-0 rounded-xl border px-3.5 py-3 text-left", t.id === tplId ? "border-brand/50 bg-sage-soft/60" : "border-line bg-card hover:border-ink/20")}>
                    <span className="flex items-center justify-between gap-2"><span className="truncate font-mono text-[11.5px] text-ink/60">{t.name}</span><Badge tone="good" className="!px-1.5 !text-[10.5px]">aprovado</Badge></span>
                    <span className="mt-1.5 line-clamp-2 block text-[12.5px] text-ink/70">{toNamed(t.body, t.variables)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[12.5px] font-medium text-ink/70">Texto</span>
                <button onClick={() => setAiOpen((o) => !o)} className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-brand"><Icon name="sparkle" size={15} /> Sugerir texto</button>
              </div>
              {aiOpen && (
                <div className="mb-2 space-y-1.5 rounded-xl border border-sage-line bg-sage-soft/50 p-3">
                  <div className="text-[11.5px] text-ink/55">Sugestões do agente (geradas localmente na demo). Textos novos precisam de aprovação da Meta.</div>
                  {COPY[objective].filter((c) => !draftProblems(c).length).map((c) => (
                    <button key={c} onClick={() => { setText(c); setTouched(true); setAiOpen(false); }} className="block w-full rounded-lg bg-card px-3 py-2 text-left text-[12.5px] hover:ring-1 hover:ring-brand/30">{c}</button>
                  ))}
                </div>
              )}
              <textarea className={inputCls + " !h-32 resize-y py-2.5 leading-relaxed"} value={text} onChange={(e) => { setText(e.target.value); setTouched(true); }} aria-label="Texto da mensagem" />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[12px] text-ink/50">Inserir:</span>
                {VARS.map((v) => <button key={v} className="rounded-full border border-line px-2 py-0.5 text-[12px] text-ink/70 hover:border-ink/30" onClick={() => setText((t) => `${t}${t.endsWith(" ") ? "" : " "}{{${v}}}`)}>{VARIABLE_LABEL[v]}</button>)}
              </div>
              <div className="mt-3 flex flex-wrap gap-4">
                {named.variables.includes("desconto") && (
                  <label className="flex items-center gap-2 text-[12.5px] text-ink/60">Desconto <input type="number" min={5} max={30} className={inputCls + " !h-8 !w-20"} value={discount} onChange={(e) => setDiscount(Math.max(5, Math.min(30, Number(e.target.value) || 5)))} aria-label="Desconto (%)" /> %</label>
                )}
                {named.variables.includes("cupom") && (
                  <label className="flex items-center gap-2 text-[12.5px] text-ink/60">Cupom <input className={inputCls + " !h-8 !w-36 uppercase"} value={coupon} onChange={(e) => setCoupon(e.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 15))} aria-label="Cupom" /></label>
                )}
              </div>
              {named.unknown.length > 0 && <div className="mt-2"><Callout tone="bad">Variável desconhecida: {named.unknown.map((u) => `{{${u}}}`).join(", ")}</Callout></div>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-card px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] font-medium"><Icon name="image" size={16} /> Imagem ou vídeo</div>
                {media ? (
                  <div className="mt-2 flex items-center justify-between gap-2 text-[12.5px]"><span className="truncate text-ink/65">{media.name}</span><button className="text-ink/55 underline" onClick={() => { setMedia(undefined); setMediaUrl(undefined); }}>Remover</button></div>
                ) : (
                  <label className="mt-2 inline-block cursor-pointer text-[12.5px] font-medium text-brand">Adicionar arquivo<input type="file" accept="image/jpeg,image/png,video/mp4" className="sr-only" onChange={(e) => e.target.files?.[0] && onMedia(e.target.files[0])} aria-label="Imagem ou vídeo" /></label>
                )}
              </div>
              <div className="rounded-xl border border-line bg-card px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] font-medium"><Icon name="link" size={16} /> Botão com link</div>
                {extraButton ? (
                  <div className="mt-2 space-y-1.5">
                    <input className={inputCls + " !h-8 text-[12.5px]"} placeholder="Texto do botão (ex.: Fazer pedido)" value={extraButton.text} maxLength={25} onChange={(e) => setExtraButton({ ...extraButton, text: e.target.value })} aria-label="Texto do botão" />
                    <input className={inputCls + " !h-8 text-[12.5px]"} placeholder="https://" value={extraButton.url} onChange={(e) => setExtraButton({ ...extraButton, url: e.target.value })} aria-label="Link do botão" />
                    <button className="text-[12px] text-ink/55 underline" onClick={() => setExtraButton(null)}>Remover botão</button>
                  </div>
                ) : (
                  <button className="mt-2 text-[12.5px] font-medium text-brand" onClick={() => setExtraButton({ text: "Fazer pedido", url: "" })}>Adicionar botão</button>
                )}
              </div>
            </div>
            {proposal.requiresNewTemplate ? (
              <Callout tone="warn">
                <b className="font-medium">Precisa de aprovação da Meta.</b> {structureChanged ? "Mídia e botões novos mudam o modelo" : "O texto é diferente do modelo aprovado"}: ele será enviado para análise (normalmente de minutos a 24 h). Você pode agendar agora; o envio só acontece depois da aprovação.
              </Callout>
            ) : (
              <Callout tone="good">Modelo aprovado pela Meta: pode enviar agora ou agendar.</Callout>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-line pt-5">
              <Button variant="ghost" icon="arrowLeft" onClick={() => setStep(1)}>Público</Button>
              <Button variant="primary" iconRight="arrowRight" disabled={!text.trim() || named.unknown.length > 0 || !name.trim()} onClick={() => setStep(3)}>Avançar: Revisão</Button>
            </div>
          </div>
          <div className="lg:sticky lg:top-20 lg:self-start">
            <div className="mb-2 flex items-center justify-between text-[12.5px] text-ink/55">
              <span>Prévia para {sampleC?.name.split(" ")[0] ?? "—"}</span>
              {proposal.eligibleIds.length > 1 && <span className="flex gap-1"><Button size="sm" variant="ghost" aria-label="Cliente anterior" onClick={() => setSample((x) => x + proposal.eligibleIds.length - 1)}>←</Button><Button size="sm" variant="ghost" aria-label="Próximo cliente" onClick={() => setSample((x) => x + 1)}>→</Button></span>}
            </div>
            <WhatsAppPreview business={state.business.name} text={preview} template={proposal.template} media={media} mediaUrl={mediaUrl} buttons={buttons} />
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="max-w-3xl">
          <h2 className="display text-[22px]">Revisão e envio</h2>
          <p className="mb-5 mt-1 text-[13.5px] text-ink/55">“{name}” · {source.kind === "segmento" ? segmentById(source.id, state.segments)?.name : source.kind === "todos" ? "Todos os clientes elegíveis" : source.kind === "lista" ? `Lista ${source.fileName}` : "Público personalizado"}</p>
          <ReviewPanel name={name} media={media} build={build} onBack={() => setStep(2)} onDraft={draft} onConfirm={({ proposal: pr, sendNow }) => finish(pr, sendNow)} />
        </div>
      )}
    </div>
  );
}
