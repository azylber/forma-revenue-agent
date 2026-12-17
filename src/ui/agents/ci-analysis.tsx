// Contract Intelligence — one analysis: summary (with the numbers that changed), every change, points to
// negotiate, obligations & deadlines, documents, Ask Clara and PDF export. Objective differences come from the stored deterministic comparison; the perspective only
// changes the rule-based interpretation (recomputed here) and which AI summary is shown.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lang, tx } from "../../agents/client";
import { analyze, compareDocs, ENGINE, formatOnly, legacyIncomplete, numberRows, obligations as findObligations, pagesText, parseDoc, parties as findParties, type AFinding, type Analysis, type Finding, type NumberRow, type Obligation, type Pair, type Side } from "../../ci";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import {
  Alert, Badge, btnDark, btnGhost, btnLine, canWrite, changeTitle, Cited, ciBase, classify, clauseRef, clauseTitle, CMP_COLS, docLabel, Dots, effectLabel, EXPLAIN_KEY, fmtDate, FOCUS, Highlighted,
  L, loadPages, PagesLoader, prioritise, sideInfo, SIDES, TONE, useDocs, type Cmp, type Doc, type Expl, type PageRow, type Qa,
} from "./ci-shared";
import type { AgentCtx } from "./shell";

type Tab = "overview" | "changes" | "negotiate" | "obligations" | "documents";
const contractName = (t?: string) => (t ?? "").replace(/[\s_-]*(?:v(?:ers[aã]o)?\s*\d+|revis(?:ad[ao]|ed)|original|final|escaneado|scan(?:ned)?)\b.*$/i, "").trim() || t || tx("Contrato", "Contract");

export function AnalysisView({ c, id }: { c: AgentCtx; id: string }) {
  const [cmp, setCmp] = useState<Cmp | null | undefined>(undefined);
  const [docs] = useDocs(c);
  const [pages, setPages] = useState<{ a: PageRow[]; b: PageRow[] } | null>(null);
  const [side, setSideState] = useState<Side>("supplier");
  const [tab, setTab] = useState<Tab>("overview");
  const [open, setOpen] = useState<string | null>(null);
  const [focusPair, setFocusPair] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);
  const [explainErr, setExplainErr] = useState("");
  const [askOpen, setAskOpen] = useState(false);
  const load = useCallback(async () => {
    const [row] = await c.client.select<Cmp>("ci_comparisons", `id=eq.${id}&select=${CMP_COLS}`);
    if (row) { row.explanations = row.explanations ?? {}; row.focus = row.focus ?? []; if (row.explanation && !row.explanations[row.side]) row.explanations[row.side] = { explanation: row.explanation, citations: row.citations, model: row.model ?? "" }; }
    setCmp(row ?? null);
    if (row) setSideState(row.side);
    return row;
  }, [c.client, id]);
  const [refreshing, setRefreshing] = useState(false);
  const explain = useCallback(async (s: Side, refresh = false) => {
    setExplaining(true); setExplainErr("");
    try {
      const r = await c.client.post<{ explanations: Partial<Record<Side, Expl>> }>("/api/ci/compare", { comparisonId: id, side: s, explain: true, refresh, language: lang() });
      setCmp((x) => x && { ...x, side: s, explanations: r.explanations });
    } catch (e) { setExplainErr(e instanceof Error ? e.message : String(e)); }
    finally { setExplaining(false); try { sessionStorage.removeItem(EXPLAIN_KEY(id)); } catch { /* ignore */ } }
  }, [c.client, id]);
  useEffect(() => {
    load().then((row) => {
      if (!row) return;
      Promise.all([loadPages(c, row.base_document_id), loadPages(c, row.revised_document_id)]).then(([a, b]) => setPages({ a, b })).catch(() => setPages({ a: [], b: [] }));
      let pending = false;
      try { pending = sessionStorage.getItem(EXPLAIN_KEY(id)) === "1"; } catch { /* ignore */ }
      if (pending && !row.explanations[row.side] && c.providers.ai) explain(row.side);
    }).catch(() => setCmp(null));
  }, [load, explain, c, id]);
  // Same documents, current comparison rules: creates a new analysis and keeps this one in the history.
  const recompute = async () => {
    setRefreshing(true); setExplainErr("");
    try {
      const r = await c.client.post<{ id: string }>("/api/ci/compare", { comparisonId: id, side, recompute: true, language: lang() });
      location.hash = `${ciBase(c.ws)}/analise/${r.id}`;
    } catch (e) { setExplainErr(e instanceof Error ? e.message : String(e)); setRefreshing(false); }
  };
  const setSide = (s: Side) => {
    setSideState(s);
    c.client.post("/api/ci/compare", { comparisonId: id, side: s, explain: false, language: lang() }).catch(() => undefined);
  };

  const A = docs?.find((d) => d.id === cmp?.base_document_id) ?? null;
  const B = docs?.find((d) => d.id === cmp?.revised_document_id) ?? null;
  // One validated analysis feeds the counters, the summary, every tab and the PDF.
  const an = useMemo<Analysis | null>(() => { if (!cmp) return null; const e = cmp.explanations[side]; return analyze(cmp.result.pairs, side, L(), e?.v === 2 ? e.reading : null); }, [cmp, side]);
  const fs = useMemo<AFinding[]>(() => (an && cmp ? prioritise(an.findings, cmp.focus) : []), [an, cmp]);
  const full = useMemo(() => {
    if (!pages || !pages.a.length || !pages.b.length) return null;
    try { return compareDocs(pagesText(pages.a), pagesText(pages.b), { side, lang: L() }); } catch { return null; }
  }, [pages, side]);
  const obligations = useMemo(() => (pages?.b.length ? findObligations(parseDoc(pagesText(pages.b)), L()) : []), [pages]);
  const partyList = useMemo(() => (pages?.b.length ? findParties(pagesText(pages.b)) : []), [pages]);

  if (cmp === undefined) return <p className="py-24 text-center text-ink/55" role="status">{tx("Carregando análise…", "Loading analysis…")}</p>;
  if (cmp === null) return <div className="px-6 py-20 text-center"><p className="serif text-[26px]">{tx("Análise não encontrada.", "Analysis not found.")}</p><a className="mt-4 inline-block underline" href={`${ciBase(c.ws)}/historico`}>{tx("Ver histórico", "See history")}</a></div>;

  const R = cmp.result;
  const k = an!.counts;
  const total = k.total;
  // Every relevant change is in exactly one of these groups (attention includes the ones that need verification).
  const counts = { risks: k.risks, attention: k.attention + k.verify, favorable: k.favorable, high: k.high, material: k.material, editorial: k.editorial, verify: k.verify };
  const outdated = (R.engine ?? 1) < ENGINE;
  const ocr = [A, B].some((d) => d?.extraction_method === "claude_ocr");
  const limits: string[] = [
    ...[...new Set(R.warnings)].map((w) => (/No numbered clauses/.test(w) ? tx("Não encontramos cláusulas numeradas em uma das versões: a comparação foi feita pelo texto completo e pode não alinhar cláusulas.", "No numbered clauses were found in one version: the texts were compared as a whole and clauses may not align.") : /Page numbers are not available/.test(w) ? tx("Arquivo de texto sem páginas: as referências usam o número da cláusula.", "Plain text without pages: references use clause numbers.") : w)),
    ...(R.stats.uncertain ? [tx(`${R.stats.uncertain} cláusula(s) com pareamento incerto entre as versões. Confira na aba Documentos.`, `${R.stats.uncertain} clause(s) with uncertain alignment. Check them in Documents.`)] : []),
    ...(ocr ? [tx("Pelo menos uma versão foi lida por IA (PDF escaneado ou com imagem). Erros de leitura podem aparecer como diferenças: confira os trechos importantes no original.", "At least one version was read by AI (scanned or image PDF). Reading errors can show up as differences: check important passages against the original.")] : []),
  ];
  const expl = cmp.explanations[side];
  const name = contractName(A?.title ?? B?.title);
  const jump = (f: Finding) => { setTab("changes"); setOpen(f.id); setTimeout(() => document.querySelector(`[data-finding="${f.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80); };
  const toSource = (f: Finding) => { setTab("documents"); setFocusPair(`${f.numA ?? "-"}>${f.numB ?? "-"}`); };
  const numbers = numberRows(fs);
  const tabs: [Tab, string, number | null][] = [["overview", tx("Resumo", "Summary"), null], ["changes", tx("Todas as alterações", "All changes"), total], ["negotiate", tx("Pontos para negociar", "Points to negotiate"), k.negotiate], ["obligations", tx("Obrigações e prazos", "Obligations & deadlines"), obligations.length || null], ["documents", tx("Documentos", "Documents"), null]];

  return (
    <div className="min-h-dvh" data-testid="ci-analysis">
      {/* Header: what is being compared, for whom, and the two actions. */}
      <div className="border-b border-[#2C2F37] px-4 pb-0 pt-5 sm:px-8">
        <div className="mx-auto max-w-[1240px]">
          <nav className="flex items-center gap-2 text-[13.5px] text-ink/55" aria-label="breadcrumb">
            <a href={`${ciBase(c.ws)}/historico`} className="-ml-2 grid h-9 w-9 place-items-center rounded-lg hover:bg-white/[0.06]" aria-label={tx("Voltar ao histórico", "Back to history")}><Icon name="arrowLeft" size={17} /></a>
            <a href={`${ciBase(c.ws)}/historico`} className="hover:text-ink">{tx("Análises", "Analyses")}</a><span>/</span><span className="truncate text-ink/75">{name}</span>
          </nav>
          <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-4">
            <div className="min-w-0 flex-1 basis-[320px]">
              <h1 className="serif text-[26px] leading-[1.12] sm:text-[32px]" data-testid="analysis-title">{name} – {tx("Comparação de versões", "Version comparison")}</h1>
              <p className="mt-1.5 text-[13.5px] text-ink/55" data-testid="analysis-docs">
                <button type="button" onClick={() => setTab("documents")} className="underline-offset-2 hover:text-ink hover:underline" data-testid="see-docs">{A?.title ?? "—"}</button> <span className="text-ink/40">({tx("original", "original")}{A ? ` · ${docLabel(A)}` : ""})</span> → <button type="button" onClick={() => setTab("documents")} className="underline-offset-2 hover:text-ink hover:underline">{B?.title ?? "—"}</button> <span className="text-ink/40">({tx("revisada", "revised")}{B ? ` · ${docLabel(B)}` : ""})</span> · {tx("Analisado em", "Analysed on")} {fmtDate(cmp.created_at)}
              </p>
              {partyList.length > 0 && <p className="mt-1 text-[13.5px] text-ink/55" data-testid="parties">{partyList.map((p, i) => <span key={p.role}>{i > 0 && " · "}{p.role}: <b className="font-medium text-ink/80">{p.name}</b>{side === p.side && <span className="text-[#A8AFFF]"> ({tx("você", "you")})</span>}</span>)}</p>}
            </div>
            <div className="flex min-w-0 flex-wrap items-end gap-2">
              <label className="min-w-0 text-[12px] text-ink/55" htmlFor="ci-side" title={tx("Mudar a perspectiva só muda a interpretação. As diferenças entre os documentos continuam as mesmas.", "Changing perspective only changes the interpretation. The differences between documents stay the same.")}>{tx("Analisar como", "Analyse as")}
                <span className="relative mt-1 block">
                  <select id="ci-side" value={side} onChange={(e) => setSide(e.target.value as Side)} className="h-11 w-full min-w-[190px] appearance-none rounded-xl border border-[#2C2F37] bg-[#17191E] pl-3.5 pr-9 text-[14.5px] font-medium text-ink outline-none focus:border-[#5A66F0] focus:ring-4 focus:ring-[#C3C9FF]/30" data-testid="perspective">
                    {SIDES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </select>
                  <Icon name="chevronDown" size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink/50" />
                </span>
              </label>
              {c.providers.ai && <button type="button" className={btnLine} onClick={() => setAskOpen(true)} data-testid="open-ask"><Icon name="chat" size={17} /> {tx("Perguntar à Clara", "Ask Clara")}</button>}
              <button type="button" className={cx(btnDark, "h-11")} onClick={() => exportPdf({ cmp, side, fs, an: an!, A, B, name, obligations, limits, numbers })} data-testid="export-pdf"><Icon name="download" size={17} /> {tx("Exportar PDF", "Export PDF")}</button>
            </div>
          </div>
          <div className="-mx-4 mt-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            <div className="flex min-w-max gap-1" role="tablist">
              {tabs.map(([t, l, n]) => (
                <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} data-testid={`tab-${t}`}
                  className={cx("-mb-px flex h-11 items-center gap-1.5 border-b-2 px-3 text-[14.5px] transition-colors", tab === t ? "border-[#A8AFFF] font-medium text-ink" : "border-transparent text-ink/60 hover:text-ink")}>{l}{n !== null && <span className={cx("rounded-full px-1.5 text-[12px]", tab === t ? "bg-[#1E2238] text-[#A8AFFF]" : "bg-[#1F2229]")}>{n}</span>}</button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className={cx("mx-auto grid max-w-[1240px] gap-5 px-4 py-5 sm:px-8", askOpen && "2xl:max-w-[1640px] 2xl:grid-cols-[minmax(0,1fr)_380px]")}>
        <section className="min-w-0" aria-label={tx("Resultado", "Result")}>
          {outdated && tab === "overview" && <div className="mb-4" data-testid="outdated"><Alert tone="neutral"><p>{tx("A Clara melhorou a forma de comparar contratos depois desta análise: ela separa comentários de revisão e rodapés do texto do contrato, reconhece subcláusulas e lê cada prazo dentro da própria frase.", "Clara has improved how contracts are compared since this analysis: reviewer comments and footers are kept apart from the contract text, sub-clauses are recognised and each deadline is read inside its own sentence.")}</p>{canWrite(c) && <button type="button" className={cx(btnLine, "mt-3")} onClick={recompute} disabled={refreshing} data-testid="recompute">{refreshing ? tx("Atualizando…", "Updating…") : tx("Atualizar esta análise", "Update this analysis")}</button>}<p className="mt-2 text-[12.5px] text-ink/50">{tx("Usa as páginas já lidas, sem reler os arquivos. A análise atual continua no histórico.", "Uses the pages already read, without reading the files again. The current analysis stays in the history.")}</p></Alert></div>}
          {tab === "overview" && <div className="space-y-5">
            <Summary c={c} side={side} an={an!} expl={expl} explaining={explaining} explainErr={explainErr} onExplain={(refresh) => explain(side, refresh)} total={total} counts={counts} onJump={jump} />
            <Numbers rows={numbers} side={side} onJump={jump} />
            <Overview c={c} cmp={cmp} side={side} fs={fs} expl={expl} explaining={explaining} explainErr={explainErr} onExplain={() => explain(side)} limits={limits} onJump={jump} />
          </div>}
          {tab === "changes" && <Changes cmp={cmp} side={side} fs={fs} open={open} setOpen={setOpen} onSource={toSource} />}
          {tab === "negotiate" && <Negotiate c={c} id={id} name={name} side={side} fs={fs} onJump={jump} />}
          {tab === "obligations" && <Obligations list={obligations} loading={!pages} />}
          {tab === "documents" && <DocumentsCompare stored={R.pairs} full={full?.pairs as Pair[] | undefined} fs={fs} pages={pages} focusPair={focusPair} names={[A?.title ?? tx("Original", "Original"), B?.title ?? tx("Revisada", "Revised")]} />}
        </section>

        {askOpen && <AskForma c={c} cmp={cmp} onClose={() => setAskOpen(false)} />}
      </div>
    </div>
  );
}

// ───────────── O que mudou em números ─────────────
const CAT: Record<string, () => string> = {
  notice: () => tx("Aviso prévio para rescisão", "Termination notice"), advance: () => tx("Antecedência", "Advance notice"), delay: () => tx("Atraso tolerado", "Tolerated delay"),
  payment: () => tx("Prazo de pagamento", "Payment term"), term: () => tx("Vigência", "Contract term"), renewal: () => tx("Renovação", "Renewal"), warranty: () => tx("Garantia", "Warranty"),
  cure: () => tx("Prazo para corrigir", "Cure period"), delivery: () => tx("Prazo de entrega ou atendimento", "Delivery or response time"), retention: () => tx("Guarda e confidencialidade", "Retention and confidentiality"),
  penalty: () => tx("Multa ou juros", "Penalty or interest"), readjust: () => tx("Reajuste", "Price adjustment"), discount: () => tx("Desconto", "Discount"), tax: () => tx("Impostos e retenções", "Taxes and withholdings"),
  cap: () => tx("Limite", "Cap"), sla: () => tx("Nível de serviço", "Service level"), fee: () => tx("Taxa ou comissão", "Fee or commission"), indemnity: () => tx("Indenização", "Indemnity"),
  insurance: () => tx("Seguro", "Insurance"), deposit: () => tx("Caução ou garantia financeira", "Deposit or security"), price: () => tx("Preço", "Price"), other: () => tx("Não identificado pelas regras", "Not identified by the rules"),
};
const KIND_TXT: Record<NumberRow["type"], () => string> = { money: () => tx("Valor", "Amount"), percent: () => tx("Percentual", "Percentage"), duration: () => tx("Prazo", "Period"), date: () => tx("Data", "Date") };
const DIR: Record<NumberRow["direction"], () => string> = { up: () => tx("Aumentou", "Went up"), down: () => tx("Diminuiu", "Went down"), new: () => tx("Não existia", "New"), removed: () => tx("Removido", "Removed"), changed: () => tx("Mudou", "Changed") };
const EFFECT_TONE = { unfavorable: "bad", favorable: "good", review: "note" } as const;
function Numbers({ rows, side, onJump }: { rows: NumberRow[]; side: Side; onJump: (f: Finding) => void }) {
  if (!rows.length) return null;
  const effect = (r: NumberRow) => r.verify ? <span className={cx("rounded-full px-2 py-0.5 text-[12px] font-medium", TONE.note)}>{tx("Verificar", "Verify")}</span> : side === "neutral" || !r.effect ? <span className="text-ink/45">—</span> : <span className={cx("rounded-full px-2 py-0.5 text-[12px] font-medium", TONE[EFFECT_TONE[r.effect]])}>{effectLabel(r.effect)}</span>;
  return (
    <section className="min-w-0 rounded-[22px] border border-[#2C2F37] bg-[#15171C] p-4 sm:p-5" data-testid="numbers">
      <h2 className="text-[21px] font-medium tracking-[-0.02em]">{tx("O que mudou em números", "What changed in numbers")}</h2>
      <p className="mt-1 text-[13px] text-ink/55">{tx("Valores, percentuais, prazos e datas que são diferentes entre as versões, como estão escritos no contrato. Nada é calculado.", "Amounts, percentages, periods and dates that differ between the versions, as written in the contract. Nothing is calculated.")}</p>
      <div className="mt-3 hidden overflow-hidden rounded-2xl border border-[#2C2F37] md:block">
        <table className="w-full text-left text-[14px]">
          <thead className="bg-[#1F2229] text-[12.5px] text-ink/55"><tr>{[tx("O que é", "What it is"), tx("Antes", "Before"), tx("Depois", "After"), tx("Mudança", "Change"), side === "neutral" ? "" : tx("Para você", "For you"), tx("Cláusula", "Clause")].map((h, i) => <th key={i} className="px-4 py-2.5 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-[#2C2F37]">{rows.map((r) => (
            <tr key={r.key} className="align-top" data-testid="number-row">
              <td className="px-4 py-3"><b className="font-medium">{CAT[r.cat]?.() ?? r.cat}</b><small className="block text-[12px] text-ink/45">{KIND_TXT[r.type]()}</small></td>
              <td className="px-4 py-3 text-ink/70">{r.from ?? "—"}</td>
              <td className="px-4 py-3 font-medium">{r.to ?? "—"}</td>
              <td className="px-4 py-3 text-ink/70">{DIR[r.direction]()}</td>
              <td className="px-4 py-3">{effect(r)}</td>
              <td className="px-4 py-3"><button type="button" onClick={() => onJump(r.finding)} className="text-left text-[13px] text-[#A8AFFF] hover:underline">{clauseRef(r.finding) || tx("Ver alteração", "See change")}</button></td>
            </tr>))}</tbody>
        </table>
      </div>
      <ul className="mt-3 space-y-2 md:hidden">{rows.map((r) => (
        <li key={r.key} className="rounded-2xl border border-[#2C2F37] bg-[#17191E] p-3.5 text-[14px]" data-testid="number-row">
          <div className="flex items-start justify-between gap-2"><b className="font-medium">{CAT[r.cat]?.() ?? r.cat}</b>{effect(r)}</div>
          <p className="mt-1.5"><span className="text-ink/60">{r.from ?? "—"}</span> <Icon name="arrowRight" size={14} className="inline text-ink/40" /> <b className="font-medium">{r.to ?? "—"}</b></p>
          <button type="button" onClick={() => onJump(r.finding)} className="mt-1.5 text-left text-[12.5px] text-[#A8AFFF] hover:underline">{clauseRef(r.finding) || tx("Ver alteração", "See change")}</button>
        </li>))}</ul>
    </section>
  );
}

// ───────────── Resumo (sempre visível) ─────────────
function Summary({ c, side, an, expl, explaining, explainErr, onExplain, total, counts, onJump }: { c: AgentCtx; side: Side; an: Analysis; expl?: Expl; explaining: boolean; explainErr: string; onExplain: (refresh?: boolean) => void; total: number; counts: { high: number; risks: number; attention: number; favorable: number; material: number; editorial: number; verify: number }; onJump: (f: Finding) => void }) {
  const kpis: [IconName, number, string, string][] = side === "neutral"
    ? [["file", total, tx("Alterações", "Changes"), "text-[#0E1014]"], ["alert", counts.high, tx("Impacto alto", "High impact"), "text-[#B3541E]"]]
    : [["file", total, tx("Alterações", "Changes"), "text-[#0E1014]"], ["alert", counts.risks, tx("Podem prejudicar", "May harm you"), "text-[#B3261E]"], ["scale", counts.attention, tx("Pontos de atenção", "Attention points"), "text-[#8a5a10]"], ["checkCircle", counts.favorable, tx("Alterações favoráveis", "Favourable changes"), "text-[#3E6B2E]"]];
  const structured = expl?.v === 2;
  const legacy = expl && !structured ? expl : null;
  const cut = legacy ? legacyIncomplete(legacy.explanation) : false;
  const byAi = structured && an.summaryBasis === "ai";
  return (
    <section className="ci-light grid min-w-0 gap-5 rounded-[24px] bg-[#F1EEE7] p-5 text-[#0E1014] sm:p-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]" data-testid="summary">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[22px] font-medium tracking-[-0.02em]">{tx("Resumo executivo", "Executive summary")}</h2>
          <span className="rounded-full bg-[#E3EDD8] px-2.5 py-0.5 text-[12px] text-[#3E6B2E]" data-testid="summary-basis">{byAi ? tx("IA conferida com o texto", "AI checked against the text") : tx("Pelas regras de comparação", "By the comparison rules")} · {sideInfo(side).label}</span>
        </div>
        <p className="mt-3 text-[15.5px] leading-relaxed" data-testid="summary-text">{an.summary}</p>
        {an.top.length > 0 && <ul className="mt-3 space-y-1.5" data-testid="summary-top">{an.top.slice(0, 4).map((f) => <li key={f.key}><button type="button" onClick={() => onJump(f)} className="group flex w-full items-baseline gap-2 text-left text-[14.5px]"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#5A66F0]" /><span className="min-w-0"><b className="font-medium group-hover:underline">{f.headline}</b><small className="block text-[12.5px] text-[#6b6b66]">{clauseRef(f)}</small></span></button></li>)}</ul>}
        {an.conflicts.length > 0 && <p className="mt-3 rounded-xl bg-[#F6E7C8] px-3 py-2 text-[13.5px] text-[#6b4a0c]" data-testid="conflicts">{tx(`${an.conflicts.length === 1 ? "1 ponto precisa" : `${an.conflicts.length} pontos precisam`} de verificação: a leitura da IA e a das regras não coincidiram, então nenhuma conclusão foi tirada.`, `${an.conflicts.length === 1 ? "1 point needs" : `${an.conflicts.length} points need`} verification: the AI reading and the rules did not agree, so no conclusion was drawn.`)}</p>}
        <div className="mt-3">
          {explaining ? <div className="flex items-center gap-4" data-testid="explain-progress"><PagesLoader /><p className="text-[14.5px] text-ink/65">{tx("Avaliando riscos e impactos com IA", "Assessing risks and impacts with AI")}<Dots /><small className="block text-[12.5px] text-ink/50">{tx("A IA lê as cláusulas alteradas. Cada conclusão é conferida com o texto antes de aparecer aqui.", "The AI reads the changed clauses. Each conclusion is checked against the text before it appears here.")}</small></p></div>
            : structured ? <p className="text-[11.5px] text-[#6b6b66]">{tx("Leitura da IA", "AI reading")} ({expl!.model}){an.dropped > 0 ? ` · ${tx(`${an.dropped} ${an.dropped === 1 ? "afirmação descartada" : "afirmações descartadas"} por não bater com o texto`, `${an.dropped} ${an.dropped === 1 ? "statement" : "statements"} discarded for not matching the text`)}` : ""}. {tx("Não é aconselhamento jurídico.", "Not legal advice.")}</p>
            : <div>
                {legacy && <div className="mb-3" data-testid="legacy-summary">{cut
                  ? <Alert tone="warn">{tx("O resumo da IA desta análise ficou incompleto e não é mostrado como concluído.", "The AI summary of this analysis was left incomplete and is not shown as finished.")}</Alert>
                  : <details className="rounded-xl bg-white/60 px-3 py-2"><summary className="cursor-pointer text-[13px] font-medium text-[#4a4a47]">{tx("Ver o resumo anterior da IA", "See the earlier AI summary")}</summary><div className="mt-2"><Cited text={legacy.explanation} citations={legacy.citations} model={legacy.model} compact /></div></details>}</div>}
                {explainErr && <div className="mb-3"><Alert>{explainErr}</Alert></div>}
                {c.providers.ai ? (canWrite(c) && <button type="button" className={cx(btnDark, "h-11")} onClick={() => onExplain(Boolean(legacy))} data-testid="explain"><Icon name="sparkle" size={16} /> {legacy ? tx("Gerar novo resumo com IA", "Generate a new AI summary") : tx("Pedir a leitura da IA", "Ask for the AI reading")}</button>)
                  : <p className="text-[13px] text-[#6b6b66]">{tx("IA não configurada neste ambiente.", "AI isn't configured here.")}</p>}
              </div>}
        </div>
      </div>
      <div className="min-w-0" data-testid="counts">
        <dl className={cx("grid gap-px overflow-hidden rounded-2xl", kpis.length === 4 ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4" : "grid-cols-2")}>
          {kpis.map(([ic, n, l, cls]) => <div key={l} className="border-[#0E1014]/10 p-3 sm:border-l sm:first:border-0"><Icon name={ic} size={18} className={cls} /><dd className="mt-2 text-[30px] font-medium leading-none tabular-nums">{n}</dd><dt className="mt-1 text-[13px] leading-tight text-[#4a4a47]">{l}</dt></div>)}
        </dl>
        <p className="mt-2 text-[12px] text-[#6b6b66]" data-testid="counts-note">{total === 0 ? tx("Não encontramos diferenças de texto entre as versões.", "No textual differences between the versions.") : tx(`${counts.material} ${counts.material === 1 ? "relevante" : "relevantes"} e ${counts.editorial} ${counts.editorial === 1 ? "editorial" : "editoriais"}${counts.verify ? ` · ${counts.verify} para verificar` : ""}. Os mesmos números valem para as abas e para o PDF.`, `${counts.material} relevant and ${counts.editorial} editorial${counts.verify ? ` · ${counts.verify} to verify` : ""}. The same numbers apply to the tabs and the PDF.`)}</p>
      </div>
    </section>
  );
}

// ───────────── Visão geral ─────────────
const CAT_ICON: [RegExp, IconName][] = [[/pagamento|payment|pre[çc]o|price|valor/i, "calendar"], [/garantia|warrant/i, "shield"], [/responsab|liabil|multa|penal/i, "coins"], [/plant|suporte|support|servi/i, "headset"], [/rescis|termin|prazo|deadline/i, "clock"]];
const iconFor = (f: Finding): IconName => (CAT_ICON.find(([r]) => r.test(`${f.category ?? ""} ${f.title}`))?.[1] ?? "file");

function Overview({ cmp, side, fs, limits, onJump }: { c: AgentCtx; cmp: Cmp; side: Side; fs: Finding[]; expl?: Expl; explaining: boolean; explainErr: string; onExplain: () => void; limits: string[]; onJump: (f: Finding) => void }) {
  const focusLabels = FOCUS.filter((f) => cmp.focus.includes(f.id)).map((f) => f.label);
  fs = fs.filter((x) => x.material !== false);
  const [sel, setSel] = useState<string | null>(fs[0]?.id ?? null);
  const f = fs.find((x) => x.id === sel) ?? fs[0];
  const p = f ? pairOf(cmp.result.pairs, f) : undefined;
  const t = f ? classify(f, side).tone : "muted";
  return (
    <div className="space-y-5" data-testid="overview">
      {(focusLabels.length > 0 || cmp.concerns) && <p className="rounded-2xl bg-[#1E2238] px-4 py-3 text-[14px] text-[#A8AFFF]"><b className="font-semibold">{tx("Você pediu atenção a:", "You asked to focus on:")}</b> {[focusLabels.join(", "), cmp.concerns ? `“${cmp.concerns}”` : ""].filter(Boolean).join(" · ")}</p>}
      {limits.length > 0 && <section className="space-y-2" data-testid="limits"><h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink/50">{tx("Limitações desta análise", "Limitations of this analysis")}</h3>{limits.map((l) => <Alert key={l} tone="warn">{l}</Alert>)}</section>}
      {fs.length === 0 ? <p className="rounded-2xl border border-dashed border-[#2C2F37] px-5 py-8 text-center text-[14.5px] text-ink/60">{tx("Nenhuma mudança relevante encontrada pelas regras.", "No relevant change found by the rules.")}</p> : (
        <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <section className="min-w-0 rounded-[22px] border border-[#2C2F37] bg-[#15171C] p-4 sm:p-5">
            <h2 className="text-[21px] font-medium tracking-[-0.02em]">{tx("Principais alterações", "Key changes")}</h2>
            <ul className="mt-3 grid grid-cols-1 gap-2 [&>li]:min-w-0">
              {fs.slice(0, 5).map((x) => (
                <li key={x.id}><button type="button" onClick={() => setSel(x.id)} aria-pressed={f?.id === x.id} data-testid="key-change" className={cx("flex w-full min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap rounded-2xl border px-3.5 py-3 text-left transition-colors", f?.id === x.id ? "border-[#A9C994] bg-[#1A2018]" : "border-[#2C2F37] bg-[#17191E] hover:border-[#3A3E48]")}>
                  <Icon name={iconFor(x)} size={19} className="shrink-0 text-ink/70" />
                  <span className="min-w-0 flex-1"><b className="block text-[14.5px] font-medium">{changeTitle(x)}</b><small className="block truncate text-[13px] text-ink/60">{clauseRef(x)}</small></span>
                  <Badge f={x} side={side} />
                  <Icon name="chevronRight" size={16} className="shrink-0 text-ink/45" />
                </button></li>
              ))}
            </ul>
            {fs.length > 5 && <button type="button" onClick={() => onJump(fs[5])} className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink/80 hover:text-ink">{tx(`Ver todas as ${fs.length} alterações`, `See all ${fs.length} changes`)} <Icon name="arrowRight" size={15} /></button>}
          </section>
          {f && <section className="min-w-0 rounded-[22px] border border-[#2C2F37] bg-[#15171C] p-4 sm:p-5" data-testid="key-change-detail">
            <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-[20px] font-medium tracking-[-0.02em]">{changeTitle(f)}</h2><Badge f={f} side={side} /></div>
            <p className="mt-1 text-[13.5px] text-ink/60">{clauseRef(f)}</p>
            {p && <div className="mt-4 grid items-stretch gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              {(["a", "b"] as const).map((w, k) => { const cl = w === "a" ? p.a : p.b; return [
                k === 1 && <span key="arrow" className="hidden self-center text-ink/50 sm:block"><Icon name="arrowRight" size={18} /></span>,
                <div key={w} className={cx("rounded-2xl p-3.5", w === "a" ? "bg-[#1F2229]" : "bg-[#1A2018]")}>
                  <span className="inline-block rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[12px]">{w === "a" ? tx("Versão original", "Original version") : tx("Versão revisada", "Revised version")}{cl?.page ? ` · p. ${cl.page}` : ""}</span>
                  <p className="mt-2 line-clamp-6 text-[13.5px] leading-relaxed text-ink/85">{!cl ? <span className="italic text-ink/50">{w === "a" ? tx("Não existia na versão original.", "Not in the original version.") : tx("Removida na versão revisada.", "Removed in the revised version.")}</span> : p.ops ? <Highlighted ops={p.ops} which={w} /> : cl.text}</p>
                </div>]; })}
            </div>}
            <div className="mt-4 border-t border-[#2C2F37] pt-4"><p className="flex items-center gap-2 text-[15px] font-medium"><Icon name="info" size={17} /> {tx("Impacto", "Impact")} <span className="text-[12px] font-normal text-ink/45">· {f.basis === "ai" ? tx("leitura da IA conferida com o texto", "AI reading checked against the text") : tx("por regras", "rule-based")}</span></p><p className="mt-1 text-[14px] leading-relaxed text-ink/80">{f.impact}</p></div>
            {f.negotiate && <div className={cx("mt-4 rounded-2xl border p-4", t === "good" ? "border-[#2C2F37] bg-[#17191E]" : "border-[#3D5A33] bg-[#1A2018]")} data-testid="clara-suggestion"><p className="flex items-center gap-2 text-[15px] font-medium"><Icon name="sparkle" size={16} className="text-[#A9C994]" /> {tx("Sugestão da Clara", "Clara's suggestion")}</p><p className="mt-1 text-[14px] leading-relaxed text-ink/85">{f.negotiate}</p></div>}
            <button type="button" onClick={() => onJump(f)} className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#A8AFFF] hover:underline">{tx("Ver detalhe e fonte", "See detail and source")} <Icon name="arrowRight" size={15} /></button>
          </section>}
        </div>
      )}
    </div>
  );
}

// ───────────── Alterações ─────────────
const pairOf = (pairs: Pair[], f: Finding) => pairs.find((p) => (p.a?.num ?? null) === (f.numA ?? null) && (p.b?.num ?? null) === (f.numB ?? null));

function Changes({ cmp, side, fs, open, setOpen, onSource }: { cmp: Cmp; side: Side; fs: Finding[]; open: string | null; setOpen: (id: string | null) => void; onSource: (f: Finding) => void }) {
  const [filter, setFilter] = useState("all");
  const [cat, setCat] = useState("");
  const tone = (f: Finding) => classify(f, side).tone;
  const opts: [string, string][] = side === "neutral"
    ? [["all", tx("Todos", "All")], ["high", tx("Impacto alto", "High impact")], ["medium", tx("Impacto médio", "Medium impact")], ["low", tx("Impacto baixo", "Low impact")]]
    : [["all", tx("Todos", "All")], ["bad", tx("Risco alto", "High risk")], ["warn", tx("Risco médio", "Medium risk")], ["note", tx("Atenção", "Attention")], ["good", tx("Favorável", "Favourable")]];
  const match = (f: Finding, k: string) => k === "all" || (side === "neutral" ? f.severity === k : tone(f) === k);
  const cats = [...new Set(fs.map((f) => f.category).filter(Boolean))] as string[];
  const all = fs;
  const editorial = all.filter((f) => f.material === false);
  fs = all.filter((f) => f.material !== false);
  const [showEditorial, setShowEditorial] = useState(false);
  useEffect(() => { if (open && editorial.some((f) => f.id === open)) setShowEditorial(true); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = [...fs.filter((f) => match(f, filter) && (!cat || f.category === cat)), ...(showEditorial && filter === "all" && !cat ? editorial : [])];
  useEffect(() => { if (open === null && fs[0]) setOpen(fs[0].id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-testid="changes">
      <div className="flex flex-wrap items-center gap-2">
        {opts.map(([k, l]) => { const n = fs.filter((f) => match(f, k)).length; return <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)} className={cx("h-10 rounded-full border px-3.5 text-[13.5px]", filter === k ? "border-[#8F98FF] bg-[#1E2238] font-medium" : "border-[#2C2F37] bg-[#17191E] text-ink/70")} data-testid={`filter-${k}`}>{l} ({n})</button>; })}
        {cats.length > 1 && <select aria-label={tx("Categoria", "Category")} value={cat} onChange={(e) => setCat(e.target.value)} className="h-10 rounded-full border border-[#2C2F37] bg-[#17191E] px-3 text-[13.5px]"><option value="">{tx("Todas as categorias", "All categories")}</option>{cats.map((x) => <option key={x}>{x}</option>)}</select>}
      </div>
      <p className="mt-3 text-[12.5px] text-ink/50" data-testid="changes-note">{tx(`${fs.length} ${fs.length === 1 ? "alteração relevante" : "alterações relevantes"} e ${editorial.length} ${editorial.length === 1 ? "editorial" : "editoriais"}. As diferenças vêm da comparação de texto; impacto e ponto de negociação são interpretação.`, `${fs.length} relevant ${fs.length === 1 ? "change" : "changes"} and ${editorial.length} editorial. Differences come from the text comparison; impact and negotiation points are interpretation.`)}</p>
      <ol className="mt-3 space-y-3">
        {shown.map((f, i) => {
          const p = pairOf(cmp.result.pairs, f);
          const isOpen = open === f.id;
          const t = classify(f, side).tone;
          return (
            <li key={f.id} data-finding={f.id} className="scroll-mt-4 overflow-hidden rounded-[20px] border border-[#2C2F37] bg-[#17191E]" data-testid="finding">
              <button type="button" onClick={() => setOpen(isOpen ? null : f.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-4 py-3.5 text-left sm:px-5">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#2C2F37] text-[13px] font-medium text-ink/60">{i + 1}</span>
                <span className="min-w-0 flex-1"><b className="serif block text-[17px] font-semibold leading-snug" data-testid="finding-title">{changeTitle(f)}</b><small className="block truncate text-[13px] text-ink/55">{clauseRef(f) || clauseTitle(f)}</small></span>
                <Badge f={f} side={side} />
                <Icon name="chevronDown" size={18} className={cx("shrink-0 text-ink/45 transition-transform", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="anim-rise space-y-3 border-t border-[#2C2F37] px-4 pb-5 pt-4 sm:px-5" data-testid="finding-detail">
                  {p && (
                    <div className="grid gap-3 md:grid-cols-2">
                      {(["a", "b"] as const).map((w) => { const cl = w === "a" ? p.a : p.b; return (
                        <div key={w} className={cx("rounded-2xl border p-4", w === "a" ? "border-[#2C2F37] bg-[#1F2229]" : "border-[#2C2F37] bg-[#1E2238]")}>
                          <p className="text-[12.5px] font-medium text-ink/55">{w === "a" ? tx("Versão original", "Original version") : tx("Versão revisada", "Revised version")}{cl ? ` · §${cl.num}${cl.page ? ` · p. ${cl.page}` : ""}` : ""}</p>
                          <p className="mt-1.5 text-[14.5px] leading-relaxed">{!cl ? <span className="italic text-ink/50">{w === "a" ? tx("Não existia na versão original.", "Not in the original version.") : tx("Removida na versão revisada.", "Removed in the revised version.")}</span> : p.ops ? <Highlighted ops={p.ops} which={w} /> : <mark className={cx("rounded px-0.5", w === "a" ? "bg-[#5A2A22]" : "bg-[#2A3160]")}>{cl.text}</mark>}</p>
                        </div>); })}
                    </div>
                  )}
                  <div className={cx("rounded-2xl p-4", t === "bad" ? "bg-[#3A2420]" : t === "good" ? "bg-[#1E2238]" : "bg-[#3A3020]")}>
                    <p className="flex flex-wrap items-center gap-2"><b className="serif text-[16px] font-semibold">{sideInfo(side).impact}</b>{side !== "neutral" && <span className={cx("rounded-full px-2 py-0.5 text-[12px] font-medium", TONE[t])}>{effectLabel(f.effect)}</span>}<span className="text-[12px] text-ink/45">{f.basis === "ai" ? tx("leitura da IA conferida com o texto", "AI reading checked against the text") : tx("interpretação por regras", "rule-based interpretation")}</span></p>
                    <p className="mt-1 text-[14.5px] leading-relaxed">{f.impact}</p>
                    {(f as AFinding).note && <p className="mt-2 text-[13px] text-ink/70" data-testid="finding-note">{(f as AFinding).note}</p>}
                  </div>
                  <dl className="grid gap-3 text-[14px] sm:grid-cols-[1fr_auto]">
                    <div><dt className="text-[12.5px] font-medium text-ink/55">{tx("Mudança objetiva", "Objective change")}</dt><dd className="mt-0.5">{f.what}</dd></div>
                    {f.category && <div><dt className="text-[12.5px] font-medium text-ink/55">{tx("Classificação", "Category")}</dt><dd className="mt-1"><span className="rounded-full bg-[#1F2229] px-2.5 py-1 text-[12.5px]">{f.category}</span></dd></div>}
                  </dl>
                  {f.negotiate && <div className="rounded-2xl border border-[#2C2F37] p-4"><p className="text-[12.5px] font-medium text-ink/55">{tx("Ponto para revisar ou negociar", "Point to review or negotiate")}</p><p className="mt-0.5 text-[14.5px]">{f.negotiate}</p></div>}
                  <div className="flex flex-wrap items-center gap-2 text-[13px]">
                    <span className="text-ink/55">{tx("Fonte:", "Source:")}</span>
                    {[f.refA, f.refB].filter(Boolean).map((r) => <button key={r} type="button" onClick={() => onSource(f)} className="rounded-full border border-[#2C2F37] bg-[#17191E] px-3 py-1.5 text-[13px] hover:border-[#A8AFFF]" data-testid="source-ref">{r}</button>)}
                  </div>
                </div>
              )}
            </li>
          );
        })}
        {!shown.length && <li className="rounded-2xl border border-dashed border-[#2C2F37] px-5 py-8 text-center text-[14.5px] text-ink/60">{tx("Nada neste filtro.", "Nothing in this filter.")}</li>}
      </ol>
      {editorial.length > 0 && filter === "all" && !cat && <button type="button" onClick={() => setShowEditorial(!showEditorial)} aria-expanded={showEditorial} className={cx(btnGhost, "mt-3")} data-testid="toggle-editorial"><Icon name="chevronDown" size={16} className={cx("transition-transform", showEditorial && "rotate-180")} /> {showEditorial ? tx("Ocultar alterações editoriais", "Hide editorial changes") : tx(`Ver ${editorial.length} ${editorial.length === 1 ? "alteração editorial" : "alterações editoriais"} (formatação, grafia, marcadores)`, `See ${editorial.length} editorial ${editorial.length === 1 ? "change" : "changes"} (formatting, spelling, placeholders)`)}</button>}
    </div>
  );
}

// ───────────── Pontos para negociar ─────────────
function Negotiate({ c, id, name, side, fs: allFs, onJump }: { c: AgentCtx; id: string; name: string; side: Side; fs: AFinding[]; onJump: (f: Finding) => void }) {
  let fs = allFs.filter((f) => f.material !== false);
  // Same rule as the counter on the tab: not favourable, and with something concrete to ask for.
  const points = fs.filter((f) => f.effect !== "favorable" && Boolean(f.negotiate));
  const rest = fs.filter((f) => !points.includes(f));
  const noAsk = rest.filter((f) => f.effect !== "favorable");
  const good = rest.filter((f) => f.effect === "favorable");
  const [more, setMore] = useState(false);
  // Negotiation assistant: a draft written from the ticked points, for the person to copy and send themselves.
  const [off, setOff] = useState<Set<string>>(new Set());
  const [tone, setTone] = useState<"friendly" | "firm">("friendly");
  const [channel, setChannel] = useState<"email" | "whatsapp">("email");
  const [draft, setDraft] = useState<{ subject: string; message: string; model: string; n: number } | null>(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(""); const [copied, setCopied] = useState(false);
  const chosen = points.filter((f) => !off.has(f.key));
  useEffect(() => { setDraft(null); setErr(""); }, [side]);
  const write = async () => {
    setBusy(true); setErr(""); setCopied(false);
    try {
      const r = await c.client.post<{ subject: string; message: string; model: string; points: string[] }>("/api/ci/compare", { comparisonId: id, side, language: lang(), negotiate: { keys: chosen.map((f) => f.key), tone, channel, contract: name } });
      setDraft({ subject: r.subject, message: r.message, model: r.model, n: r.points.length });
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const copy = async () => { if (!draft) return; try { await navigator.clipboard.writeText(draft.subject ? `${tx("Assunto", "Subject")}: ${draft.subject}\n\n${draft.message}` : draft.message); setCopied(true); } catch { setErr(tx("Não foi possível copiar. Selecione o texto e copie manualmente.", "Could not copy. Select the text and copy it manually.")); } };
  const sel = "h-10 rounded-xl border border-[#2C2F37] bg-[#17191E] px-3 text-[14px]";
  const row = (f: Finding) => (
    <li key={f.id} className="px-4 py-3.5 sm:px-5"><div className="flex items-start gap-3"><button type="button" onClick={() => onJump(f)} className="min-w-0 flex-1 text-left"><b className="block text-[15px] font-medium hover:underline">{changeTitle(f)}</b><small className="block text-[12.5px] text-ink/50">{clauseRef(f)}</small></button><Badge f={f} side={side} /></div><p className="mt-1 text-[13.5px] leading-relaxed text-ink/70">{f.impact}</p></li>
  );
  return (
    <div className="space-y-5" data-testid="negotiate">
      <p className="text-[13px] text-ink/55">{tx(`Na ordem de importância para: ${sideInfo(side).label}. São pontos para você levar à conversa, não aconselhamento jurídico, e não dizem se o contrato é seguro para assinar.`, `In order of importance for: ${sideInfo(side).label}. These are points to take to the conversation, not legal advice, and they do not say whether the contract is safe to sign.`)}</p>
      {!points.length ? <p className="rounded-2xl border border-dashed border-[#2C2F37] px-5 py-8 text-center text-[14.5px] text-ink/60" data-testid="negotiate-empty">{tx("Pelas regras, nenhuma alteração desta versão pede negociação.", "By the rules, no change in this version calls for negotiation.")}</p> : (
        <ol className="space-y-3">{points.map((f, i) => (
          <li key={f.id} className="rounded-[20px] border border-[#2C2F37] bg-[#17191E] p-4 sm:p-5" data-testid="negotiate-point">
            <div className="flex items-start gap-3">
              {c.providers.ai && canWrite(c) ? <input type="checkbox" checked={!off.has(f.key)} onChange={() => setOff((p) => { const n = new Set(p); if (n.has(f.key)) n.delete(f.key); else n.add(f.key); return n; })} aria-label={tx("Incluir na mensagem", "Include in the message")} className="mt-1.5 h-4 w-4 shrink-0 accent-[#C3C9FF]" data-testid="negotiate-pick" />
                : <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#2C2F37] text-[13px] font-medium text-ink/60">{i + 1}</span>}
              <div className="min-w-0 flex-1"><h3 className="serif text-[17px] font-semibold leading-snug">{changeTitle(f)}</h3><p className="text-[13px] text-ink/55">{clauseRef(f)}</p></div>
              <Badge f={f} side={side} />
            </div>
            <dl className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl bg-[#1F2229] p-3.5"><dt className="text-[12.5px] font-medium text-ink/55">{tx("Por que importa", "Why it matters")}</dt><dd className="mt-1 text-[14px] leading-relaxed">{f.impact}</dd></div>
              <div className="rounded-2xl border border-[#3D5A33] bg-[#1A2018] p-3.5"><dt className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#A9C994]"><Icon name="sparkle" size={14} /> {tx("O que pedir", "What to ask for")}</dt><dd className="mt-1 text-[14px] leading-relaxed">{f.negotiate}</dd></div>
            </dl>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-ink/45"><span>{f.basis === "ai" ? tx("Leitura da IA conferida com o texto", "AI reading checked against the text") : tx("Interpretação por regras", "Rule-based interpretation")}</span><button type="button" onClick={() => onJump(f)} className="inline-flex items-center gap-1 font-medium text-[#A8AFFF] hover:underline">{tx("Ver o texto antes e depois", "See the text before and after")} <Icon name="arrowRight" size={14} /></button></p>
          </li>))}</ol>
      )}
      {points.length > 0 && c.providers.ai && canWrite(c) && (
        <section className="rounded-[22px] border border-[#3D5A33] bg-[#1A2018] p-4 sm:p-5" data-testid="negotiate-assistant">
          <h2 className="flex items-center gap-2 text-[18px] font-medium"><Icon name="sparkle" size={17} className="text-[#A9C994]" /> {tx("Rascunho da mensagem de negociação", "Negotiation message draft")}</h2>
          <p className="mt-1 text-[13.5px] text-ink/65">{tx("A Clara escreve a mensagem a partir dos pontos marcados acima, e só deles. Você revisa, copia e envia: a Clara não envia nada.", "Clara writes the message from the points ticked above, and only those. You review, copy and send it: Clara sends nothing.")}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select className={sel} value={channel} onChange={(e) => setChannel(e.target.value as typeof channel)} aria-label={tx("Canal", "Channel")} data-testid="negotiate-channel"><option value="email">{tx("Para e-mail", "For e-mail")}</option><option value="whatsapp">{tx("Para WhatsApp", "For WhatsApp")}</option></select>
            <select className={sel} value={tone} onChange={(e) => setTone(e.target.value as typeof tone)} aria-label={tx("Tom", "Tone")} data-testid="negotiate-tone"><option value="friendly">{tx("Tom cordial", "Cordial tone")}</option><option value="firm">{tx("Tom firme", "Firm tone")}</option></select>
            <button type="button" className={cx(btnDark, "h-10")} disabled={busy || !chosen.length} onClick={write} data-testid="negotiate-write"><Icon name="edit" size={16} /> {busy ? tx("Escrevendo…", "Writing…") : draft ? tx("Escrever de novo", "Write again") : tx(`Escrever com ${chosen.length} ${chosen.length === 1 ? "ponto" : "pontos"}`, `Write with ${chosen.length} ${chosen.length === 1 ? "point" : "points"}`)}</button>
          </div>
          {busy && <div className="mt-3 flex items-center gap-3" data-testid="negotiate-progress"><PagesLoader className="h-9 w-11" /><p className="text-[14px] text-ink/65">{tx("Escrevendo e conferindo com o texto do contrato", "Writing and checking against the contract text")}<Dots /></p></div>}
          {err && <div className="mt-3"><Alert>{err}</Alert></div>}
          {draft && !busy && <div className="mt-4" data-testid="negotiate-draft">
            {draft.subject && <p className="text-[13.5px]"><span className="text-ink/55">{tx("Assunto", "Subject")}:</span> <b className="font-medium">{draft.subject}</b></p>}
            <textarea value={draft.message} onChange={(e) => { setDraft({ ...draft, message: e.target.value }); setCopied(false); }} rows={Math.min(22, Math.max(8, draft.message.split("\n").length + 3))} className="mt-2 block w-full resize-y rounded-2xl border border-[#2C2F37] bg-[#15171C] p-4 text-[14.5px] leading-relaxed outline-none focus:border-[#8F98FF]" aria-label={tx("Mensagem", "Message")} data-testid="negotiate-text" />
            <div className="mt-2 flex flex-wrap items-center gap-3"><button type="button" className={btnLine} onClick={copy} data-testid="negotiate-copy"><Icon name={copied ? "check" : "copy"} size={16} /> {copied ? tx("Copiado", "Copied") : tx("Copiar mensagem", "Copy message")}</button>
              <span className="text-[12px] text-ink/50">{tx(`Rascunho da IA (${draft.model}) com ${draft.n} ${draft.n === 1 ? "ponto" : "pontos"}, conferido com o contrato. Você pode editar aqui antes de copiar. Não fica salvo e não é aconselhamento jurídico.`, `AI draft (${draft.model}) with ${draft.n} ${draft.n === 1 ? "point" : "points"}, checked against the contract. You can edit it here before copying. It is not saved and is not legal advice.`)}</span></div>
          </div>}
        </section>
      )}
      {noAsk.length > 0 && <section data-testid="negotiate-check">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold"><Icon name="info" size={18} className="text-[#ECC77F]" /> {tx("Para conferir, sem pedido sugerido", "To check, with no suggested ask")} <span className="text-ink/45">({noAsk.length})</span></h2>
        <ul className="mt-3 divide-y divide-[#2C2F37] overflow-hidden rounded-[20px] border border-[#2C2F37] bg-[#17191E]">{noAsk.map(row)}</ul>
      </section>}
      {good.length > 0 && <section data-testid="negotiate-good">
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="flex items-center gap-2 text-[16px] font-semibold"><Icon name="checkCircle" size={18} className="text-[#A8AFFF]" /> {tx("Favoráveis a você: nada a pedir", "Favourable to you: nothing to ask")} <span className="text-ink/45">({good.length})</span><Icon name="chevronDown" size={16} className={cx("text-ink/45 transition-transform", more && "rotate-180")} /></button>
        {more && <ul className="mt-3 divide-y divide-[#2C2F37] overflow-hidden rounded-[20px] border border-[#2C2F37] bg-[#17191E]">{good.map(row)}</ul>}
      </section>}
    </div>
  );
}

// ───────────── Obrigações e prazos ─────────────
function Obligations({ list, loading }: { list: Obligation[]; loading: boolean }) {
  const [who, setWho] = useState("");
  const partiesList = [...new Set(list.map((o) => o.party ?? tx("Não especificada", "Not specified")))];
  const shown = list.filter((o) => !who || (o.party ?? tx("Não especificada", "Not specified")) === who);
  const ref = (o: Obligation) => `§${o.num}${o.page ? ` · p. ${o.page}` : ""}`;
  if (loading) return <p className="py-10 text-center text-ink/55">{tx("Carregando…", "Loading…")}</p>;
  return (
    <div data-testid="obligations">
      <p className="text-[13.5px] text-ink/60">{tx("Obrigações e prazos escritos na versão revisada, extraídos por regras. Só listamos o prazo quando ele está no texto; nenhuma data é calculada.", "Obligations and deadlines written in the revised version, extracted by rules. A deadline is listed only when the text states it; no date is calculated.")}</p>
      {partiesList.length > 1 && <div className="mt-3 flex flex-wrap gap-2">{["", ...partiesList].map((p) => <button key={p || "all"} type="button" aria-pressed={who === p} onClick={() => setWho(p)} className={cx("h-10 rounded-full border px-3.5 text-[13.5px]", who === p ? "border-[#8F98FF] bg-[#1E2238] font-medium" : "border-[#2C2F37] bg-[#17191E] text-ink/70")}>{p || tx("Todas as partes", "All parties")}</button>)}</div>}
      {!shown.length ? <p className="mt-4 rounded-2xl border border-dashed border-[#2C2F37] px-5 py-8 text-center text-[14.5px] text-ink/60">{tx("Não encontramos obrigações ou prazos escritos de forma reconhecível.", "No recognisable obligations or deadlines found.")}</p> : (
        <>
          <div className="mt-4 hidden overflow-hidden rounded-[20px] border border-[#2C2F37] bg-[#17191E] md:block">
            <table className="w-full text-left text-[14px]">
              <thead className="bg-[#1F2229] text-[12.5px] text-ink/55"><tr>{[tx("Obrigação", "Obligation"), tx("Parte responsável", "Responsible party"), tx("Prazo", "Deadline"), tx("Condição ou consequência", "Condition or consequence"), tx("Referência", "Reference")].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-[#2C2F37]">{shown.map((o) => (
                <tr key={o.id} className="align-top">
                  <td className="px-4 py-3 leading-snug">{o.text}<small className="mt-1 block text-[12px] text-ink/45">{o.category}</small></td>
                  <td className="px-4 py-3">{o.party ?? <span className="text-ink/45">{tx("Não especificada", "Not specified")}</span>}</td>
                  <td className="px-4 py-3">{o.deadline ? <>{o.deadline}{o.explicitDate && <small className="block text-[12px] text-[#A8AFFF]">{tx("data escrita no contrato", "date written in the contract")}</small>}</> : <span className="text-ink/45">{tx("Não especificado", "Not specified")}</span>}</td>
                  <td className="px-4 py-3">{o.condition ?? <span className="text-ink/45">—</span>}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-ink/70">{ref(o)}</td>
                </tr>))}</tbody>
            </table>
          </div>
          <ul className="mt-4 space-y-3 md:hidden">{shown.map((o) => (
            <li key={o.id} className="rounded-[18px] border border-[#2C2F37] bg-[#17191E] p-4 text-[14px]">
              <p className="leading-snug">{o.text}</p>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[13px]">
                <div><dt className="text-ink/50">{tx("Parte", "Party")}</dt><dd>{o.party ?? "—"}</dd></div>
                <div><dt className="text-ink/50">{tx("Prazo", "Deadline")}</dt><dd>{o.deadline ?? tx("Não especificado", "Not specified")}</dd></div>
                {o.condition && <div className="col-span-2"><dt className="text-ink/50">{tx("Condição ou consequência", "Condition or consequence")}</dt><dd>{o.condition}</dd></div>}
                <div className="col-span-2"><dt className="text-ink/50">{tx("Referência", "Reference")}</dt><dd>{ref(o)} · {o.category}</dd></div>
              </dl>
            </li>))}</ul>
        </>
      )}
    </div>
  );
}

// ───────────── Documentos: detailed comparison ─────────────
type Kind = "all" | "changed" | "modified" | "added" | "removed" | "moved" | "format" | "uncertain";
const kindOf = (p: Pair): Exclude<Kind, "all" | "changed">[] => {
  const k: Exclude<Kind, "all" | "changed">[] = [];
  if (p.kind === "added") k.push("added"); if (p.kind === "removed") k.push("removed");
  if (p.kind === "modified" || p.kind === "moved-modified") k.push(formatOnly(p) ? "format" : "modified");
  if (p.kind === "moved" || p.kind === "moved-modified") k.push("moved");
  if (p.uncertain) k.push("uncertain");
  return k;
};
const KIND_LABEL: Record<string, string> = { modified: tx("Modificada", "Modified"), added: tx("Incluída", "Added"), removed: tx("Removida", "Removed"), moved: tx("Renumerada", "Renumbered"), format: tx("Só formatação", "Formatting only"), uncertain: tx("Pareamento incerto", "Uncertain alignment") };

function DocumentsCompare({ stored, full, fs, pages, focusPair, names }: { stored: Pair[]; full?: Pair[]; fs: Finding[]; pages: { a: PageRow[]; b: PageRow[] } | null; focusPair: string | null; names: [string, string] }) {
  const [view, setView] = useState<"clauses" | "full">("clauses");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("changed");
  const [impact, setImpact] = useState("");
  const [cur, setCur] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const pairs = full ?? stored;
  const key = (p: Pair) => `${p.a?.num ?? "-"}>${p.b?.num ?? "-"}`;
  const findingFor = (p: Pair) => fs.find((f) => `${f.numA ?? "-"}>${f.numB ?? "-"}` === key(p));
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const shown = pairs.filter((p) => {
    const ks = kindOf(p);
    if (kind === "changed" && !ks.length) return false;
    if (kind !== "all" && kind !== "changed" && !ks.includes(kind)) return false;
    if (impact && !(impact === "finding" ? findingFor(p) : findingFor(p)?.category === impact)) return false;
    if (q.trim() && !norm(`${p.a?.text ?? ""} ${p.b?.text ?? ""} ${p.a?.heading ?? ""} ${p.b?.heading ?? ""}`).includes(norm(q.trim()))) return false;
    return true;
  });
  const changedIdx = shown.map((p, i) => (kindOf(p).length ? i : -1)).filter((i) => i >= 0);
  const goTo = (n: number) => {
    if (!changedIdx.length) return;
    const i = (n + changedIdx.length) % changedIdx.length; setCur(i);
    box.current?.querySelector(`[data-row="${changedIdx[i]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  useEffect(() => {
    if (!focusPair) return;
    setView("clauses"); setKind("all"); setQ("");
    setTimeout(() => box.current?.querySelector(`[data-key="${CSS.escape(focusPair)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 120);
  }, [focusPair]);
  const cats = [...new Set(fs.map((f) => f.category).filter(Boolean))] as string[];
  return (
    <div data-testid="documents">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-xl border border-[#2C2F37] bg-[#17191E] p-1" role="tablist">{([["clauses", tx("Cláusulas alinhadas", "Aligned clauses")], ["full", tx("Documento completo", "Full document")]] as const).map(([v, l]) => <button key={v} role="tab" aria-selected={view === v} type="button" onClick={() => setView(v)} className={cx("h-10 rounded-lg px-3.5 text-[14px]", view === v ? "bg-[#1E2238] font-medium" : "text-ink/65")} data-testid={`view-${v}`}>{l}</button>)}</div>
        {view === "clauses" && (
          <>
            <label className="relative min-w-[180px] flex-1"><span className="sr-only">{tx("Buscar no texto", "Search text")}</span><Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/45" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Buscar no texto", "Search text")} className="h-11 w-full rounded-xl border border-[#2C2F37] bg-[#17191E] pl-9 pr-3 text-[15px] outline-none focus:border-[#5A66F0]" data-testid="doc-search" /></label>
            <select aria-label={tx("Tipo de mudança", "Change type")} value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="h-11 rounded-xl border border-[#2C2F37] bg-[#17191E] px-3 text-[14px]" data-testid="doc-kind">
              <option value="changed">{tx("Só cláusulas com mudança", "Changed clauses only")}</option><option value="all">{tx("Todas as cláusulas", "All clauses")}</option>
              {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {cats.length > 0 && <select aria-label={tx("Impacto ou categoria", "Impact or category")} value={impact} onChange={(e) => setImpact(e.target.value)} className="h-11 rounded-xl border border-[#2C2F37] bg-[#17191E] px-3 text-[14px]"><option value="">{tx("Qualquer impacto", "Any impact")}</option><option value="finding">{tx("Com achado relevante", "With a relevant finding")}</option>{cats.map((x) => <option key={x} value={x}>{x}</option>)}</select>}
            <div className="flex items-center gap-1"><button type="button" className={btnGhost} onClick={() => goTo(cur - 1)} disabled={!changedIdx.length} aria-label={tx("Mudança anterior", "Previous change")}><Icon name="arrowUp" size={16} /></button><span className="min-w-[56px] text-center text-[13px] tabular-nums text-ink/60">{changedIdx.length ? `${Math.min(cur + 1, changedIdx.length)}/${changedIdx.length}` : "0/0"}</span><button type="button" className={btnGhost} onClick={() => goTo(cur + 1)} disabled={!changedIdx.length} aria-label={tx("Próxima mudança", "Next change")} data-testid="next-change"><Icon name="arrowUp" size={16} className="rotate-180" /></button></div>
          </>
        )}
      </div>
      <p className="mt-2 text-[12.5px] text-ink/50">{tx("Comparação de texto por regras: marcado em vermelho o que saiu, em verde o que entrou. Interpretações ficam nas outras abas.", "Rule-based text comparison: red is removed, green is added. Interpretations live in the other tabs.")}{!full && pages && ` ${tx("Mostrando só as cláusulas alteradas salvas na análise.", "Showing only the changed clauses saved with the analysis.")}`}</p>
      <div ref={box} className="mt-3 overflow-hidden rounded-[20px] border border-[#2C2F37] bg-[#17191E]">
        <div className="hidden grid-cols-2 border-b border-[#2C2F37] text-[13.5px] font-medium md:grid">{names.map((n, i) => <div key={i} className={cx("truncate px-5 py-3", i === 1 && "border-l border-[#2C2F37]")}>{n}</div>)}</div>
        {view === "full" ? (
          <div className="grid md:grid-cols-2">{([pages?.a ?? [], pages?.b ?? []] as PageRow[][]).map((ps, i) => (
            <div key={i} className={cx("px-5 py-5", i === 1 && "border-t border-[#2C2F37] md:border-l md:border-t-0")}>
              <p className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink/40 md:hidden">{names[i]}</p>
              {ps.map((p) => <div key={p.page} className="mb-5"><p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink/40">{tx("Página", "Page")} {p.page}</p><p className="mt-1 whitespace-pre-wrap text-[14.5px] leading-[1.7]">{p.text}</p></div>)}
              {!ps.length && <p className="text-ink/50">—</p>}
            </div>))}</div>
        ) : !shown.length ? <p className="px-6 py-12 text-center text-[14.5px] text-ink/55">{tx("Nenhuma cláusula neste filtro.", "No clause in this filter.")}</p> : (
          <div className="divide-y divide-[#2C2F37]">
            {shown.map((p, i) => {
              const ks = kindOf(p), f = findingFor(p);
              const head = (p.b ?? p.a)!;
              return (
                <div key={key(p) + i} data-row={i} data-key={key(p)} className={cx("scroll-mt-24", focusPair === key(p) && "bg-[#f3f6ec]")}>
                  <div className="flex flex-wrap items-center gap-1.5 px-5 pt-3.5">
                    <b className="mr-1 text-[14px] font-semibold">{head.heading ? `${head.num} – ${head.heading}` : `${tx("Cláusula", "Clause")} ${head.num}`}</b>
                    {ks.map((k) => <span key={k} className={cx("rounded-full px-2 py-0.5 text-[11.5px] font-medium", k === "added" ? "bg-[#1E2238] text-[#A8AFFF]" : k === "removed" ? "bg-[#3A2420] text-[#F0A38E]" : k === "uncertain" ? "bg-[#3A3020] text-[#ECC77F]" : "bg-[#1F2229] text-ink/65")}>{KIND_LABEL[k]}</span>)}
                    {f && <span className="rounded-full border border-[#2C2F37] px-2 py-0.5 text-[11.5px] text-ink/65">{f.title}</span>}
                  </div>
                  <div className="grid gap-3 px-5 pb-4 pt-2 md:grid-cols-2 md:gap-0 md:px-0">
                    {(["a", "b"] as const).map((w) => { const cl = w === "a" ? p.a : p.b; return (
                      <div key={w} className={cx("md:px-5", w === "b" && "md:border-l md:border-[#2C2F37]")}>
                        <span className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink/40 md:hidden">{w === "a" ? tx("Original", "Original") : tx("Revisada", "Revised")}</span>
                        {cl ? <p className="text-[14.5px] leading-[1.7]"><span className="mr-1 font-semibold">{cl.num}.</span>{p.ops && (p.kind === "modified" || p.kind === "moved-modified") ? <Highlighted ops={p.ops} which={w} /> : p.kind === "added" || p.kind === "removed" ? <mark className={cx("rounded px-0.5", w === "a" ? "bg-[#5A2A22]" : "bg-[#2A3160]")}>{cl.text}</mark> : cl.text}<small className="ml-1 text-[12px] text-ink/40">{cl.page ? `p. ${cl.page}` : ""}</small></p>
                          : <p className="flex min-h-[48px] items-center gap-2 rounded-xl border border-dashed border-[#dcd8cc] bg-[repeating-linear-gradient(135deg,#f4f2ec_0_8px,#faf9f5_8px_16px)] px-3 text-[13px] text-ink/50">{w === "b" ? <><Icon name="minusCircle" size={15} /> {tx("Cláusula removida", "Clause removed")}</> : <><Icon name="plus" size={15} /> {tx("Não existia", "Not present")}</>}</p>}
                      </div>); })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ───────────── Pergunte à Forma ─────────────
function AskForma({ c, cmp, onClose }: { c: AgentCtx; cmp: Cmp; onClose: () => void }) {
  const [qa, setQa] = useState<Qa[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => setQa(await c.client.select<Qa>("ci_questions", `document_ids=cs.{${cmp.base_document_id},${cmp.revised_document_id}}&select=id,question,answer,citations,model,created_at,document_ids&order=created_at.asc&limit=50`)), [c.client, cmp]);
  useEffect(() => { load().catch(() => undefined); }, [load]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [onClose]);
  const down = () => setTimeout(() => list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }), 60);
  const ask = async (question: string) => {
    const q = question.trim();
    if (q.length < 2 || pending) return;
    setPending(q); setDraft(""); setErr(""); down();
    try {
      const r = await c.client.post<{ incomplete?: boolean }>("/api/ci/ask", { documentIds: [cmp.base_document_id, cmp.revised_document_id], question: q, language: lang() });
      await load();
      if (r?.incomplete) setErr(tx("A resposta acima ficou mais curta do que deveria: a IA atingiu o limite de tamanho. Faça uma pergunta mais específica para o restante.", "The answer above is shorter than it should be: the AI hit its length limit. Ask a more specific question for the rest."));
    }
    catch (e) { setDraft(q); setErr(e instanceof Error ? e.message : String(e)); }
    finally { setPending(null); down(); }
  };
  const sugg = [tx("O que mudou nas condições de pagamento?", "What changed in the payment terms?"), tx("Quais são os maiores riscos para minha empresa?", "What are the biggest risks for my company?"), tx("Existem novas multas ou penalidades?", "Are there new penalties?"), tx("O que eu deveria negociar?", "What should I negotiate?"), tx("Quais obrigações preciso cumprir?", "Which obligations must I meet?")];
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25 2xl:static 2xl:z-auto 2xl:block 2xl:bg-transparent" role="dialog" aria-modal="true" aria-labelledby="ask-title" data-testid="ask" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-dvh w-full max-w-[440px] flex-col border-l border-[#2C2F37] bg-[#17191E] 2xl:sticky 2xl:top-5 2xl:h-[calc(100dvh-40px)] 2xl:max-w-none 2xl:rounded-[22px] 2xl:border">
        <div className="flex items-start gap-3 border-b border-[#2C2F37] px-5 pb-4 pt-[max(16px,env(safe-area-inset-top))]">
          <div className="min-w-0 flex-1"><p className="flex items-center gap-1.5 text-[13px] font-medium text-[#A8AFFF]"><Icon name="sparkle" size={15} /> {tx("Pergunte à Forma", "Ask Forma")}</p><h2 id="ask-title" className="serif mt-1 text-[22px] font-semibold leading-tight">{tx("Pergunte sobre este contrato.", "Ask about this contract.")}</h2></div>
          <button type="button" onClick={onClose} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl hover:bg-black/[0.05]" aria-label={tx("Fechar", "Close")}><Icon name="x" size={19} /></button>
        </div>
        <div ref={list} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-live="polite" data-testid="thread">
          {!qa.length && !pending && <div className="grid gap-2">{sugg.map((s) => <button key={s} type="button" onClick={() => ask(s)} className="rounded-2xl border border-[#2C2F37] bg-[#17191E] px-4 py-3 text-left text-[14.5px] hover:border-[#A8AFFF]" data-testid="suggestion">{s}</button>)}</div>}
          {qa.map((q) => (
            <div key={q.id} className="grid gap-2">
              <p className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-[#1E2238] px-4 py-2.5 text-[14.5px]">{q.question}</p>
              <div className="rounded-2xl border border-[#2C2F37] bg-[#17191E] px-4 py-3"><Cited text={q.answer} citations={q.citations} model={q.model} compact /></div>
            </div>
          ))}
          {pending && <div className="grid gap-2"><p className="ml-auto max-w-[88%] rounded-2xl rounded-br-md bg-[#1E2238] px-4 py-2.5 text-[14.5px]">{pending}</p><div className="flex items-center gap-3 rounded-2xl border border-[#2C2F37] bg-[#17191E] px-4 py-3" data-testid="ask-progress"><PagesLoader className="h-9 w-11" /><p className="text-[14px] text-ink/65">{tx("Procurando nos documentos", "Searching the documents")}<Dots /></p></div></div>}
          {err && <Alert>{err}</Alert>}
        </div>
        {canWrite(c) && (
          <form onSubmit={(e) => { e.preventDefault(); ask(draft); }} className="border-t border-[#2C2F37] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
            <div className="rounded-2xl border border-[#2C2F37] bg-[#17191E] p-2 focus-within:border-[#8F98FF]">
              <label htmlFor="ask-q" className="sr-only">{tx("Sua pergunta", "Your question")}</label>
              <textarea id="ask-q" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(draft); } }} placeholder={tx("Ex.: O prazo de rescisão mudou?", "e.g. Did the termination notice change?")} className="block max-h-32 w-full resize-none bg-transparent px-2.5 py-2 text-[16px] outline-none" data-testid="question" />
              <div className="flex items-center justify-between gap-2 px-1"><span className="text-[11.5px] leading-tight text-ink/45">{tx("Respostas só com base nos documentos, com a página de origem.", "Answers only from the documents, with the source page.")}</span><button type="submit" disabled={draft.trim().length < 2 || !!pending} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#3F4CF2] text-white disabled:bg-[#3F4CF2]/35" aria-label={tx("Enviar", "Send")} data-testid="ask-send"><Icon name="arrowUp" size={18} /></button></div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ───────────── PDF export (print view with the Forma identity; reflects only stored data) ─────────────
function exportPdf({ cmp, side, fs, an, A, B, name, obligations, limits, numbers }: { cmp: Cmp; side: Side; fs: Finding[]; an: Analysis; A: Doc | null; B: Doc | null; name: string; obligations: Obligation[]; limits: string[]; numbers: NumberRow[] }) {
  const e = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const md = (t: string) => e(t).split("\n").map((l) => /^#{1,4}\s/.test(l) ? `<h3>${l.replace(/^#+\s/, "")}</h3>` : /^\s*[-*•]\s/.test(l) ? `<li>${l.replace(/^\s*[-*•]\s/, "")}</li>` : l.trim() ? `<p>${l}</p>` : "").join("").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  const R = cmp.result;
  const rows = fs.map((f) => { const c = classify(f, side); return `<tr><td><span class="b ${c.tone}">${e(c.label)}</span></td><td><b>${e(changeTitle(f))}</b><br><span class="m">${e(clauseRef(f))}</span><br><span class="m">${e(f.what)}</span></td><td>${e(f.impact)}${f.negotiate ? `<br><i>${e(tx("Negociar:", "Negotiate:"))}</i> ${e(f.negotiate)}` : ""}</td><td class="m">${e([f.refA, f.refB].filter(Boolean).join(" → "))}</td></tr>`; }).join("");
  const diff = R.pairs.map((p) => `<tr><td class="m">${e(p.a?.num ?? "—")} → ${e(p.b?.num ?? "—")}<br>${e(KIND_LABEL[kindOf(p)[0]] ?? "")}</td><td>${p.ops ? p.ops.map((o) => (o.t === "eq" ? e(o.s) : o.t === "del" ? `<del>${e(o.s)}</del>` : `<ins>${e(o.s)}</ins>`)).join("") : e((p.a ?? p.b)!.text)}</td></tr>`).join("");
  const num = numbers.map((r) => `<tr><td><b>${e(CAT[r.cat]?.() ?? r.cat)}</b><br><span class="m">${e(KIND_TXT[r.type]())}</span></td><td>${e(r.from ?? "—")}</td><td><b>${e(r.to ?? "—")}</b></td><td>${e(DIR[r.direction]())}</td><td>${e(r.verify ? tx("Verificar", "Verify") : side === "neutral" || !r.effect ? "—" : effectLabel(r.effect))}</td><td class="m">${e(clauseRef(r.finding))}</td></tr>`).join("");
  const obl = obligations.map((o) => `<tr><td>${e(o.text)}</td><td>${e(o.party ?? "—")}</td><td>${e(o.deadline ?? tx("Não especificado", "Not specified"))}</td><td>${e(o.condition ?? "—")}</td><td class="m">§${e(o.num)}${o.page ? ` · p. ${o.page}` : ""}</td></tr>`).join("");
  const html = `<!doctype html><html lang="${lang()}"><meta charset="utf-8"><title>${e(name)} – ${e(tx("Relatório de análise", "Analysis report"))}</title>
<style>@page{size:A4;margin:16mm 14mm}body{font:10.5pt/1.5 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#0E1014;margin:0}h1,h2,h3{font-family:Georgia,"Times New Roman",serif;font-weight:600;letter-spacing:-.01em}h1{font-size:22pt;margin:6px 0 2px}h2{font-size:14pt;margin:22px 0 8px;border-bottom:1px solid #2C2F37;padding-bottom:4px}h3{font-size:11.5pt;margin:10px 0 4px}.logo{font:600 20pt Georgia,serif}.logo i{color:#8F98FF;font-style:normal}.m{color:#5f625a;font-size:9.5pt}table{width:100%;border-collapse:collapse;margin-top:6px}td,th{border-bottom:1px solid #2C2F37;padding:6px;vertical-align:top;text-align:left}th{font-size:9pt;color:#5f625a;font-weight:600}del{background:#5A2A22}ins{background:#2A3160;text-decoration:none}.b{display:inline-block;border-radius:99px;padding:1px 8px;font-size:8.5pt;white-space:nowrap}.bad{background:#3A2420;color:#F0A38E}.warn{background:#3A3020;color:#ECC77F}.good{background:#1E2238;color:#2B35C2}.note{background:#1F2229;color:#ECC77F}.muted{background:#1F2229}.box{background:#f6f4ee;border-radius:10px;padding:10px 12px;margin:8px 0}tr{break-inside:avoid}</style>
<body><div class="logo">forma<i>.</i> <span class="m" style="font:10pt sans-serif">Contract Intelligence</span></div>
<h1>${e(name)} – ${e(tx("Comparação de versões", "Version comparison"))}</h1>
<p class="m">${e(A?.title ?? "—")} → ${e(B?.title ?? "—")} · ${e(tx("Analisado em", "Analysed on"))} ${e(fmtDate(cmp.created_at))} · ${e(tx("Perspectiva", "Perspective"))}: ${e(sideInfo(side).label)}</p>
<div class="box">${e(tx(`${an.counts.total} alterações: ${an.counts.material} relevantes e ${an.counts.editorial} editoriais.${side === "neutral" ? "" : ` ${an.counts.risks} podem prejudicar, ${an.counts.attention + an.counts.verify} pedem atenção ou verificação e ${an.counts.favorable} são favoráveis.`}`, `${an.counts.total} changes: ${an.counts.material} relevant and ${an.counts.editorial} editorial.${side === "neutral" ? "" : ` ${an.counts.risks} may harm you, ${an.counts.attention + an.counts.verify} need attention or verification and ${an.counts.favorable} are favourable.`}`))} ${e(tx("Não é aconselhamento jurídico e não indica se o contrato é seguro para assinar.", "Not legal advice and not an indication that the contract is safe to sign."))}</div>
<h2>${e(tx("Resumo executivo", "Executive summary"))}</h2><p>${e(an.summary)}</p>${an.top.length ? `<ul>${an.top.map((f) => `<li><b>${e(f.headline)}</b> <span class="m">${e(clauseRef(f))}</span></li>`).join("")}</ul>` : ""}<p class="m">${e(an.summaryBasis === "ai" ? tx("Resumo da IA, conferido com o texto do contrato.", "AI summary, checked against the contract text.") : tx("Resumo gerado pelas regras de comparação.", "Summary generated by the comparison rules."))}</p>
${limits.length ? `<h2>${e(tx("Limitações", "Limitations"))}</h2><ul>${limits.map((l) => `<li>${e(l)}</li>`).join("")}</ul>` : ""}
${num ? `<h2>${e(tx("O que mudou em números", "What changed in numbers"))}</h2><p class="m">${e(tx("Como está escrito no contrato. Nada é calculado.", "As written in the contract. Nothing is calculated."))}</p><table><tr><th>${e(tx("O que é", "What it is"))}</th><th>${e(tx("Antes", "Before"))}</th><th>${e(tx("Depois", "After"))}</th><th>${e(tx("Mudança", "Change"))}</th><th>${e(side === "neutral" ? "" : tx("Para você", "For you"))}</th><th>${e(tx("Cláusula", "Clause"))}</th></tr>${num}</table>` : ""}
<h2>${e(tx("Achados relevantes, riscos e impactos", "Relevant findings, risks and impacts"))}</h2><p class="m">${e(tx("Impacto e classificação são interpretação; a mudança objetiva vem da comparação de texto.", "Impact and classification are interpretation; the objective change comes from the text comparison."))}</p><table><tr><th>${e(tx("Classificação", "Class"))}</th><th>${e(tx("Mudança", "Change"))}</th><th>${e(sideInfo(side).impact)}</th><th>${e(tx("Fonte", "Source"))}</th></tr>${rows || `<tr><td colspan="4">—</td></tr>`}</table>
<h2>${e(tx("Obrigações e prazos (versão revisada)", "Obligations and deadlines (revised version)"))}</h2><table><tr><th>${e(tx("Obrigação", "Obligation"))}</th><th>${e(tx("Parte", "Party"))}</th><th>${e(tx("Prazo", "Deadline"))}</th><th>${e(tx("Condição", "Condition"))}</th><th>${e(tx("Ref.", "Ref."))}</th></tr>${obl || `<tr><td colspan="5">—</td></tr>`}</table>
<h2>${e(tx("Todas as alterações objetivas", "Every objective change"))}</h2><table><tr><th>${e(tx("Cláusula", "Clause"))}</th><th>${e(tx("Texto", "Text"))}</th></tr>${diff || `<tr><td colspan="2">—</td></tr>`}</table>
<script>addEventListener("load",()=>setTimeout(()=>print(),300))</script></body></html>`;
  const w = window.open("", "_blank");
  if (!w) { const u = URL.createObjectURL(new Blob([html], { type: "text/html" })); const l = document.createElement("a"); l.href = u; l.download = "relatorio-contrato.html"; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); return; }
  w.document.open(); w.document.write(html); w.document.close();
}

