// Forma Contract Intelligence — live app. Upload contracts (PDF, scanned PDF or text), read them into pages,
// compare two versions deterministically, and get AI explanations/answers that cite the page they come from.
import { useCallback, useEffect, useState } from "react";
import { extOf, lang, sha256Hex, tx } from "../../agents/client";
import type { Comparison } from "../../ci";
import { Icon } from "../icons";
import { cx } from "../ui";
import { AgentShell, Btn, Card, Head, input, Notice, Pill, useAsync, type AgentCtx } from "./shell";

interface Doc { id: string; title: string; mime: string; bytes: number; pages: number | null; extraction_status: string; extraction_method: string | null; extraction_error: string | null; created_at: string }
interface Cit { n: number; documentId: string; title: string; page: number; quote: string }
interface Cmp { id: string; base_document_id: string; revised_document_id: string; side: string; result: Comparison; explanation: string | null; citations: Cit[]; model: string | null; created_at: string }
interface Qa { id: string; question: string; answer: string; citations: Cit[]; model: string; created_at: string; document_ids: string[] }

const MAX = 32 * 1024 * 1024;

export function CiApp({ ws, tab = "" }: { ws: string; tab?: string }) {
  return (
    <AgentShell agent="contract-intelligence" name="Contract Intelligence" ws={ws} tab={tab}
      tabs={[["", tx("Documentos", "Documents"), "file"], ["compare", tx("Comparar", "Compare"), "layers"], ["ask", tx("Perguntar", "Ask"), "chat"]]}>
      {(c) => tab === "compare" ? <Compare c={c} /> : tab === "ask" ? <Ask c={c} /> : <Documents c={c} />}
    </AgentShell>
  );
}
const canWrite = (c: AgentCtx) => ["owner", "admin", "operator"].includes(c.role);
const useDocs = (c: AgentCtx) => {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const load = useCallback(async () => setDocs(await c.client.select<Doc>("ci_documents", "select=id,title,mime,bytes,pages,extraction_status,extraction_method,extraction_error,created_at&order=created_at.desc")), [c.client]);
  useEffect(() => { load().catch(() => setDocs([])); }, [load]);
  return [docs, load] as const;
};

// ───────────── documents ─────────────
function Documents({ c }: { c: AgentCtx }) {
  const [docs, load] = useDocs(c);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const a = useAsync();
  const extract = async (id: string) => {
    for (let i = 0; i < 20; i++) {
      const r = await c.client.post<{ done: boolean; pages: number; read?: number }>("/api/ci/extract", { documentId: id });
      setProgress((p) => ({ ...p, [id]: r.done ? "" : `${r.read ?? 0}/${r.pages}` }));
      await load();
      if (r.done) return;
    }
  };
  const upload = (f: File) => a.run(async () => {
    if (!["application/pdf", "text/plain"].includes(f.type)) throw new Error(tx("Envie PDF ou TXT.", "Upload a PDF or TXT."));
    if (f.size > MAX) throw new Error(tx("Arquivo acima de 32 MB.", "File over 32 MB."));
    if (f.type === "application/pdf" && !c.providers.ai) throw new Error(tx("A leitura de PDF usa IA, que ainda não está configurada. Envie em TXT por enquanto.", "Reading PDFs uses AI, which isn't configured yet. Upload a TXT for now."));
    const sha = await sha256Hex(f);
    const path = await c.client.upload("ci", f, extOf(f));
    const doc = await c.client.insert<Doc>("ci_documents", { title: f.name.replace(/\.(pdf|txt)$/i, "").slice(0, 200), storage_path: path, mime: f.type, bytes: f.size, sha256: sha });
    await load();
    await extract(doc.id);
  }, tx("Documento lido", "Document read"));
  return (
    <>
      <Head title={tx("Documentos", "Documents")} sub={tx("PDFs (inclusive escaneados) são lidos página a página pela IA; TXT é lido sem IA. O texto fica guardado só no seu workspace.", "PDFs (including scans) are read page by page by AI; TXT is read without AI. The text is stored only in your workspace.")}
        action={canWrite(c) && <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#1f2c1b] px-4 py-2.5 text-[14px] font-medium text-white"><Icon name="upload" size={16} /> {tx("Enviar contrato", "Upload contract")}<input type="file" accept="application/pdf,text/plain" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} data-testid="upload-doc" /></label>} />
      {!c.providers.ai && <div className="mt-4"><Notice tone="warn">{tx("IA não configurada neste ambiente: comparação determinística e TXT funcionam; leitura de PDF, explicações e perguntas ficam indisponíveis.", "AI isn't configured here: deterministic comparison and TXT work; PDF reading, explanations and questions are unavailable.")}</Notice></div>}
      {(a.err || a.msg) && <div className="mt-4"><Notice tone={a.err ? "bad" : "neutral"}>{a.busy ? tx("Lendo…", "Reading…") : a.err || a.msg}</Notice></div>}
      <ul className="mt-6 grid gap-3" data-testid="docs">
        {docs === null ? <li className="text-ink/55">{tx("Carregando…", "Loading…")}</li> : !docs.length ? <li><Card className="p-8 text-center text-ink/60">{tx("Nenhum documento ainda.", "No documents yet.")}</Card></li>
          : docs.map((d) => (
            <li key={d.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#eef0e6] text-[#3b5a2a]"><Icon name="file" size={18} /></span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-[14.5px] font-medium">{d.title}</b><span className="text-[12.5px] text-ink/55">{d.mime === "application/pdf" ? "PDF" : "TXT"} · {(d.bytes / 1024).toFixed(0)} KB{d.pages ? ` · ${d.pages} ${tx("páginas", "pages")}` : ""}{d.extraction_method === "claude_ocr" ? ` · ${tx("lido por IA", "read by AI")}` : ""}</span></span>
                  <Pill tone={d.extraction_status === "done" ? "good" : d.extraction_status === "error" ? "bad" : "warn"}>{d.extraction_status}{progress[d.id] ? ` ${progress[d.id]}` : ""}</Pill>
                  {d.extraction_status === "done" && <Btn kind="ghost" onClick={() => setOpen(open === d.id ? null : d.id)}>{open === d.id ? tx("Fechar", "Close") : tx("Ver texto", "View text")}</Btn>}
                  {canWrite(c) && (d.extraction_status === "error" || d.extraction_status === "running" || d.extraction_status === "pending") && <Btn kind="line" disabled={a.busy} onClick={() => a.run(() => extract(d.id))}>{tx("Continuar leitura", "Resume reading")}</Btn>}
                </div>
                {d.extraction_error && <p className="mt-2 text-[12.5px] text-[#a33a2c]">{d.extraction_error}</p>}
                {open === d.id && <PagesView c={c} id={d.id} />}
              </Card>
            </li>))}
      </ul>
    </>
  );
}

function PagesView({ c, id }: { c: AgentCtx; id: string }) {
  const [pages, setPages] = useState<{ page: number; text: string; method: string }[] | null>(null);
  useEffect(() => { c.client.select<{ page: number; text: string; method: string }>("ci_pages", `document_id=eq.${id}&select=page,text,method&order=page.asc`).then(setPages).catch(() => setPages([])); }, [c.client, id]);
  if (!pages) return <p className="mt-3 text-ink/55">…</p>;
  return <div className="mt-3 max-h-[420px] space-y-3 overflow-y-auto rounded-2xl bg-white p-4">{pages.map((p) => <div key={p.page}><p className="text-[11.5px] font-medium uppercase tracking-wide text-ink/45">{tx("Página", "Page")} {p.page}</p><pre className="whitespace-pre-wrap font-sans text-[13.5px] leading-relaxed">{p.text}</pre></div>)}</div>;
}

// ───────────── compare ─────────────
function Compare({ c }: { c: AgentCtx }) {
  const [docs] = useDocs(c);
  const ready = (docs ?? []).filter((d) => d.extraction_status === "done");
  const [base, setBase] = useState(""); const [rev, setRev] = useState(""); const [side, setSide] = useState("supplier"); const [explain, setExplain] = useState(true);
  const [history, setHistory] = useState<Cmp[]>([]);
  const [cur, setCur] = useState<Cmp | null>(null);
  const a = useAsync();
  const loadHistory = useCallback(async () => setHistory(await c.client.select<Cmp>("ci_comparisons", "select=id,base_document_id,revised_document_id,side,result,explanation,citations,model,created_at&order=created_at.desc&limit=10")), [c.client]);
  useEffect(() => { loadHistory().catch(() => undefined); }, [loadHistory]);
  const run = () => a.run(async () => {
    const r = await c.client.post<{ id: string; result: Comparison; explanation: string | null; citations: Cit[]; model: string | null }>("/api/ci/compare", { baseId: base, revisedId: rev, side, explain: explain && c.providers.ai, language: lang() });
    setCur({ id: r.id, base_document_id: base, revised_document_id: rev, side, result: r.result, explanation: r.explanation, citations: r.citations, model: r.model, created_at: new Date().toISOString() });
    await loadHistory();
  });
  const title = (id: string) => docs?.find((d) => d.id === id)?.title ?? "—";
  return (
    <>
      <Head title={tx("Comparar versões", "Compare versions")} sub={tx("As diferenças são calculadas por regras (sem IA) e são a fonte da verdade. A explicação da IA só pode citar trechos dos documentos.", "Differences are computed by rules (no AI) and are the source of truth. The AI explanation can only cite passages from the documents.")} />
      <Card className="mt-6 grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_170px_auto]">
        <label><span className="mb-1 block text-[13px] text-ink/60">{tx("Original", "Original")}</span><select className={input} value={base} onChange={(e) => setBase(e.target.value)} data-testid="base"><option value="">—</option>{ready.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
        <label><span className="mb-1 block text-[13px] text-ink/60">{tx("Revisado", "Revised")}</span><select className={input} value={rev} onChange={(e) => setRev(e.target.value)} data-testid="revised"><option value="">—</option>{ready.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>
        <label><span className="mb-1 block text-[13px] text-ink/60">{tx("Você é", "You are")}</span><select className={input} value={side} onChange={(e) => setSide(e.target.value)}><option value="supplier">{tx("Fornecedor", "Supplier")}</option><option value="client">{tx("Contratante", "Client")}</option></select></label>
        <div className="flex items-end gap-3">
          <label className={cx("flex items-center gap-2 text-[13px]", !c.providers.ai && "opacity-40")}><input type="checkbox" checked={explain && c.providers.ai} disabled={!c.providers.ai} onChange={(e) => setExplain(e.target.checked)} /> {tx("Explicar com IA", "Explain with AI")}</label>
          <Btn onClick={run} disabled={a.busy || !base || !rev || base === rev || !canWrite(c)} data-testid="compare">{a.busy ? "…" : tx("Comparar", "Compare")}</Btn>
        </div>
      </Card>
      {ready.length < 2 && <div className="mt-4"><Notice>{tx("Envie e leia pelo menos dois documentos na aba Documentos.", "Upload and read at least two documents in the Documents tab.")}</Notice></div>}
      {a.err && <div className="mt-4"><Notice tone="bad">{a.err}</Notice></div>}
      {cur && <ComparisonView cmp={cur} title={title} />}
      {history.length > 0 && (
        <section className="mt-8"><h2 className="text-[13px] font-medium uppercase tracking-[0.08em] text-ink/55">{tx("Histórico", "History")}</h2>
          <ul className="mt-2 divide-y divide-[#ecebe3] rounded-2xl border border-[#e4e1d6] bg-[#fcfbf7]">{history.map((h) => <li key={h.id}><button className="flex w-full items-center gap-3 px-4 py-3 text-left text-[13.5px] hover:bg-[#f4f3ed]" onClick={() => setCur(h)}><span className="min-w-0 flex-1 truncate">{title(h.base_document_id)} → {title(h.revised_document_id)}</span><span className="text-ink/50">{h.result.findings.length} {tx("achados", "findings")}{h.model ? " · IA" : ""}</span><span className="text-[12px] text-ink/45">{new Date(h.created_at).toLocaleString()}</span></button></li>)}</ul>
        </section>
      )}
    </>
  );
}

function ComparisonView({ cmp, title }: { cmp: Cmp; title: (id: string) => string }) {
  const r = cmp.result;
  const sev = (s: string) => (s === "high" ? "bad" : s === "medium" ? "warn" : "neutral") as "bad" | "warn" | "neutral";
  return (
    <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]" data-testid="comparison">
      <Card className="p-5">
        <h2 className="serif text-[22px]">{title(cmp.base_document_id)} → {title(cmp.revised_document_id)}</h2>
        <p className="mt-1 text-[13px] text-ink/55">{tx("Modificadas", "Modified")} {r.stats.modified} · {tx("Adicionadas", "Added")} {r.stats.added} · {tx("Removidas", "Removed")} {r.stats.removed} · {tx("Movidas", "Moved")} {r.stats.moved}{r.stats.uncertain ? ` · ${r.stats.uncertain} ${tx("pareamentos incertos", "uncertain pairings")}` : ""}</p>
        {r.warnings.length > 0 && <ul className="mt-2 text-[12.5px] text-[#7a5a17]">{r.warnings.map((w) => <li key={w}>⚠ {w}</li>)}</ul>}
        <ul className="mt-4 space-y-3" data-testid="findings">
          {r.findings.map((f) => (
            <li key={f.id} className="rounded-2xl bg-white p-4">
              <div className="flex flex-wrap items-center gap-2"><Pill tone={sev(f.severity)}>{f.severity}</Pill><b className="text-[14.5px] font-medium">{f.title}</b></div>
              <p className="mt-1 text-[13.5px]">{f.what}</p>
              <p className="mt-1 text-[13px] text-ink/60">{f.impact} <span className="text-ink/40">({tx("explicação por regra", "rule-based explanation")})</span></p>
              <p className="mt-1 text-[12px] text-ink/45">{[f.refA, f.refB].filter(Boolean).join(" → ")}</p>
            </li>))}
          {!r.findings.length && <li className="text-ink/60">{tx("Nenhuma diferença relevante.", "No relevant differences.")}</li>}
        </ul>
      </Card>
      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold"><Icon name="sparkle" size={16} /> {tx("Explicação com fontes", "Explanation with sources")}</h2>
        {cmp.explanation ? <Cited text={cmp.explanation} citations={cmp.citations} model={cmp.model} /> : <p className="mt-2 text-[13.5px] text-ink/60">{tx("Sem explicação por IA nesta comparação.", "No AI explanation for this comparison.")}</p>}
      </Card>
    </div>
  );
}

function Cited({ text, citations, model }: { text: string; citations: Cit[]; model: string | null }) {
  return (
    <div data-testid="cited">
      <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed">{text.split(/(\[\d+\])/).map((part, i) => /^\[\d+\]$/.test(part) ? <a key={i} href={`#cit-${part.slice(1, -1)}`} onClick={(e) => { e.preventDefault(); document.getElementById(`cit-${part.slice(1, -1)}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }} className="mx-0.5 rounded bg-[#e8eedb] px-1 text-[11.5px] font-semibold text-[#2f4a22] no-underline">{part.slice(1, -1)}</a> : part)}</p>
      {citations.length > 0 && <ol className="mt-4 space-y-2 border-t border-[#ecebe3] pt-3">{citations.map((c) => <li key={c.n} id={`cit-${c.n}`} className="text-[12.5px]"><b>[{c.n}]</b> {c.title} · {tx("p.", "p.")} {c.page}<span className="block italic text-ink/60">“{c.quote}”</span></li>)}</ol>}
      {model && <p className="mt-3 text-[11.5px] text-ink/45">{tx("Gerado por IA", "AI-generated")} ({model}). {tx("Não é aconselhamento jurídico.", "Not legal advice.")}</p>}
    </div>
  );
}

// ───────────── ask ─────────────
function Ask({ c }: { c: AgentCtx }) {
  const [docs] = useDocs(c);
  const ready = (docs ?? []).filter((d) => d.extraction_status === "done");
  const [sel, setSel] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [history, setHistory] = useState<Qa[]>([]);
  const a = useAsync();
  const loadH = useCallback(async () => setHistory(await c.client.select<Qa>("ci_questions", "select=id,question,answer,citations,model,created_at,document_ids&order=created_at.desc&limit=20")), [c.client]);
  useEffect(() => { loadH().catch(() => undefined); }, [loadH]);
  const ask = () => a.run(async () => { await c.client.post("/api/ci/ask", { documentIds: sel, question: q, language: lang() }); setQ(""); await loadH(); });
  return (
    <>
      <Head title={tx("Perguntas", "Questions")} sub={tx("Respostas só com base nos documentos escolhidos, sempre com a página de origem.", "Answers only from the chosen documents, always with the source page.")} />
      {!c.providers.ai ? <div className="mt-6"><Notice tone="warn">{tx("IA ainda não configurada neste ambiente.", "AI isn't configured in this environment yet.")}</Notice></div> : (
        <Card className="mt-6 p-5">
          <div className="flex flex-wrap gap-2">{ready.map((d) => <label key={d.id} className={cx("flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-[13px]", sel.includes(d.id) ? "border-[#3b5a2a] bg-[#eef3e4]" : "border-[#dedbd0] bg-white")}><input type="checkbox" className="sr-only" checked={sel.includes(d.id)} onChange={() => setSel(sel.includes(d.id) ? sel.filter((x) => x !== d.id) : [...sel, d.id].slice(-4))} />{d.title}</label>)}
            {!ready.length && <span className="text-[13.5px] text-ink/60">{tx("Nenhum documento lido ainda.", "No documents read yet.")}</span>}</div>
          <div className="mt-3 flex gap-2"><input className={input} placeholder={tx("Ex.: Qual é o prazo de pagamento?", "e.g. What is the payment term?")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sel.length && q.trim().length > 1 && !a.busy && ask()} data-testid="question" /><Btn onClick={ask} disabled={a.busy || !sel.length || q.trim().length < 2 || !canWrite(c)} data-testid="ask">{a.busy ? "…" : tx("Perguntar", "Ask")}</Btn></div>
          {a.err && <div className="mt-3"><Notice tone="bad">{a.err}</Notice></div>}
        </Card>
      )}
      <ul className="mt-6 space-y-4">{history.map((h) => <li key={h.id}><Card className="p-5"><p className="text-[14.5px] font-medium">{h.question}</p><Cited text={h.answer} citations={h.citations} model={h.model} /></Card></li>)}</ul>
    </>
  );
}
