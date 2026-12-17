// Contract Intelligence — Histórico de análises and Meus contratos.
// A contract is a document or a set of related versions (linked by the analyses that compared them);
// an analysis is one review of those documents. Nothing here edits or deletes historical results.
import { useEffect, useMemo, useState } from "react";
import { tx } from "../../agents/client";
import { analyze } from "../../ci";
import { Icon } from "../icons";
import { cx } from "../ui";
import {
  Alert, Bar, btnDark, canWrite, checkFile, ciBase, CMP_COLS, docLabel, Dots, Eyebrow, fmtDate, kb, L, loadPages, PagesLoader, readDocument, sideInfo, uploadFile, useDocs,
  type Cmp, type Doc, type PageRow, type Reading,
} from "./ci-shared";
import type { AgentCtx } from "./shell";

function useCmps(c: AgentCtx) {
  const [rows, setRows] = useState<Cmp[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { c.client.select<Cmp>("ci_comparisons", `select=${CMP_COLS}&order=created_at.desc&limit=200`).then(setRows).catch((e) => { setErr(e instanceof Error ? e.message : String(e)); setRows([]); }); }, [c.client]);
  return [rows, err] as const;
}

export function History({ c }: { c: AgentCtx }) {
  const [docs] = useDocs(c);
  const [rows, err] = useCmps(c);
  const [q, setQ] = useState("");
  const title = (id: string) => docs?.find((d) => d.id === id)?.title ?? "—";
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const shown = (rows ?? []).filter((r) => !q.trim() || norm(`${title(r.base_document_id)} ${title(r.revised_document_id)}`).includes(norm(q.trim())));
  return (
    <div className="mx-auto max-w-[1080px] px-5 pb-20 pt-8 sm:px-8 lg:pt-12" data-testid="history">
      <Eyebrow>{tx("Histórico de análises", "Analysis history")}</Eyebrow>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <h1 className="serif min-w-0 flex-1 text-[34px] leading-tight sm:text-[44px]">{tx("Suas análises.", "Your analyses.")}</h1>
        <a href={ciBase(c.ws)} className={btnDark}><Icon name="plus" size={18} /> {tx("Nova análise", "New analysis")}</a>
      </div>
      <p className="mt-2 text-[15.5px] text-ink/60">{tx("Cada análise guarda o resultado original, a perspectiva e as perguntas feitas.", "Each analysis keeps its original result, perspective and questions.")}</p>
      <label className="relative mt-6 block max-w-md"><span className="sr-only">{tx("Buscar por contrato", "Search by contract")}</span><Icon name="search" size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/45" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx("Buscar por nome do contrato", "Search by contract name")} className="h-12 w-full rounded-xl border border-[#2C2F37] bg-[#17191E] pl-10 pr-3 text-[16px] outline-none focus:border-[#5A66F0]" data-testid="history-search" /></label>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}
      {rows === null ? <p className="mt-10 text-center text-ink/55" role="status">{tx("Carregando…", "Loading…")}</p>
        : !rows.length ? <div className="mt-8 rounded-[22px] border border-dashed border-[#2C2F37] px-6 py-14 text-center"><p className="serif text-[22px]">{tx("Nenhuma análise ainda.", "No analyses yet.")}</p><p className="mt-1 text-[14.5px] text-ink/60">{tx("Compare duas versões de um contrato para começar.", "Compare two versions of a contract to start.")}</p><a href={ciBase(c.ws)} className={cx(btnDark, "mt-5")}>{tx("Nova análise", "New analysis")}</a></div>
        : !shown.length ? <p className="mt-8 text-center text-ink/55">{tx("Nada encontrado para essa busca.", "Nothing matches this search.")}</p>
        : (
          <>
            <div className="mt-5 hidden overflow-hidden rounded-[20px] border border-[#2C2F37] bg-[#17191E] md:block">
              <table className="w-full text-left text-[14px]">
                <thead className="bg-[#1F2229] text-[12.5px] text-ink/55"><tr>{[tx("Contrato", "Contract"), tx("Tipo", "Type"), tx("Data", "Date"), tx("Status", "Status"), tx("Perspectiva", "Perspective"), tx("Achados", "Findings"), ""].map((h, i) => <th key={i} className="px-4 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-[#2C2F37]">{shown.map((r) => <HistoryRow key={r.id} c={c} r={r} title={title} />)}</tbody>
              </table>
            </div>
            <ul className="mt-5 space-y-3 md:hidden">{shown.map((r) => <HistoryCard key={r.id} c={c} r={r} title={title} />)}</ul>
          </>
        )}
    </div>
  );
}
const status = (r: Cmp) => (r.explanations?.[r.side] || r.explanation ? tx("Concluída", "Complete") : tx("Concluída · sem resumo da IA", "Complete · no AI summary"));
// Same number the analysis itself shows as "relevant changes" (one source: src/ci/analysis.ts).
const relevant = (r: Cmp) => { try { const e = r.explanations?.[r.side]; return analyze(r.result.pairs, r.side, L(), e?.v === 2 ? e.reading : null).counts.material; } catch { return r.result.findings.length; } };
function HistoryRow({ c, r, title }: { c: AgentCtx; r: Cmp; title: (id: string) => string }) {
  const href = `${ciBase(c.ws)}/analise/${r.id}`;
  return (
    <tr className="hover:bg-[#1F2229]" data-testid="history-row">
      <td className="px-4 py-3.5"><a href={href} className="font-medium hover:underline">{title(r.base_document_id)} → {title(r.revised_document_id)}</a></td>
      <td className="px-4 py-3.5 text-ink/70">{tx("Comparação de versões", "Version comparison")}</td>
      <td className="whitespace-nowrap px-4 py-3.5 text-ink/70">{fmtDate(r.created_at)}</td>
      <td className="px-4 py-3.5 text-ink/70">{status(r)}</td>
      <td className="px-4 py-3.5 text-ink/70">{sideInfo(r.side).label}</td>
      <td className="px-4 py-3.5 tabular-nums">{relevant(r)}</td>
      <td className="px-4 py-3.5 text-right"><a href={href} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 font-medium text-[#A8AFFF] hover:bg-[#1E2238]">{tx("Abrir", "Open")} <Icon name="chevronRight" size={16} /></a></td>
    </tr>
  );
}
function HistoryCard({ c, r, title }: { c: AgentCtx; r: Cmp; title: (id: string) => string }) {
  return (
    <li><a href={`${ciBase(c.ws)}/analise/${r.id}`} className="block rounded-[18px] border border-[#2C2F37] bg-[#17191E] p-4" data-testid="history-row">
      <b className="block text-[15.5px] font-medium">{title(r.base_document_id)} → {title(r.revised_document_id)}</b>
      <small className="mt-1 block text-[13px] text-ink/55">{tx("Comparação de versões", "Version comparison")} · {fmtDate(r.created_at)}</small>
      <small className="mt-1 block text-[13px] text-ink/55">{sideInfo(r.side).label} · {relevant(r)} {tx("alterações relevantes", "relevant changes")} · {status(r)}</small>
    </a></li>
  );
}

// ───────────── Meus contratos ─────────────
export function Contracts({ c }: { c: AgentCtx }) {
  const [docs, loadDocs] = useDocs(c);
  const [cmps] = useCmps(c);
  const [job, setJob] = useState<{ name: string; r: Reading } | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  // Versions of the same contract = documents connected by analyses (union-find over comparisons).
  const groups = useMemo(() => {
    if (!docs) return null;
    const parent = new Map(docs.map((d) => [d.id, d.id]));
    const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
    for (const r of cmps ?? []) if (parent.has(r.base_document_id) && parent.has(r.revised_document_id)) parent.set(find(r.revised_document_id), find(r.base_document_id));
    const by = new Map<string, Doc[]>();
    for (const d of docs) { const k = find(d.id); by.set(k, [...(by.get(k) ?? []), d]); }
    return [...by.values()].map((ds) => ds.sort((a, b) => a.created_at.localeCompare(b.created_at)))
      .sort((a, b) => b[b.length - 1].created_at.localeCompare(a[a.length - 1].created_at));
  }, [docs, cmps]);
  const upload = async (f: File) => {
    const bad = checkFile(c, f); if (bad) { setErr(bad); return; }
    setErr(""); setJob({ name: f.name, r: { phase: "upload", read: 0, total: null } });
    try { const d = await uploadFile(c, f); await readDocument(c, d.id, (r) => setJob({ name: f.name, r })); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setJob(null); await loadDocs().catch(() => undefined); }
  };
  const resume = async (d: Doc) => {
    setErr(""); setJob({ name: d.title, r: { phase: "read", read: 0, total: d.pages } });
    try { await readDocument(c, d.id, (r) => setJob({ name: d.title, r })); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setJob(null); await loadDocs().catch(() => undefined); }
  };
  const analyses = (ids: string[]) => (cmps ?? []).filter((r) => ids.includes(r.base_document_id) || ids.includes(r.revised_document_id));
  return (
    <div className="mx-auto max-w-[1000px] px-5 pb-20 pt-8 sm:px-8 lg:pt-12" data-testid="contracts">
      <Eyebrow>{tx("Meus contratos", "My contracts")}</Eyebrow>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <h1 className="serif min-w-0 flex-1 text-[34px] leading-tight sm:text-[44px]">{tx("Seus contratos.", "Your contracts.")}</h1>
        {canWrite(c) && <label className={cx(btnDark, "cursor-pointer")}><Icon name="upload" size={17} /> {tx("Enviar documento", "Upload document")}<input type="file" accept="application/pdf,text/plain,.pdf,.txt" className="sr-only" disabled={!!job} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} data-testid="upload-doc" /></label>}
      </div>
      <p className="mt-2 text-[15.5px] text-ink/60">{tx("Versões comparadas entre si aparecem juntas como um mesmo contrato. PDF (inclusive escaneado) ou TXT, até 32 MB.", "Versions compared with each other appear together as one contract. PDF (scans too) or TXT, up to 32 MB.")}</p>
      {job && (
        <div className="anim-rise mt-6 flex items-center gap-4 rounded-[20px] border border-[#2C2F37] bg-[#17191E] p-5" data-testid="read-progress">
          <PagesLoader />
          <div className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{job.name}</b><span className="text-[13.5px] text-ink/60">{job.r.phase === "upload" ? tx("Enviando com segurança", "Uploading securely") : job.r.total ? tx(`${job.r.read} de ${job.r.total} páginas lidas`, `${job.r.read} of ${job.r.total} pages read`) : tx("Lendo as primeiras páginas", "Reading the first pages")}<Dots /></span><Bar value={job.r.phase === "upload" ? null : job.r.total ? (job.r.read / job.r.total) * 100 : null} /></div>
        </div>
      )}
      {err && <div className="mt-5"><Alert>{err}</Alert></div>}
      {groups === null ? <p className="mt-10 text-center text-ink/55" role="status">{tx("Carregando…", "Loading…")}</p>
        : !groups.length ? <div className="mt-8 rounded-[22px] border border-dashed border-[#2C2F37] px-6 py-14 text-center text-ink/60">{tx("Nenhum documento ainda.", "No documents yet.")}</div>
        : (
          <ul className="mt-6 space-y-4">
            {groups.map((ds) => {
              const as = analyses(ds.map((d) => d.id));
              return (
                <li key={ds[0].id} className="rounded-[22px] border border-[#2C2F37] bg-[#17191E] p-5" data-testid="contract">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#ECEEFF] text-[#A8AFFF]"><Icon name={ds.length > 1 ? "layers" : "file"} size={20} /></span>
                    <div className="min-w-0 flex-1"><b className="serif block text-[19px] font-semibold">{ds[0].title}</b><small className="text-[13px] text-ink/55">{ds.length > 1 ? tx(`${ds.length} versões`, `${ds.length} versions`) : tx("1 versão", "1 version")} · {as.length} {tx(as.length === 1 ? "análise" : "análises", as.length === 1 ? "analysis" : "analyses")}</small></div>
                    {as[0] && <a href={`${ciBase(c.ws)}/analise/${as[0].id}`} className="inline-flex h-10 items-center gap-1 rounded-lg px-3 text-[14px] font-medium text-[#A8AFFF] hover:bg-[#1E2238]">{tx("Última análise", "Latest analysis")} <Icon name="chevronRight" size={16} /></a>}
                  </div>
                  <ol className="mt-4 space-y-2 border-t border-[#2C2F37] pt-3">
                    {ds.map((d, i) => (
                      <li key={d.id}>
                        <div className="flex flex-wrap items-center gap-2 text-[14px]">
                          <span className="rounded-md bg-[#1F2229] px-1.5 py-0.5 text-[12px] text-ink/60">v{i + 1}</span>
                          <span className="min-w-0 flex-1 truncate font-medium">{d.title}</span>
                          <span className="text-[12.5px] text-ink/55">{docLabel(d)} · {kb(d.bytes)} · {new Date(d.created_at).toLocaleDateString()}</span>
                          {d.extraction_status === "done" ? <button type="button" className="h-9 rounded-lg px-2.5 text-[13.5px] font-medium text-[#A8AFFF] hover:bg-[#1E2238]" onClick={() => setOpen(open === d.id ? null : d.id)}>{open === d.id ? tx("Fechar", "Close") : tx("Ver texto", "View text")}</button>
                            : <><span className="rounded-full bg-[#3A3020] px-2 py-0.5 text-[12px] text-[#ECC77F]">{d.extraction_status === "error" ? tx("Erro na leitura", "Reading failed") : tx("Leitura incompleta", "Not fully read")}</span>{canWrite(c) && <button type="button" disabled={!!job} className="h-9 rounded-lg border border-[#2C2F37] px-2.5 text-[13.5px] font-medium disabled:opacity-50" onClick={() => resume(d)}>{tx("Continuar leitura", "Resume reading")}</button>}</>}
                        </div>
                        {d.extraction_error && <p className="mt-1 text-[12.5px] text-[#F0A38E]">{d.extraction_error}</p>}
                        {open === d.id && <PagesView c={c} id={d.id} />}
                      </li>
                    ))}
                  </ol>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}

function PagesView({ c, id }: { c: AgentCtx; id: string }) {
  const [pages, setPages] = useState<PageRow[] | null>(null);
  useEffect(() => { loadPages(c, id).then(setPages).catch(() => setPages([])); }, [c, id]);
  if (!pages) return <p className="mt-2 text-ink/55">…</p>;
  return <div className="mt-2 max-h-[420px] space-y-4 overflow-y-auto rounded-2xl bg-[#1F2229] p-4" data-testid="pages">{pages.map((p) => <div key={p.page}><p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink/45">{tx("Página", "Page")} {p.page}</p><p className="mt-1 whitespace-pre-wrap text-[14.5px] leading-relaxed">{p.text}</p></div>)}</div>;
}
