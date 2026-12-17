// Contract Intelligence — shared types, data access and small UI pieces.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { extOf, lang, sha256Hex, tx } from "../../agents/client";
import type { AiReading, Comparison, Effect, Finding, Op, Side } from "../../ci";
import { Icon } from "../icons";
import { cx } from "../ui";
import type { AgentCtx } from "./shell";

export interface Doc { id: string; title: string; mime: string; bytes: number; pages: number | null; extraction_status: string; extraction_method: string | null; extraction_error: string | null; created_at: string }
export interface Cit { n: number; documentId: string; title: string; page: number; quote: string }
/** `v: 2` = structured AI reading (validated on display). Without `v`, a free-text summary from an earlier version. */
export interface Expl { v?: number; explanation: string; citations: Cit[]; model: string; at?: string; reading?: AiReading }
export interface Cmp {
  id: string; base_document_id: string; revised_document_id: string; side: Side; result: Comparison; explanation: string | null; citations: Cit[]; model: string | null;
  created_at: string; concerns: string | null; focus: string[]; explanations: Partial<Record<Side, Expl>>;
}
export interface Qa { id: string; question: string; answer: string; citations: Cit[]; model: string; created_at: string; document_ids: string[] }
export type PageRow = { page: number; text: string };

export const MAX_BYTES = 32 * 1024 * 1024;
export const CMP_COLS = "id,base_document_id,revised_document_id,side,result,explanation,citations,model,created_at,concerns,focus,explanations";
export const DOC_COLS = "id,title,mime,bytes,pages,extraction_status,extraction_method,extraction_error,created_at";
export const L = () => (lang() === "en" ? "en" : "pt") as "pt" | "en";
export const canWrite = (c: AgentCtx) => ["owner", "admin", "operator"].includes(c.role);
export const ciBase = (ws: string) => `#/ci/${ws}`;
export const EXPLAIN_KEY = (id: string) => `ci-explain-${id}`;

export const SIDES: { id: Side; label: string; sub: string; impact: string }[] = [
  { id: "supplier", label: tx("Fornecedor / Prestador", "Supplier / Provider"), sub: tx("Minha empresa fornece o produto ou serviço.", "My company provides the product or service."), impact: tx("Impacto para o fornecedor / prestador", "Impact for the supplier / provider") },
  { id: "client", label: tx("Cliente / Contratante", "Client / Buyer"), sub: tx("Minha empresa contrata o produto ou serviço.", "My company buys the product or service."), impact: tx("Impacto para o cliente / contratante", "Impact for the client / buyer") },
  { id: "neutral", label: tx("Análise imparcial", "Impartial review"), sub: tx("Quero entender os impactos para ambas as partes.", "I want to understand the impact on both parties."), impact: tx("Impacto para as partes", "Impact on the parties") },
];
export const sideInfo = (s: Side) => SIDES.find((x) => x.id === s) ?? SIDES[0];

export const FOCUS: { id: string; label: string; topic: string }[] = [
  { id: "pagamentos", label: tx("Pagamentos", "Payments"), topic: "payment" },
  { id: "multas", label: tx("Multas", "Penalties"), topic: "penalty" },
  { id: "responsabilidades", label: tx("Responsabilidades", "Liability"), topic: "liability" },
  { id: "reajustes", label: tx("Reajustes", "Adjustments"), topic: "readjust" },
  { id: "rescisao", label: tx("Rescisão", "Termination"), topic: "termination" },
  { id: "prazos", label: tx("Prazos", "Deadlines"), topic: "deadline" },
  { id: "confidencialidade", label: tx("Confidencialidade", "Confidentiality"), topic: "confidentiality" },
];

/** Badge for a finding: risk level for the represented party, favourable, needs attention, or plain impact level (impartial). */
export function classify(f: Finding, side: Side): { label: string; tone: "bad" | "warn" | "good" | "note" | "muted" } {
  const sev = f.severity;
  if (f.material === false) return { label: tx("Editorial", "Editorial"), tone: "muted" };
  if (f.verify) return { label: tx("Requer verificação", "Needs verification"), tone: "note" };
  if (side === "neutral") return sev === "high" ? { label: tx("Impacto alto", "High impact"), tone: "warn" } : sev === "medium" ? { label: tx("Impacto médio", "Medium impact"), tone: "note" } : { label: tx("Impacto baixo", "Low impact"), tone: "muted" };
  if (f.effect === "favorable") return { label: tx("Favorável", "Favourable"), tone: "good" };
  if (f.effect === "unfavorable") return sev === "high" ? { label: tx("Risco alto", "High risk"), tone: "bad" } : sev === "medium" ? { label: tx("Risco médio", "Medium risk"), tone: "warn" } : { label: tx("Risco baixo", "Low risk"), tone: "note" };
  return { label: tx("Atenção", "Attention"), tone: "note" };
}
export const TONE: Record<string, string> = {
  bad: "bg-[#3A2420] text-[#F0A38E]", warn: "bg-[#3A3020] text-[#ECC77F]", good: "bg-[#1E2238] text-[#A8AFFF]", note: "bg-[#1F2229] text-[#ECC77F]", muted: "bg-[#1F2229] text-ink/65",
};
export const DOT: Record<string, string> = { bad: "bg-[#c0573f]", warn: "bg-[#d39a2c]", good: "bg-[#5f9a3a]", note: "bg-[#b9a46a]", muted: "bg-ink/30" };
export function Badge({ f, side }: { f: Finding; side: Side }) {
  const c = classify(f, side);
  return <span className={cx("inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-medium", TONE[c.tone])} data-badge={c.tone}><span className={cx("h-1.5 w-1.5 rounded-full", DOT[c.tone])} />{c.label}</span>;
}
export const effectLabel = (e?: Effect) => e === "favorable" ? tx("Favorável", "Favourable") : e === "unfavorable" ? tx("Desfavorável", "Unfavourable") : tx("Requer atenção", "Needs review");

/** "Cláusula 4.1 – Pagamento" from the finding's own references (never invented). */
export function clauseTitle(f: Finding) {
  const n = f.numB ?? f.numA;
  return [n ? `${tx("Cláusula", "Clause")} ${n}` : null, f.heading].filter(Boolean).join(" – ") || f.title;
}
/** What changed, result first ("Antecedência para rescisão aumentou de 15 para 30 dias"). */
export const changeTitle = (f: Finding) => f.headline ?? f.title;
/** Where it is: "Cláusula 6.2 · Rescisão · p. 5", from the finding's own references (never invented). */
export function clauseRef(f: Finding) {
  const n = f.numB ?? f.numA, page = f.pageB ?? f.pageA;
  return [n ? `${tx("Cláusula", "Clause")} ${n}` : null, f.category ?? null, page ? `${tx("p.", "p.")} ${page}` : null].filter(Boolean).join(" · ");
}
/** Order: what the person asked to focus on, then risks, then attention points, then favourable; by severity inside. */
export function prioritise<T extends Finding>(fs: T[], focus: string[]): T[] {
  const topics = new Set(FOCUS.filter((x) => focus.includes(x.id)).map((x) => x.topic));
  const eff = { unfavorable: 0, review: 1, favorable: 2 } as Record<string, number>;
  const sev = { high: 0, medium: 1, low: 2 } as Record<string, number>;
  return [...fs].sort((a, b) => {
    const ma = a.material === false ? 1 : 0, mb = b.material === false ? 1 : 0;
    if (ma !== mb) return ma - mb; // editorial changes always last
      const fa = topics.has(a.topic) ? 0 : 1, fb = topics.has(b.topic) ? 0 : 1;
    return fa - fb || (eff[a.effect ?? "review"] - eff[b.effect ?? "review"]) || sev[a.severity] - sev[b.severity];
  });
}

// ───────────── data ─────────────
export function useDocs(c: AgentCtx) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const load = useCallback(async () => { const d = await c.client.select<Doc>("ci_documents", `select=${DOC_COLS}&order=created_at.desc`); setDocs(d); return d; }, [c.client]);
  useEffect(() => { load().catch(() => setDocs([])); }, [load]);
  return [docs, load] as const;
}
export const loadPages = (c: AgentCtx, id: string) => c.client.select<PageRow>("ci_pages", `document_id=eq.${id}&select=page,text&order=page.asc`);

export type Reading = { phase: "upload" | "read" | "done"; read: number; total: number | null };
/** Reads an uploaded document page by page through the server (resumable). Only real progress is reported. */
export async function readDocument(c: AgentCtx, id: string, onStep: (r: Reading) => void) {
  for (let i = 0; i < 25; i++) {
    const r = await c.client.post<{ done: boolean; pages: number; read?: number }>("/api/ci/extract", { documentId: id });
    onStep({ phase: r.done ? "done" : "read", read: r.done ? r.pages : r.read ?? 0, total: r.pages });
    if (r.done) return;
  }
  throw new Error(tx("A leitura está demorando mais que o normal. Ela continua de onde parou em Meus contratos.", "Reading is taking longer than usual. Resume it from My contracts."));
}
export const fileType = (f: File) => f.type || (/\.txt$/i.test(f.name) ? "text/plain" : /\.pdf$/i.test(f.name) ? "application/pdf" : "");
export function checkFile(c: AgentCtx, f: File): string | null {
  const t = fileType(f);
  if (!["application/pdf", "text/plain"].includes(t)) return tx("Formato não suportado. Envie PDF (inclusive escaneado) ou TXT.", "Unsupported format. Upload a PDF (scans included) or TXT.");
  if (f.size > MAX_BYTES) return tx("Arquivo acima de 32 MB.", "File over 32 MB.");
  if (t === "application/pdf" && !c.providers.ai) return tx("A leitura de PDF usa IA, que ainda não está configurada. Envie em TXT por enquanto.", "Reading PDFs uses AI, which isn't configured yet. Upload a TXT for now.");
  return null;
}
export async function uploadFile(c: AgentCtx, f: File): Promise<Doc> {
  const type = fileType(f);
  const file = f.type ? f : new File([f], f.name, { type });
  const sha = await sha256Hex(file);
  const path = await c.client.upload("ci", file, extOf(file));
  return c.client.insert<Doc>("ci_documents", { title: f.name.replace(/\.(pdf|txt)$/i, "").slice(0, 200), storage_path: path, mime: type, bytes: f.size, sha256: sha });
}
/** Page count of a local PDF before upload, when the file states it plainly; null otherwise (never guessed). */
export async function pdfPageCount(f: File): Promise<number | null> {
  if (fileType(f) !== "application/pdf" || f.size > MAX_BYTES) return null;
  try {
    const s = new TextDecoder("latin1").decode(await f.arrayBuffer());
    const n = (s.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
    return n > 0 ? n : null;
  } catch { return null; }
}
export const docLabel = (d?: Pick<Doc, "mime" | "pages" | "extraction_method"> | null) => (d ? [d.mime === "application/pdf" ? "PDF" : "TXT", d.pages ? `${d.pages} ${tx(d.pages === 1 ? "página" : "páginas", d.pages === 1 ? "page" : "pages")}` : null, d.extraction_method === "claude_ocr" ? tx("lido por IA", "read by AI") : null].filter(Boolean).join(" · ") : "");
export const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const fmtDate = (iso: string) => new Date(iso).toLocaleString(lang(), { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// ───────────── UI pieces ─────────────
export function PagesLoader({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 96" className={cx("h-12 w-14 shrink-0 text-[#A8AFFF]", className)} aria-hidden="true">
      <g>{[0, 1, 2].map((i) => <path key={i} className="ci-page" d={`M${26 + i * 16} ${80 - i * 9}V${30 - i * 9}L${64 + i * 16} ${18 - i * 9}V${68 - i * 9}Z`} fill="currentColor" fillOpacity={0.1 + i * 0.07} stroke="currentColor" strokeOpacity=".45" />)}</g>
      <line className="ci-scan" x1="54" x2="104" y1="6" y2="-8" stroke="#6f8f45" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
export const Dots = () => <span aria-hidden="true"><span className="ci-dot">.</span><span className="ci-dot">.</span><span className="ci-dot">.</span></span>;
export function Bar({ value }: { value: number | null }) {
  return <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#1F2229]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined}>
    <div className={cx("h-full rounded-full bg-[#3F4CF2] transition-[width] duration-500", value == null && "ci-bar")} style={{ width: `${value == null ? 14 : Math.max(4, value)}%` }} /></div>;
}
export const btnDark = "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#C3C9FF] px-5 text-[15px] font-medium text-[#0E1014] transition-colors hover:bg-[#D5D9FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50 disabled:cursor-not-allowed disabled:opacity-40";
export const btnLine = "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-[#2C2F37] bg-[#17191E] px-4 text-[14.5px] font-medium text-ink hover:border-[#A8AFFF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#C3C9FF]/50 disabled:opacity-50";
export const btnGhost = "inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-medium text-[#A8AFFF] hover:bg-[#1E2238] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8F98FF] disabled:opacity-50";
export function Eyebrow({ children }: { children: ReactNode }) { return <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-[#8BB876]">{children}</p>; }
export function Alert({ children, tone = "bad" }: { children: ReactNode; tone?: "bad" | "warn" | "neutral" }) {
  return <div role={tone === "bad" ? "alert" : "status"} className={cx("flex items-start gap-2.5 rounded-2xl px-4 py-3 text-[14px] leading-relaxed", tone === "bad" ? "bg-[#3A2420] text-[#F0A38E]" : tone === "warn" ? "bg-[#3A3020] text-[#ECC77F]" : "bg-[#1F2229] text-ink/70")}><Icon name={tone === "neutral" ? "info" : "alert"} size={16} className="mt-0.5 shrink-0" /><div className="min-w-0">{children}</div></div>;
}

export function Highlighted({ ops, which }: { ops: Op[]; which: "a" | "b" }) {
  const segs = ops.filter((o) => o.t === "eq" || o.t === (which === "a" ? "del" : "ins")).map((o) => ({ hl: o.t !== "eq", s: o.s }));
  for (let i = 1; i < segs.length - 1; i++) if (!segs[i].hl && !segs[i].s.trim() && segs[i - 1].hl && segs[i + 1].hl) segs[i].hl = true;
  const merged: { hl: boolean; s: string }[] = [];
  for (const g of segs) { const last = merged[merged.length - 1]; if (last && last.hl === g.hl) last.s += g.s; else merged.push({ ...g }); }
  return <>{merged.map((g, i) => g.hl ? <mark key={i} className={cx("rounded px-0.5", which === "a" ? "bg-[#5A2A22] text-[#F6C2B3] line-through decoration-[#F0A38E]/60" : "bg-[#2A3160] text-[#D5D9FF]")}>{g.s}</mark> : <span key={i}>{g.s}</span>)}</>;
}

/** AI text: light markdown + clickable [n] citations, built as React elements (never HTML). */
function inline(text: string, key: string) {
  return text.split(/(\[\d+\]|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).map((part, i) => {
    const k = `${key}-${i}`;
    if (/^\[\d+\]$/.test(part)) {
      const n = part.slice(1, -1);
      return <button key={k} type="button" onClick={(e) => (e.currentTarget.closest("[data-cited]")?.querySelector(`[data-cit="${n}"]`) as HTMLElement | null)?.scrollIntoView({ behavior: "smooth", block: "nearest" })} className="mx-0.5 rounded bg-[#1E2238] px-1 align-baseline text-[11.5px] font-semibold text-[#A8AFFF]" aria-label={`${tx("Fonte", "Source")} ${n}`}>{n}</button>;
    }
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={k} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>;
    return part;
  });
}
export function Markdownish({ text }: { text: string }) {
  const blocks: JSX.Element[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={`ul${blocks.length}`} className="ml-4 list-disc space-y-1.5 marker:text-[#8F98FF]">{list.map((li, i) => <li key={i}>{inline(li, `li${blocks.length}-${i}`)}</li>)}</ul>); list = []; } };
  text.split("\n").forEach((raw, i) => {
    const line = raw.trimEnd();
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (bullet) { list.push(bullet[1]); return; }
    flush();
    if (!line.trim()) return;
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    if (h) blocks.push(<h3 key={i} className="serif pt-1 text-[17px] font-semibold text-ink">{inline(h[1], `h${i}`)}</h3>);
    else blocks.push(<p key={i}>{inline(line, `p${i}`)}</p>);
  });
  flush();
  return <div className="space-y-2.5 text-[15px] leading-relaxed">{blocks}</div>;
}
export function Cited({ text, citations, model, compact }: { text: string; citations: Cit[]; model: string | null; compact?: boolean }) {
  return (
    <div data-testid="cited" data-cited>
      <Markdownish text={text} />
      {citations.length > 0 && (
        <details className={cx("mt-3 border-t border-[#2C2F37] pt-2.5", compact && "text-[12px]")} open>
          <summary className="cursor-pointer text-[13px] font-medium text-ink/60">{tx("Fontes", "Sources")} ({citations.length})</summary>
          <ol className="mt-2 space-y-2">{citations.map((ct) => <li key={ct.n} data-cit={ct.n} className="text-[12.5px] leading-snug"><b>[{ct.n}]</b> {ct.title} · {tx("p.", "p.")} {ct.page}<span className="block italic text-ink/60">“{ct.quote}”</span></li>)}</ol>
        </details>
      )}
      {model && <p className="mt-2.5 text-[11.5px] text-ink/45">{tx("Gerado por IA a partir dos documentos", "AI-generated from the documents")} ({model}). {tx("Não é aconselhamento jurídico.", "Not legal advice.")}</p>}
    </div>
  );
}
