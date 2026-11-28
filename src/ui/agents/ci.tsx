// Forma Contract Intelligence — live app, built on the approved demo layout (agentsbyforma.com/demo/contract-intelligence):
//   Analisar  — two slots (original + revised), each read page by page (PDF/scan by AI, TXT by rules), then compare.
//   Caso      — "I found N relevant changes": findings on the left, side-by-side clauses on the right, AI analysis with
//               page citations and questions about the two documents.
//   Casos / Documentos — history and library.
// The comparison is deterministic and is the source of truth; AI only explains and answers, always citing pages.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { extOf, lang, sha256Hex, tx } from "../../agents/client";
import type { Comparison, Finding, Op, Pair } from "../../ci";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { Wave } from "../portal/art";
import { OrgLogo, PoweredBy } from "../portal/logo";
import { SignedOutAgent, useAgentAccess, type AgentCtx } from "./shell";

interface Doc { id: string; title: string; mime: string; bytes: number; pages: number | null; extraction_status: string; extraction_method: string | null; extraction_error: string | null; created_at: string }
interface Cit { n: number; documentId: string; title: string; page: number; quote: string }
interface Cmp { id: string; base_document_id: string; revised_document_id: string; side: string; result: Comparison; explanation: string | null; citations: Cit[]; model: string | null; created_at: string }
interface Qa { id: string; question: string; answer: string; citations: Cit[]; model: string; created_at: string; document_ids: string[] }

const MAX = 32 * 1024 * 1024;

const EXPLAIN_KEY = (id: string) => `ci-explain-${id}`;
const canWrite = (c: AgentCtx) => ["owner", "admin", "operator"].includes(c.role);
const base = (ws: string) => `#/ci/${ws}`;
const SEV: Record<string, [string, string]> = { high: [tx("Alta", "High"), "bg-[#f6e1dc] text-[#9a3a26]"], medium: [tx("Média", "Medium"), "bg-[#f6eedc] text-[#7a5a17]"], low: [tx("Baixa", "Low"), "bg-[#eceae2] text-ink/65"] };
const FIND_ICON: Record<string, IconName> = { scale: "scale", shield: "shield", percent: "percent", shieldOff: "shieldOff", calendar: "calendar", obligation: "obligation", globe: "globe", list: "list", file: "file" };
const docLabel = (d?: Doc | null) => (d ? `${d.mime === "application/pdf" ? "PDF" : "TXT"}${d.pages ? ` · ${d.pages} ${tx("páginas", "pages")}` : ""}${d.extraction_method === "claude_ocr" ? ` · ${tx("lido por IA", "read by AI")}` : ""}` : "");

// ───────────── app + frame ─────────────
export function CiApp({ ws, tab = "", id }: { ws: string; tab?: string; id?: string }) {
  const { session, api, state, ctx, err } = useAgentAccess("contract-intelligence", ws);
  if (!session || !api) return <SignedOutAgent />;
  const route = tab === "caso" && id ? "case" : tab === "casos" || tab === "compare" || tab === "ask" ? "cases" : tab === "documentos" || tab === "documents" ? "docs" : "new";
  return (
    <Frame ws={ws} ctx={ctx} route={route}>
      {state === "loading" ? <p className="py-24 text-center text-ink/55" role="status">{tx("Carregando…", "Loading…")}</p>
        : state === "denied" ? <Denied ws={ws} />
        : state === "error" ? <p className="py-20 text-center text-[#a33a2c]">{err}</p>
        : ctx && (route === "case" ? <CaseView key={id} c={ctx} id={id!} /> : route === "cases" ? <Cases c={ctx} /> : route === "docs" ? <Documents c={ctx} /> : <NewReview c={ctx} />)}
    </Frame>
  );
}

function Denied({ ws }: { ws: string }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-20 text-center" data-testid="denied">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f0efe8]"><Icon name="lock" size={24} /></span>
      <h1 className="serif mt-5 text-[30px]">{tx("Este agente não está ativo neste workspace.", "This agent isn't active in this workspace.")}</h1>
      <a href={`#/workspace?org=${ws}`} className="mt-6 inline-block rounded-full bg-[#24331f] px-5 py-2.5 text-[14px] text-white">{tx("Voltar ao Workspace", "Back to Workspace")}</a>
    </div>
  );
}

function Frame({ ws, ctx, route, children }: { ws: string; ctx: AgentCtx | null; route: string; children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const nav: [string, string, IconName, string][] = [
    ["new", tx("Analisar", "Analyze"), "search", base(ws)],
    ["docs", tx("Documentos", "Documents"), "layers", `${base(ws)}/documentos`],
    ["cases", tx("Casos", "Cases"), "folder", `${base(ws)}/casos`],
  ];
  const on = (id: string) => id === route || (id === "cases" && route === "case");
  const brand = (
    <div className="min-w-0">
      {ctx?.logo ? <span className="flex items-center gap-2"><OrgLogo src={ctx.logo} name={ctx.wsName} className="!h-7" /></span>
        : <a href={`#/workspace?org=${ws}`} className="serif text-[28px] font-semibold leading-none tracking-[-0.035em]">forma<span className="text-[#8aa070]">.</span></a>}
      <span className="mt-1 block text-[14px] text-ink/70">Contract Intelligence</span>
    </div>
  );
  const items = nav.map(([id, label, ic, href]) => (
    <a key={id} href={href} onClick={() => setMenu(false)} aria-current={on(id) ? "page" : undefined} data-testid={`nav-${id}`}
      className={cx("flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors", on(id) ? "bg-[#e4e9d8] font-medium text-[#1f2c1b]" : "text-ink/70 hover:bg-black/[0.035] hover:text-ink")}>
      <Icon name={ic} size={19} /> {label}
    </a>
  ));
  const foot = (
    <div className="border-t border-[#e4e1d6] pt-4">
      <a href={`#/workspace?org=${ws}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-black/[0.035]">
        <span className="serif grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e8e6dc] text-[15px]">{(ctx?.wsName || "F").slice(0, 1)}</span>
        <span className="min-w-0"><b className="block truncate text-[14px] font-medium">{ctx?.wsName || "Workspace"}</b><small className="flex items-center gap-1 text-[12.5px] text-ink/55"><Icon name="arrowLeft" size={13} /> {tx("Voltar ao Workspace", "Back to Workspace")}</small></span>
      </a>
      {ctx?.logo && <PoweredBy className="mt-2 block px-2 text-ink/45" />}
    </div>
  );
  return (
    <div className="portal min-h-dvh bg-[#f6f4ee] text-[#1b1d1a] lg:grid lg:grid-cols-[248px_minmax(0,1fr)]" data-testid="ci-app">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-[#e4e1d6] bg-[#f1efe7] px-4 py-6 lg:flex" aria-label="Contract Intelligence">
        <div className="px-2">{brand}</div>
        <nav className="grid gap-1">{items}</nav>
        <div className="mt-auto">{foot}</div>
      </aside>
      <header className="sticky top-0 z-40 border-b border-[#e4e1d6] bg-[#f6f4ee]/95 backdrop-blur lg:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)]">
          <div className="flex min-w-0 items-baseline gap-2">
            {ctx?.logo ? <OrgLogo src={ctx.logo} name={ctx.wsName} className="!h-6" /> : <span className="serif text-[24px] font-semibold tracking-[-0.035em]">forma<span className="text-[#8aa070]">.</span></span>}
            <span className="truncate text-[14px] text-ink/70">Contract Intelligence</span>
          </div>
          <button className="grid h-11 w-11 place-items-center rounded-xl hover:bg-black/[0.04]" aria-expanded={menu} aria-label={menu ? tx("Fechar menu", "Close menu") : tx("Abrir menu", "Open menu")} onClick={() => setMenu(!menu)} data-testid="ci-menu"><Icon name={menu ? "x" : "menu"} size={22} /></button>
        </div>
        {menu && <div className="border-t border-[#e4e1d6] px-4 pb-4 pt-3"><nav className="grid gap-1">{items}</nav><div className="mt-3">{foot}</div></div>}
      </header>
      <main id="conteudo" className="min-w-0">{children}</main>
    </div>
  );
}

// ───────────── shared bits ─────────────
function PagesLoader({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 96" className={cx("h-12 w-14 shrink-0 text-[#3b5a2a]", className)} aria-hidden="true">
      <g>{[0, 1, 2].map((i) => <path key={i} className="ci-page" d={`M${26 + i * 16} ${80 - i * 9}V${30 - i * 9}L${64 + i * 16} ${18 - i * 9}V${68 - i * 9}Z`} fill="currentColor" fillOpacity={0.1 + i * 0.07} stroke="currentColor" strokeOpacity=".45" />)}</g>
      <line className="ci-scan" x1="54" x2="104" y1="6" y2="-8" stroke="#6f8f45" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
const Dots = () => <span aria-hidden="true"><span className="ci-dot">.</span><span className="ci-dot">.</span><span className="ci-dot">.</span></span>;
function Bar({ value }: { value: number | null }) {
  return <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[#e8e6dc]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined}>
    <div className="ci-bar h-full rounded-full bg-[#3b5a2a] transition-[width] duration-500" style={{ width: `${value == null ? 14 : Math.max(6, value)}%` }} /></div>;
}
const btnDark = "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#24331f] px-5 text-[15px] font-medium text-white shadow-[0_6px_16px_-8px_rgb(31_44_27/.6)] transition-colors hover:bg-[#1b2817] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#a9bd86]/50 disabled:cursor-not-allowed disabled:bg-[#24331f]/40 disabled:shadow-none";
const btnLine = "inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-[#d9d6cb] bg-white px-5 text-[15px] font-medium text-ink hover:border-[#9fb382] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#a9bd86]/50 disabled:opacity-50";
function Eyebrow({ children }: { children: ReactNode }) { return <p className="text-[12.5px] font-medium uppercase tracking-[0.12em] text-ink/55">{children}</p>; }
function Alert({ children, tone = "bad" }: { children: ReactNode; tone?: "bad" | "warn" | "neutral" }) {
  return <p role={tone === "bad" ? "alert" : "status"} className={cx("flex items-start gap-2 rounded-2xl px-4 py-3 text-[14px]", tone === "bad" ? "bg-[#f6e4e0] text-[#8d3424]" : tone === "warn" ? "bg-[#fbf5e8] text-[#7a5a17]" : "bg-[#eeede6] text-ink/70")}><Icon name={tone === "neutral" ? "info" : "alert"} size={16} className="mt-0.5 shrink-0" /><span>{children}</span></p>;
}

function useDocs(c: AgentCtx) {
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const load = useCallback(async () => { const d = await c.client.select<Doc>("ci_documents", "select=id,title,mime,bytes,pages,extraction_status,extraction_method,extraction_error,created_at&order=created_at.desc"); setDocs(d); return d; }, [c.client]);
  useEffect(() => { load().catch(() => setDocs([])); }, [load]);
  return [docs, load] as const;
}

/** Uploads one file and reads it page by page (resumable). Reports real progress only. */
type Reading = { phase: "upload" | "read" | "done" | "error"; read: number; total: number | null; error?: string };
async function readDocument(c: AgentCtx, id: string, onStep: (r: Reading) => void) {
  for (let i = 0; i < 25; i++) {
    const r = await c.client.post<{ done: boolean; pages: number; read?: number }>("/api/ci/extract", { documentId: id });
    onStep({ phase: r.done ? "done" : "read", read: r.done ? r.pages : r.read ?? 0, total: r.pages });
    if (r.done) return;
  }
  throw new Error(tx("A leitura está demorando mais que o normal. Abra Documentos para continuar.", "Reading is taking longer than usual. Open Documents to continue."));
}
async function uploadDocument(c: AgentCtx, f: File, onStep: (r: Reading) => void): Promise<Doc> {
  const type = f.type || (/\.txt$/i.test(f.name) ? "text/plain" : /\.pdf$/i.test(f.name) ? "application/pdf" : "");
  if (!["application/pdf", "text/plain"].includes(type)) throw new Error(tx("Envie um PDF (inclusive escaneado) ou TXT.", "Upload a PDF (scans included) or TXT."));
  if (f.size > MAX) throw new Error(tx("Arquivo acima de 32 MB.", "File over 32 MB."));
  if (type === "application/pdf" && !c.providers.ai) throw new Error(tx("A leitura de PDF usa IA, que ainda não está configurada. Envie em TXT por enquanto.", "Reading PDFs uses AI, which isn't configured yet. Upload a TXT for now."));
  const file = f.type ? f : new File([f], f.name, { type });
  onStep({ phase: "upload", read: 0, total: null });
  const sha = await sha256Hex(file);
  const path = await c.client.upload("ci", file, extOf(file));
  const doc = await c.client.insert<Doc>("ci_documents", { title: f.name.replace(/\.(pdf|txt)$/i, "").slice(0, 200), storage_path: path, mime: type, bytes: f.size, sha256: sha });
  await readDocument(c, doc.id, onStep);
  return doc;
}

// ───────────── Analisar: new review ─────────────
type Slot = { doc: Doc | null; reading: Reading | null; error: string; name: string };
const emptySlot: Slot = { doc: null, reading: null, error: "", name: "" };

function NewReview({ c }: { c: AgentCtx }) {
  const [docs, loadDocs] = useDocs(c);
  const [slots, setSlots] = useState<{ a: Slot; b: Slot }>({ a: emptySlot, b: emptySlot });
  const [side, setSide] = useState<"supplier" | "client">("supplier");
  const [stage, setStage] = useState(-1);
  const [err, setErr] = useState("");
  const [recent, setRecent] = useState<Cmp[]>([]);
  useEffect(() => { c.client.select<Cmp>("ci_comparisons", "select=id,base_document_id,revised_document_id,side,result,model,created_at&order=created_at.desc&limit=3").then(setRecent).catch(() => undefined); }, [c.client]);
  const set = (k: "a" | "b", s: Partial<Slot>) => setSlots((x) => ({ ...x, [k]: { ...x[k], ...s } }));
  const take = async (k: "a" | "b", f: File) => {
    set(k, { ...emptySlot, name: f.name, reading: { phase: "upload", read: 0, total: null } });
    try {
      const doc = await uploadDocument(c, f, (r) => set(k, { reading: r }));
      const all = await loadDocs();
      set(k, { doc: all.find((d) => d.id === doc.id) ?? doc, reading: { phase: "done", read: 0, total: null } });
    } catch (e) { set(k, { reading: null, error: e instanceof Error ? e.message : String(e) }); }
  };
  const pick = (k: "a" | "b", d: Doc) => set(k, { ...emptySlot, doc: d, name: d.title });
  const ready = slots.a.doc && slots.b.doc && slots.a.doc.extraction_status === "done" && slots.b.doc.extraction_status === "done";
  const busy = stage >= 0 || [slots.a, slots.b].some((s) => s.reading && s.reading.phase !== "done");
  const run = async () => {
    if (!ready || busy) return;
    if (slots.a.doc!.id === slots.b.doc!.id) { setErr(tx("Escolha dois documentos diferentes.", "Choose two different documents.")); return; }
    setErr(""); setStage(0);
    try {
      await new Promise((r) => setTimeout(r, 350));
      setStage(1);
      const r = await c.client.post<{ id: string }>("/api/ci/compare", { baseId: slots.a.doc!.id, revisedId: slots.b.doc!.id, side, explain: false, language: lang() });
      setStage(2);
      if (c.providers.ai) try { sessionStorage.setItem(EXPLAIN_KEY(r.id), "1"); } catch { /* ignore */ }
      location.hash = `${base(c.ws)}/caso/${r.id}`;
    } catch (e) { setStage(-1); setErr(e instanceof Error ? e.message : String(e)); }
  };
  const ready2 = (docs ?? []).filter((d) => d.extraction_status === "done");
  const STAGES = [tx("Documentos lidos", "Documents read"), tx("Alinhando cláusulas e identificando mudanças", "Aligning clauses and identifying changes"), tx("Abrindo o caso", "Opening the case")];
  return (
    <div className="relative mx-auto max-w-[760px] px-5 pb-20 pt-8 sm:px-8 lg:pt-14" data-testid="ci-new">
      <Wave className="pointer-events-none absolute -right-10 top-4 hidden h-[150px] w-[480px] text-[#9fb382] opacity-50 md:block" n={22} />
      <div className="relative">
        <Eyebrow>{tx("Revisão de contrato", "Contract review")}</Eyebrow>
        <h1 className="serif mt-3 text-[38px] leading-[1.05] sm:text-[50px]">{tx("Vamos revisar seus documentos.", "Let's review your documents.")}</h1>
        <p className="mt-4 max-w-[36rem] text-[16.5px] leading-relaxed text-ink/60">{tx("Adicione o contrato original e a versão revisada. A Forma alinha as cláusulas, encontra cada diferença de texto com uma comparação determinística e depois explica o que importa.", "Add the original and the revised contract. Forma aligns the clauses, finds every textual difference with a deterministic comparison, then explains what matters.")}</p>
      </div>
      {!c.providers.ai && <div className="mt-6"><Alert tone="warn">{tx("IA não configurada neste ambiente: a comparação de arquivos TXT funciona; leitura de PDF, análise e perguntas ficam indisponíveis.", "AI isn't configured here: comparing TXT files works; PDF reading, analysis and questions are unavailable.")}</Alert></div>}
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <SlotCard k="a" label={tx("Contrato original", "Original contract")} slot={slots.a} docs={ready2} disabled={!canWrite(c) || stage >= 0} onFile={(f) => take("a", f)} onPick={(d) => pick("a", d)} onClear={() => set("a", emptySlot)} />
        <SlotCard k="b" label={tx("Contrato revisado", "Revised contract")} slot={slots.b} docs={ready2} disabled={!canWrite(c) || stage >= 0} onFile={(f) => take("b", f)} onPick={(d) => pick("b", d)} onClear={() => set("b", emptySlot)} />
      </div>
      <fieldset className="mt-6">
        <legend className="text-[14px] font-medium text-ink/80">{tx("Você revisa como", "You're reviewing as")}</legend>
        <div className="mt-2 inline-flex rounded-xl border border-[#e0ddd2] bg-white p-1" role="radiogroup">
          {([["supplier", tx("Contratada (fornecedor)", "Supplier")], ["client", tx("Contratante (cliente)", "Client")]] as const).map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={side === v} onClick={() => setSide(v)} className={cx("h-10 rounded-lg px-4 text-[14px] transition-colors", side === v ? "bg-[#e4e9d8] font-medium text-[#1f2c1b]" : "text-ink/65 hover:text-ink")}>{l}</button>
          ))}
        </div>
      </fieldset>
      {err && <div className="mt-5"><Alert>{err}</Alert></div>}
      <div className="mt-7 flex flex-wrap gap-3">
        <button className={btnDark} disabled={!ready || busy || !canWrite(c)} onClick={run} data-testid="compare">{stage >= 0 ? <>{tx("Comparando", "Comparing")}<Dots /></> : <>{tx("Comparar documentos", "Compare documents")} <Icon name="arrowRight" size={18} /></>}</button>
      </div>
      {!canWrite(c) && <p className="mt-3 text-[13.5px] text-ink/55">{tx("Seu acesso é só de leitura neste workspace.", "Your access is read-only in this workspace.")}</p>}
      {stage >= 0 && (
        <ol className="anim-rise mt-6 grid gap-2.5 rounded-2xl border border-[#e4e1d6] bg-white p-5" aria-live="polite" data-testid="compare-progress">
          {STAGES.map((s, i) => (
            <li key={s} className="flex items-center gap-3 text-[14.5px]">
              <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-full", i < stage ? "bg-[#3b5a2a] text-white" : i === stage ? "border-2 border-[#3b5a2a] border-t-transparent animate-spin" : "border border-[#d5d2c6]")}>{i < stage && <Icon name="check" size={13} />}</span>
              <span className={cx(i > stage && "text-ink/40", i === stage && "font-medium")}>{s}{i === 1 && <small className="block text-[12.5px] font-normal text-ink/50">{tx("Por regras, sem IA: é a fonte da verdade.", "Rule-based, no AI: this is the source of truth.")}</small>}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-8 max-w-[40rem] text-[13px] leading-relaxed text-ink/50">{tx("PDFs, inclusive escaneados, são lidos página a página pela IA; TXT é lido sem IA. As diferenças são calculadas por regras e a IA só explica, sempre citando a página. Os arquivos ficam guardados só no seu workspace. Não é aconselhamento jurídico.", "PDFs, scans included, are read page by page by AI; TXT is read without AI. Differences are computed by rules and AI only explains, always citing the page. Files stay in your workspace only. Not legal advice.")}</p>
      {recent.length > 0 && (
        <section className="mt-12">
          <h2 className="text-[13px] font-medium uppercase tracking-[0.1em] text-ink/55">{tx("Comparações recentes", "Recent comparisons")}</h2>
          <CaseList c={c} rows={recent} docs={docs ?? []} />
        </section>
      )}
    </div>
  );
}

function SlotCard({ k, label, slot, docs, disabled, onFile, onPick, onClear }: { k: string; label: string; slot: Slot; docs: Doc[]; disabled: boolean; onFile: (f: File) => void; onPick: (d: Doc) => void; onClear: () => void }) {
  const [over, setOver] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const r = slot.reading;
  const box = "relative flex min-h-[190px] flex-col items-center justify-center rounded-[22px] border px-5 py-6 text-center transition-colors";
  if (r && r.phase !== "done") {
    const pdf = /\.pdf$/i.test(slot.name);
    const label2 = r.phase === "upload" ? tx("Enviando com segurança", "Uploading securely")
      : !pdf ? tx("Separando páginas", "Splitting pages")
      : !r.total ? tx("Lendo as primeiras páginas com IA", "Reading the first pages with AI")
      : tx(`Lendo páginas ${Math.min(r.read + 1, r.total)}–${Math.min(r.read + 8, r.total)} de ${r.total}`, `Reading pages ${Math.min(r.read + 1, r.total)}–${Math.min(r.read + 8, r.total)} of ${r.total}`);
    return (
      <div className={cx(box, "border-[#cfd6c0] bg-white")} data-testid={`slot-${k}`} aria-live="polite">
        <PagesLoader />
        <b className="mt-3 block max-w-full truncate text-[15px] font-medium">{slot.name}</b>
        <span className="mt-1 text-[13.5px] text-ink/60">{label2}<Dots /></span>
        <div className="w-full max-w-[240px]"><Bar value={r.phase === "upload" ? 4 : r.total ? (r.read / r.total) * 100 : null} /></div>
      </div>
    );
  }
  if (slot.doc) return (
    <div className={cx(box, "border-[#b9c8a0] bg-[#fbfcf7]")} data-testid={`slot-${k}`} data-ready="true">
      <span className="text-[#3b5a2a]"><Icon name="checkCircle" size={28} /></span>
      <p className="mt-2 text-[12.5px] font-medium uppercase tracking-[0.08em] text-ink/50">{label}</p>
      <b className="mt-1 block max-w-full truncate text-[15.5px] font-medium">{slot.doc.title}</b>
      <span className="mt-1 text-[13px] text-ink/55">{docLabel(slot.doc)}</span>
      {!disabled && <button type="button" onClick={onClear} className="mt-3 text-[13.5px] font-medium text-[#2f4a22] underline decoration-[#b7c99a] underline-offset-4">{tx("Trocar", "Replace")}</button>}
    </div>
  );
  if (choosing) return (
    <div className={cx(box, "items-stretch justify-start border-[#d9d6cb] bg-white text-left")} data-testid={`slot-${k}`}>
      <div className="flex items-center justify-between"><b className="text-[14.5px] font-medium">{label}</b><button type="button" className="grid h-9 w-9 place-items-center rounded-lg hover:bg-black/[0.04]" aria-label={tx("Fechar", "Close")} onClick={() => setChoosing(false)}><Icon name="x" size={17} /></button></div>
      <ul className="mt-2 max-h-[200px] space-y-1 overflow-y-auto">{docs.map((d) => <li key={d.id}><button type="button" onClick={() => { onPick(d); setChoosing(false); }} className="w-full rounded-xl px-3 py-2 text-left hover:bg-[#f2f4ec]"><b className="block truncate text-[14px] font-medium">{d.title}</b><small className="text-[12.5px] text-ink/55">{docLabel(d)}</small></button></li>)}</ul>
    </div>
  );
  return (
    <label className={cx(box, "cursor-pointer border-dashed bg-[#fdfcf9]", over ? "border-[#6f8a52] bg-[#f4f7ee]" : "border-[#d9d6cb] hover:border-[#9fb382]", disabled && "pointer-events-none opacity-60")} data-testid={`slot-${k}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
      <span className="text-[#3b5a2a]"><Icon name="upload" size={26} /></span>
      <b className="mt-3 text-[16px] font-medium">{label}</b>
      <span className="mt-1 text-[13.5px] text-ink/55">{tx("PDF (até escaneado) ou TXT · arraste e solte", "PDF (scans too) or TXT · drag and drop")}</span>
      <input type="file" accept="application/pdf,text/plain,.pdf,.txt" className="sr-only" disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} data-testid={`file-${k}`} />
      {slot.error && <span className="mt-3 text-[13px] text-[#9a3a26]" role="alert">{slot.error}</span>}
      {docs.length > 0 && !disabled && <button type="button" onClick={(e) => { e.preventDefault(); setChoosing(true); }} className="mt-3 text-[13.5px] font-medium text-[#2f4a22] underline decoration-[#b7c99a] underline-offset-4" data-testid={`pick-${k}`}>{tx("ou escolha um já enviado", "or choose one already uploaded")}</button>}
    </label>
  );
}

// ───────────── Caso: comparison result ─────────────
function CaseView({ c, id }: { c: AgentCtx; id: string }) {
  const [cmp, setCmp] = useState<Cmp | null | undefined>(undefined);
  const [docs] = useDocs(c);
  const [sel, setSel] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [mode, setMode] = useState<"key" | "all" | "full">("key");
  const [explaining, setExplaining] = useState(false);
  const [explainErr, setExplainErr] = useState("");
  const [qa, setQa] = useState<Qa[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  const [askErr, setAskErr] = useState("");
  const [draft, setDraft] = useState("");
  const leftRef = useRef<HTMLDivElement>(null);
  const load = useCallback(async () => {
    const [row] = await c.client.select<Cmp>("ci_comparisons", `id=eq.${id}&select=id,base_document_id,revised_document_id,side,result,explanation,citations,model,created_at`);
    setCmp(row ?? null);
    return row;
  }, [c.client, id]);
  const loadQa = useCallback(async (row: Cmp) => {
    setQa(await c.client.select<Qa>("ci_questions", `document_ids=cs.{${row.base_document_id},${row.revised_document_id}}&select=id,question,answer,citations,model,created_at,document_ids&order=created_at.asc&limit=50`));
  }, [c.client]);
  const explain = useCallback(async () => {
    setExplaining(true); setExplainErr("");
    try { const e = await c.client.post<{ explanation: string; citations: Cit[]; model: string }>("/api/ci/compare", { comparisonId: id, explain: true, language: lang() }); setCmp((x) => x && { ...x, ...e }); }
    catch (e) { setExplainErr(e instanceof Error ? e.message : String(e)); }
    finally { setExplaining(false); }
  }, [c.client, id]);
  useEffect(() => {
    load().then((row) => {
      if (!row) return;
      loadQa(row).catch(() => undefined);
      let auto = false;
      try { auto = sessionStorage.getItem(EXPLAIN_KEY(id)) === "1"; sessionStorage.removeItem(EXPLAIN_KEY(id)); } catch { /* ignore */ }
      if (auto && !row.explanation && c.providers.ai) explain();
    }).catch(() => setCmp(null));
  }, [load, loadQa, explain, id, c.providers.ai]);
  const A = docs?.find((d) => d.id === cmp?.base_document_id) ?? null;
  const B = docs?.find((d) => d.id === cmp?.revised_document_id) ?? null;
  if (cmp === undefined) return <p className="py-24 text-center text-ink/55" role="status">{tx("Carregando…", "Loading…")}</p>;
  if (cmp === null) return <div className="px-6 py-20 text-center"><p className="serif text-[26px]">{tx("Caso não encontrado.", "Case not found.")}</p><a className="mt-4 inline-block underline" href={`${base(c.ws)}/casos`}>{tx("Ver casos", "See cases")}</a></div>;
  const R = cmp.result, F = R.findings;
  const shown = all ? F : F.slice(0, 4);
  const selected = F.find((f) => f.id === sel) ?? null;
  const ask = async (question: string) => {
    const q = question.trim();
    if (q.length < 2 || pending) return;
    setPending(q); setDraft(""); setAskErr("");
    setTimeout(() => leftRef.current?.scrollTo({ top: leftRef.current.scrollHeight, behavior: "smooth" }), 50);
    try { await c.client.post("/api/ci/ask", { documentIds: [cmp.base_document_id, cmp.revised_document_id], question: q, language: lang() }); await loadQa(cmp); }
    catch (e) { setDraft(q); setAskErr(e instanceof Error ? e.message : String(e)); }
    finally { setPending(null); setTimeout(() => leftRef.current?.scrollTo({ top: leftRef.current.scrollHeight, behavior: "smooth" }), 50); }
  };
  const choose = (f: Finding) => {
    const next = sel === f.id ? null : f.id;
    setSel(next);
    if (next) { if (mode === "full") setMode("key"); setTimeout(() => document.querySelector(`[data-finding-pair="${f.id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60); }
  };
  const nameA = A?.title ?? tx("Original", "Original"), nameB = B?.title ?? tx("Revisado", "Revised");
  const sideLabel = cmp.side === "client" ? tx("contratante", "the client") : tx("contratada", "the supplier");
  const facts = [`${R.stats.modified} ${tx(R.stats.modified === 1 ? "modificada" : "modificadas", "modified")}`, `${R.stats.added} ${tx(R.stats.added === 1 ? "incluída" : "incluídas", "added")}`, `${R.stats.removed} ${tx(R.stats.removed === 1 ? "removida" : "removidas", "removed")}`, ...(R.stats.moved ? [`${R.stats.moved} ${tx(R.stats.moved === 1 ? "renumerada" : "renumeradas", "renumbered")}`] : [])].join(" · ");
  const chips = [tx("Quais são as mudanças mais importantes?", "What are the most important changes?"), tx("Quais mudanças podem aumentar meus custos?", "Which changes could increase my costs?"), tx("Alguma garantia foi removida?", "Did they remove any guarantees?"), tx("O que mudou no pagamento?", "What changed in the payment terms?"), tx("Quais são as novas obrigações?", "Show me all new obligations.")];
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh" data-testid="ci-case">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-[#e4e1d6] px-4 sm:px-6 lg:h-16">
        <a href={`${base(c.ws)}/casos`} className="flex shrink-0 items-center gap-1.5 rounded-lg px-1.5 py-1 text-[14.5px] font-medium hover:bg-black/[0.04]"><Icon name="arrowLeft" size={17} /> {tx("Casos", "Cases")}</a>
        <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink/55">{nameA} → {nameB}</span>
        <a href={base(c.ws)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl hover:bg-black/[0.04]" aria-label={tx("Nova comparação", "New comparison")} title={tx("Nova comparação", "New comparison")}><Icon name="plus" size={20} /></a>
        <button type="button" onClick={() => downloadReport(cmp, nameA, nameB)} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-[#24331f] px-3.5 text-[14px] font-medium text-white hover:bg-[#1b2817]" data-testid="report"><Icon name="download" size={17} /><span className="hidden sm:inline">{tx("Relatório", "Report")}</span></button>
      </div>
      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,46%)_minmax(0,1fr)]">
        {/* Analysis */}
        <section className="flex min-h-0 flex-col lg:border-r lg:border-[#e4e1d6]" aria-label={tx("Análise", "Analysis")}>
          <div ref={leftRef} className="min-h-0 flex-1 px-5 pb-6 pt-7 sm:px-8 lg:overflow-y-auto">
            <Eyebrow>{tx("Comparação de contrato", "Contract comparison")}</Eyebrow>
            <h1 className="serif mt-3 text-[32px] leading-[1.08] sm:text-[40px]" data-testid="case-title">{F.length ? tx(`Encontrei ${F.length} ${F.length === 1 ? "mudança relevante" : "mudanças relevantes"} na versão revisada.`, `I found ${F.length} relevant change${F.length === 1 ? "" : "s"} in the revised contract.`) : tx("Não encontrei mudanças relevantes na versão revisada.", "I found no relevant changes in the revised contract.")}</h1>
            <p className="mt-3 text-[16px] text-ink/60">{F.length ? tx("Aqui está um resumo do que mudou e do impacto possível para o seu negócio.", "Here's a summary of what changed and the potential impact for your business.") : tx("Os dois documentos têm o mesmo conteúdo nas cláusulas comparadas.", "Both documents have the same content in the compared clauses.")}</p>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-ink/60"><span>{tx("Revisando como", "Reviewing as")} <b className="font-medium text-ink/80">{sideLabel}</b></span><span className="flex items-center gap-1.5" title={tx("Diferenças calculadas por comparação determinística de palavras.", "Differences come from a deterministic word-level comparison.")}><Icon name="info" size={14} /> {facts}</span></p>
            {R.warnings.length > 0 && <div className="mt-4"><Alert tone="warn">{[...new Set(R.warnings)].join(" ")}</Alert></div>}
            {R.stats.uncertain > 0 && <div className="mt-3"><Alert tone="neutral">{tx(`${R.stats.uncertain} cláusula(s) com pareamento incerto: confira manualmente.`, `${R.stats.uncertain} clause(s) with uncertain alignment: check manually.`)}</Alert></div>}
            <ul className="mt-6 grid gap-3" data-testid="findings">
              {shown.map((f) => (
                <li key={f.id}>
                  <button type="button" onClick={() => choose(f)} aria-pressed={sel === f.id} data-testid={`finding-${f.id}`}
                    className={cx("flex w-full items-center gap-4 rounded-[20px] border bg-white px-4 py-4 text-left transition-[border-color,box-shadow] sm:px-5", sel === f.id ? "border-[#8ea46d] shadow-[0_0_0_3px_rgb(169_189_134/.25)]" : "border-[#e4e1d6] hover:border-[#c9d3b6]")}>
                    <span className="shrink-0 text-ink/55"><Icon name={FIND_ICON[f.icon ?? "file"] ?? "file"} size={22} /></span>
                    <span className="min-w-0 flex-1"><b className="serif block text-[18px] font-semibold leading-snug">{f.title}</b><small className="mt-1 block text-[14px] leading-snug text-ink/60">{f.what}</small></span>
                    <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-[12.5px] font-medium", SEV[f.severity][1])}>{SEV[f.severity][0]}</span>
                    <Icon name="chevronRight" size={17} className="hidden shrink-0 text-ink/40 sm:block" />
                  </button>
                  {sel === f.id && <div className="lg:hidden"><FindingDetail f={f} /></div>}
                </li>
              ))}
            </ul>
            {F.length > 4 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="mt-3 inline-flex h-11 items-center gap-1.5 rounded-xl px-2 text-[14.5px] font-medium text-[#2f4a22]">{all ? tx("Mostrar menos", "Show fewer") : tx(`Ver todas as ${F.length} mudanças`, `View all ${F.length} changes`)} <Icon name="chevronDown" size={16} className={all ? "rotate-180" : ""} /></button>}

            {/* AI analysis */}
            <section className="mt-8 rounded-[22px] border border-[#e4e1d6] bg-[#fbfaf6] p-5" aria-label={tx("Análise da IA", "AI analysis")} data-testid="ai-analysis">
              <p className="flex items-center gap-2 text-[14px] font-semibold"><Icon name="sparkle" size={16} /> {tx("Análise da IA", "AI analysis")} <span className="rounded-full bg-[#eceae2] px-2 py-0.5 text-[11.5px] font-normal text-ink/60">{tx("com fontes", "with sources")}</span></p>
              {cmp.explanation ? <div className="anim-rise"><Cited text={cmp.explanation} citations={cmp.citations} model={cmp.model} /></div>
                : explaining ? <div className="mt-3 flex items-center gap-4" data-testid="explain-progress"><PagesLoader /><p className="text-[14px] text-ink/65">{tx("A IA está lendo as cláusulas alteradas e buscando as fontes", "AI is reading the changed clauses and finding sources")}<Dots /><small className="block text-[12.5px] text-ink/50">{tx("Costuma levar de 10 a 30 segundos.", "Usually takes 10 to 30 seconds.")}</small></p></div>
                : c.providers.ai ? <div className="mt-3"><p className="text-[14px] text-ink/60">{tx("Peça uma explicação do impacto, com citação das páginas.", "Ask for an explanation of the impact, citing the pages.")}</p>{explainErr && <div className="mt-3"><Alert>{explainErr}</Alert></div>}{canWrite(c) && F.length > 0 && <button type="button" className={cx(btnLine, "mt-3 h-11")} onClick={explain} data-testid="explain">{tx("Gerar análise", "Generate analysis")}</button>}</div>
                : <p className="mt-2 text-[14px] text-ink/60">{tx("IA ainda não configurada neste ambiente.", "AI isn't configured in this environment yet.")}</p>}
            </section>

            {/* Questions */}
            {(qa.length > 0 || pending) && (
              <div className="mt-6 grid gap-4" aria-live="polite" data-testid="thread">
                {qa.map((q) => (
                  <div key={q.id} className="grid gap-2">
                    <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[#e4e9d8] px-4 py-2.5 text-[14.5px]">{q.question}</p>
                    <div className="rounded-2xl border border-[#e4e1d6] bg-white px-4 py-3"><p className="flex items-center gap-1.5 text-[13px] font-medium text-ink/70"><Icon name="sparkle" size={14} /> Forma</p><Cited text={q.answer} citations={q.citations} model={q.model} /></div>
                  </div>
                ))}
                {pending && <div className="grid gap-2"><p className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[#e4e9d8] px-4 py-2.5 text-[14.5px]">{pending}</p><div className="flex items-center gap-3 rounded-2xl border border-[#e4e1d6] bg-white px-4 py-3" data-testid="ask-progress"><PagesLoader className="h-9 w-11" /><p className="text-[14px] text-ink/65">{tx("Procurando a resposta nos documentos", "Looking for the answer in the documents")}<Dots /></p></div></div>}
              </div>
            )}
            {askErr && <div className="mt-3"><Alert>{askErr}</Alert></div>}
          </div>

          {/* Composer */}
          {c.providers.ai && canWrite(c) && (
            <div className="sticky bottom-0 z-10 shrink-0 border-t border-[#e4e1d6] bg-[#f6f4ee]/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-8">
              {qa.length === 0 && !pending && <div className="-mx-1 mb-2.5 flex gap-2 overflow-x-auto px-1 pb-1">{chips.map((q) => <button key={q} type="button" onClick={() => ask(q)} className="h-9 shrink-0 rounded-full border border-[#dedbd0] bg-white px-3.5 text-[13.5px] text-ink/75 hover:border-[#9fb382]">{q}</button>)}</div>}
              <form onSubmit={(e) => { e.preventDefault(); ask(draft); }} className="rounded-2xl border border-[#dedbd0] bg-white p-2 focus-within:border-[#8ea46d]">
                <label htmlFor="ci-q" className="sr-only">{tx("Pergunte sobre as mudanças", "Ask about the changes")}</label>
                <textarea id="ci-q" rows={1} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(draft); } }} placeholder={tx("Pergunte algo sobre as mudanças…", "Ask a question about the changes…")} className="block max-h-32 min-h-[44px] w-full resize-none bg-transparent px-2.5 py-2.5 text-[16px] outline-none" data-testid="question" />
                <div className="flex items-center justify-between gap-2 px-1"><span className="text-[12px] text-ink/45">{tx("Respostas só com base nos dois documentos, citando a página.", "Answers only from the two documents, citing the page.")}</span>
                  <button type="submit" disabled={draft.trim().length < 2 || !!pending} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#3b5a2a] text-white disabled:bg-[#3b5a2a]/35" aria-label={tx("Enviar", "Send")} data-testid="ask"><Icon name="arrowUp" size={18} /></button></div>
              </form>
            </div>
          )}
        </section>

        {/* Documents canvas */}
        <section className="min-h-0 border-t border-[#e4e1d6] p-4 sm:p-6 lg:flex lg:flex-col lg:border-t-0" aria-label={tx("Documentos", "Documents")}>
          <div className="mb-3 inline-flex max-w-full overflow-x-auto rounded-2xl border border-[#e4e1d6] bg-[#fbfaf6] p-1" role="tablist">
            {([["key", tx("Principais mudanças", "Key findings")], ["all", tx("Todas as diferenças", "Every difference")], ["full", tx("Documentos completos", "Full documents")]] as const).map(([m, l]) => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cx("h-10 shrink-0 rounded-xl px-4 text-[14.5px] transition-colors", mode === m ? "bg-[#e4e9d8] font-medium text-[#1f2c1b]" : "text-ink/65 hover:text-ink")} data-testid={`mode-${m}`}>{l}</button>
            ))}
          </div>
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-[22px] border border-[#e4e1d6] bg-[#fdfcf9] lg:flex lg:flex-col">
            <div className="hidden grid-cols-2 border-b border-[#e4e1d6] md:grid">
              {[[A, nameA], [B, nameB]].map(([d, n], i) => <div key={i} className={cx("flex items-center gap-3 px-5 py-3.5", i === 1 && "border-l border-[#e4e1d6]")}><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#e4e1d6] bg-white"><Icon name="file" size={17} /></span><span className="min-w-0"><b className="block truncate text-[14.5px] font-medium">{n as string}</b><small className="text-[12.5px] text-ink/50">{docLabel(d as Doc | null)}</small></span></div>)}
            </div>
            <div className="min-h-0 flex-1 lg:overflow-y-auto" data-testid="canvas">
              {mode === "full" ? <FullDocs c={c} a={cmp.base_document_id} b={cmp.revised_document_id} />
                : <PairRows pairs={mode === "key" ? R.pairs.filter((p) => F.some((f) => samePair(f, p))) : R.pairs} findings={F} sel={sel} onSel={(f) => choose(f)} />}
            </div>
            {selected && <div className="hidden border-t border-[#e4e1d6] bg-white lg:block"><FindingDetail f={selected} onClose={() => setSel(null)} /></div>}
          </div>
        </section>
      </div>
    </div>
  );
}

const pairKey = (p: { a: { num: string } | null; b: { num: string } | null }) => `${p.a?.num ?? "-"}>${p.b?.num ?? "-"}`;
const findingKey = (f: Finding) => `${/§([\w.]+)/.exec(f.refA ?? "")?.[1] ?? "-"}>${/§([\w.]+)/.exec(f.refB ?? "")?.[1] ?? "-"}`;
const samePair = (f: Finding, p: Pair) => findingKey(f) === pairKey(p);

function FindingDetail({ f, onClose }: { f: Finding; onClose?: () => void }) {
  return (
    <div className="anim-rise px-5 py-4" data-testid="finding-detail">
      <div className="flex items-start gap-3">
        <h3 className="serif min-w-0 flex-1 text-[19px] font-semibold leading-snug">{f.title}</h3>
        <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium", SEV[f.severity][1])}>{tx("Impacto", "Impact")} {SEV[f.severity][0].toLowerCase()}</span>
        {onClose && <button type="button" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg hover:bg-black/[0.04]" aria-label={tx("Fechar", "Close")}><Icon name="x" size={17} /></button>}
      </div>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div><h4 className="text-[12.5px] font-medium uppercase tracking-[0.08em] text-ink/50">{tx("O que mudou", "What changed")}</h4><p className="mt-1 text-[14px] leading-relaxed">{f.what}</p><p className="mt-1 text-[12.5px] text-ink/50">{[f.refA, f.refB].filter(Boolean).join(" → ")}</p></div>
        <div><h4 className="text-[12.5px] font-medium uppercase tracking-[0.08em] text-ink/50">{tx("Impacto possível", "Potential impact")} <span className="normal-case tracking-normal text-ink/40">· {tx("interpretação por regras", "rule-based interpretation")}</span></h4><p className="mt-1 text-[14px] leading-relaxed">{f.impact}</p></div>
      </div>
      <details className="mt-3 text-[13.5px]"><summary className="cursor-pointer font-medium text-[#2f4a22]">{tx("Texto original e revisado", "Original and revised text")}</summary>
        <p className="mt-2"><b className="font-medium">{tx("Original", "Original")}:</b> {f.original ?? tx("— (não existia)", "— (not present)")}</p>
        <p className="mt-1"><b className="font-medium">{tx("Revisado", "Revised")}:</b> {f.revised ?? tx("— (removido)", "— (removed)")}</p></details>
    </div>
  );
}

function Highlighted({ ops, which }: { ops: Op[]; which: "a" | "b" }) {
  const segs = ops.filter((o) => o.t === "eq" || o.t === (which === "a" ? "del" : "ins")).map((o) => ({ hl: o.t !== "eq", s: o.s }));
  for (let i = 1; i < segs.length - 1; i++) if (!segs[i].hl && !segs[i].s.trim() && segs[i - 1].hl && segs[i + 1].hl) segs[i].hl = true;
  const merged: { hl: boolean; s: string }[] = [];
  for (const g of segs) { const last = merged[merged.length - 1]; if (last && last.hl === g.hl) last.s += g.s; else merged.push({ ...g }); }
  return <>{merged.map((g, i) => g.hl ? <mark key={i} className={cx("rounded px-0.5", which === "a" ? "bg-[#f6dad3] text-[#5a1f14]" : "bg-[#dfe9cc] text-[#24331f]")}>{g.s}</mark> : <span key={i}>{g.s}</span>)}</>;
}

function Side({ p, which }: { p: Pair; which: "a" | "b" }) {
  const cl = which === "a" ? p.a : p.b;
  if (!cl) return <div className="flex h-full min-h-[64px] items-center justify-center gap-2 rounded-xl border border-dashed border-[#dcd8cc] bg-[repeating-linear-gradient(135deg,#f4f2ec_0_8px,#faf9f5_8px_16px)] text-[13.5px] text-ink/50">{which === "b" ? <><Icon name="minusCircle" size={16} /> {tx("Cláusula removida", "Clause removed")}</> : <><Icon name="plus" size={16} /> {tx("Não existia", "Not present")}</>}</div>;
  const body = p.kind === "removed" ? <mark className="rounded bg-[#f6dad3] px-0.5">{cl.text}</mark>
    : p.kind === "added" ? <mark className="rounded bg-[#dfe9cc] px-0.5">{cl.text}</mark>
    : p.ops ? <Highlighted ops={p.ops} which={which} /> : cl.text;
  return (
    <div>
      <p className="serif text-[16px] leading-[1.75]" style={{ fontWeight: 400, letterSpacing: 0 }}><span className="mr-1" style={{ fontWeight: 600 }}>{cl.num}.</span> {body}</p>
      <p className="mt-1 text-[12px] text-ink/45">{cl.page ? `${tx("p.", "p.")} ${cl.page}` : ""}{(p.kind === "moved-modified" || p.kind === "moved") && which === "b" && p.a ? ` · ${tx(`renumerada de §${p.a.num}`, `renumbered from §${p.a.num}`)}` : ""}{p.uncertain && which === "b" ? ` · ${tx("pareamento incerto", "uncertain alignment")}` : ""}</p>
    </div>
  );
}

function PairRows({ pairs, findings, sel, onSel }: { pairs: Pair[]; findings: Finding[]; sel: string | null; onSel: (f: Finding) => void }) {
  if (!pairs.length) return <p className="px-6 py-14 text-center text-[14.5px] text-ink/55">{tx("Nenhuma diferença de texto entre as versões.", "No textual differences between the versions.")}</p>;
  return (
    <div className="divide-y divide-[#ebe8df]">
      {pairs.map((p, i) => {
        const f = findings.find((x) => samePair(x, p));
        const cl = p.b ?? p.a!;
        const head = <h3 className="serif mb-2 text-[17px] font-semibold">{cl.heading ? `${cl.num.split(".")[0]}. ${cl.heading}` : `${tx("Cláusula", "Clause")} ${cl.num}`}</h3>;
        return (
          <div key={i} data-finding-pair={f?.id} onClick={() => f && onSel(f)} className={cx("grid gap-4 px-5 py-5 md:grid-cols-2 md:gap-0 md:px-0 md:py-0", f && "cursor-pointer", f && f.id === sel && "bg-[#f4f7ee]")}>
            <div className="md:px-6 md:py-5"><span className="mb-1 block text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink/40 md:hidden">{tx("Original", "Original")}</span>{head}<Side p={p} which="a" /></div>
            <div className="md:border-l md:border-[#ebe8df] md:px-6 md:py-5"><span className="mb-1 block text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink/40 md:hidden">{tx("Revisado", "Revised")}</span>{head}<Side p={p} which="b" /></div>
          </div>
        );
      })}
    </div>
  );
}

function FullDocs({ c, a, b }: { c: AgentCtx; a: string; b: string }) {
  const [pages, setPages] = useState<Record<string, { page: number; text: string }[]> | null>(null);
  useEffect(() => {
    Promise.all([a, b].map((id) => c.client.select<{ page: number; text: string }>("ci_pages", `document_id=eq.${id}&select=page,text&order=page.asc`)))
      .then(([pa, pb]) => setPages({ [a]: pa, [b]: pb })).catch(() => setPages({ [a]: [], [b]: [] }));
  }, [c.client, a, b]);
  if (!pages) return <p className="py-14 text-center text-ink/55">{tx("Carregando…", "Loading…")}</p>;
  return (
    <div className="grid md:grid-cols-2">
      {[a, b].map((id, i) => (
        <div key={id} className={cx("px-5 py-5 md:px-6", i === 1 && "border-t border-[#ebe8df] md:border-l md:border-t-0")}>
          <span className="mb-2 block text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink/40 md:hidden">{i === 0 ? tx("Original", "Original") : tx("Revisado", "Revised")}</span>
          {pages[id].map((p) => <div key={p.page} className="mb-5"><p className="text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink/40">{tx("Página", "Page")} {p.page}</p><p className="serif mt-1 whitespace-pre-wrap text-[15px] leading-[1.7]" style={{ fontWeight: 400, letterSpacing: 0 }}>{p.text}</p></div>)}
        </div>
      ))}
    </div>
  );
}

function downloadReport(cmp: Cmp, nameA: string, nameB: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const R = cmp.result;
  const rows = R.findings.map((f) => `<tr><td>${SEV[f.severity][0]}</td><td><b>${esc(f.title)}</b><br>${esc(f.what)}</td><td>${esc(f.impact)}</td><td>${esc([f.refA, f.refB].filter(Boolean).join(" → "))}</td></tr>`).join("");
  const diff = R.pairs.map((p) => `<tr><td>${esc(p.a?.num ?? "—")} → ${esc(p.b?.num ?? "—")}</td><td>${p.ops ? p.ops.map((o) => (o.t === "eq" ? esc(o.s) : o.t === "del" ? `<del>${esc(o.s)}</del>` : `<ins>${esc(o.s)}</ins>`)).join("") : esc((p.a ?? p.b)!.text)}</td></tr>`).join("");
  const html = `<!doctype html><meta charset="utf-8"><title>${esc(tx("Relatório de comparação", "Comparison report"))}</title><style>body{font:14px/1.55 Georgia,serif;margin:40px auto;color:#22241f;max-width:1000px;padding:0 20px}td,th{border-bottom:1px solid #e6e3da;padding:8px;vertical-align:top;text-align:left}del{background:#f6dad3}ins{background:#e0eacd;text-decoration:none}.n{color:#7a5a17}</style>
<h1>${esc(tx("Relatório de comparação de contrato", "Contract comparison report"))}</h1><p>${esc(nameA)} → ${esc(nameB)} · ${new Date(cmp.created_at).toLocaleString()}</p><p class="n">${esc(tx("Diferenças calculadas por comparação determinística. O impacto é interpretação por regras; não é aconselhamento jurídico.", "Differences computed deterministically. Impact is rule-based interpretation, not legal advice."))}</p>
<h2>${esc(tx("Mudanças relevantes", "Relevant changes"))} (${R.findings.length})</h2><table><tr><th>${esc(tx("Impacto", "Impact"))}</th><th>${esc(tx("Mudança", "Change"))}</th><th>${esc(tx("Impacto possível", "Potential impact"))}</th><th>${esc(tx("Referência", "Reference"))}</th></tr>${rows}</table>
${cmp.explanation ? `<h2>${esc(tx("Análise da IA", "AI analysis"))}</h2><div style="white-space:pre-wrap">${esc(cmp.explanation)}</div><ol>${cmp.citations.map((ct) => `<li>[${ct.n}] ${esc(ct.title)} · p. ${ct.page}: “${esc(ct.quote)}”</li>`).join("")}</ol>` : ""}
<h2>${esc(tx("Todas as diferenças de texto", "Every textual difference"))}</h2><table><tr><th>${esc(tx("Cláusula", "Clause"))}</th><th>${esc(tx("Texto", "Text"))}</th></tr>${diff}</table>`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  const l = document.createElement("a"); l.href = url; l.download = "comparacao-contrato.html"; l.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Renders AI text: light markdown plus clickable [n] citations, as React elements (never HTML). */
function inline(text: string, key: string) {
  return text.split(/(\[\d+\]|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/).map((part, i) => {
    const k = `${key}-${i}`;
    if (/^\[\d+\]$/.test(part)) {
      const n = part.slice(1, -1);
      return <a key={k} href={`#cit-${key.split("-")[0]}-${n}`} onClick={(e) => { e.preventDefault(); (e.currentTarget.closest("[data-cited]")?.querySelector(`[data-cit="${n}"]`) as HTMLElement | null)?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }} className="mx-0.5 rounded bg-[#e8eedb] px-1 text-[11.5px] font-semibold text-[#2f4a22] no-underline">{n}</a>;
    }
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={k} className="font-semibold">{part.slice(2, -2)}</strong>;
    if (/^\*[^*]+\*$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>;
    return part;
  });
}
function Markdownish({ text }: { text: string }) {
  const blocks: JSX.Element[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { blocks.push(<ul key={`ul${blocks.length}`} className="ml-4 list-disc space-y-1.5">{list.map((li, i) => <li key={i}>{inline(li, `li${blocks.length}-${i}`)}</li>)}</ul>); list = []; } };
  text.split("\n").forEach((raw, i) => {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    if (bullet) { list.push(bullet[1]); return; }
    flush();
    if (!line.trim()) return;
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    if (h) blocks.push(<h3 key={i} className="mt-2 text-[15px] font-semibold text-ink">{inline(h[1], `h${i}`)}</h3>);
    else blocks.push(<p key={i}>{inline(line, `p${i}`)}</p>);
  });
  flush();
  return <div className="mt-2 space-y-2.5 text-[14.5px] leading-relaxed">{blocks}</div>;
}
function Cited({ text, citations, model }: { text: string; citations: Cit[]; model: string | null }) {
  return (
    <div data-testid="cited" data-cited>
      <Markdownish text={text} />
      {citations.length > 0 && <ol className="mt-4 space-y-2 border-t border-[#ecebe3] pt-3">{citations.map((ct) => <li key={ct.n} data-cit={ct.n} className="text-[12.5px]"><b>[{ct.n}]</b> {ct.title} · {tx("p.", "p.")} {ct.page}<span className="block italic text-ink/60">“{ct.quote}”</span></li>)}</ol>}
      {model && <p className="mt-3 text-[11.5px] text-ink/45">{tx("Gerado por IA", "AI-generated")} ({model}). {tx("Não é aconselhamento jurídico.", "Not legal advice.")}</p>}
    </div>
  );
}

// ───────────── Casos ─────────────
function CaseList({ c, rows, docs }: { c: AgentCtx; rows: Cmp[]; docs: Doc[] }) {
  const t = (id: string) => docs.find((d) => d.id === id)?.title ?? "—";
  return (
    <ul className="mt-3 grid gap-3" data-testid="cases">
      {rows.map((h) => (
        <li key={h.id}><a href={`${base(c.ws)}/caso/${h.id}`} className="flex items-center gap-4 rounded-[20px] border border-[#e4e1d6] bg-white px-5 py-4 hover:border-[#c9d3b6]">
          <span className="text-ink/55"><Icon name="scale" size={22} /></span>
          <span className="min-w-0 flex-1"><b className="block truncate text-[15.5px] font-medium">{t(h.base_document_id)} → {t(h.revised_document_id)}</b><small className="text-[13px] text-ink/55">{h.result.findings.length} {tx(h.result.findings.length === 1 ? "mudança relevante" : "mudanças relevantes", "relevant changes")}{h.model ? ` · ${tx("com análise da IA", "with AI analysis")}` : ""} · {new Date(h.created_at).toLocaleDateString()}</small></span>
          <Icon name="chevronRight" size={18} className="text-ink/40" />
        </a></li>
      ))}
    </ul>
  );
}
function Cases({ c }: { c: AgentCtx }) {
  const [docs] = useDocs(c);
  const [rows, setRows] = useState<Cmp[] | null>(null);
  useEffect(() => { c.client.select<Cmp>("ci_comparisons", "select=id,base_document_id,revised_document_id,side,result,model,created_at&order=created_at.desc&limit=50").then(setRows).catch(() => setRows([])); }, [c.client]);
  return (
    <div className="mx-auto max-w-[860px] px-5 pb-20 pt-8 sm:px-8 lg:pt-14">
      <Eyebrow>{tx("Casos", "Cases")}</Eyebrow>
      <h1 className="serif mt-3 text-[36px] leading-tight sm:text-[46px]">{tx("Suas revisões.", "Your reviews.")}</h1>
      <p className="mt-3 text-[16px] text-ink/60">{tx("Cada caso guarda as mudanças encontradas, a análise e as perguntas feitas.", "Each case keeps its findings, analysis and questions.")}</p>
      {rows === null ? <p className="mt-8 text-ink/55">{tx("Carregando…", "Loading…")}</p>
        : rows.length ? <CaseList c={c} rows={rows} docs={docs ?? []} />
        : <div className="mt-8 rounded-[22px] border border-dashed border-[#d9d6cb] px-6 py-12 text-center"><p className="text-[15px] text-ink/60">{tx("Nenhuma comparação ainda.", "No comparisons yet.")}</p><a href={base(c.ws)} className={cx(btnDark, "mt-4")}>{tx("Comparar documentos", "Compare documents")} <Icon name="arrowRight" size={18} /></a></div>}
    </div>
  );
}

// ───────────── Documentos ─────────────
function Documents({ c }: { c: AgentCtx }) {
  const [docs, load] = useDocs(c);
  const [open, setOpen] = useState<string | null>(null);
  const [job, setJob] = useState<{ name: string; r: Reading } | null>(null);
  const [err, setErr] = useState("");
  const upload = async (f: File) => {
    setErr(""); setJob({ name: f.name, r: { phase: "upload", read: 0, total: null } });
    try { await uploadDocument(c, f, (r) => setJob({ name: f.name, r })); await load(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); await load().catch(() => undefined); }
    finally { setJob(null); }
  };
  const resume = async (d: Doc) => {
    setErr(""); setJob({ name: d.title, r: { phase: "read", read: 0, total: d.pages } });
    try { await readDocument(c, d.id, (r) => setJob({ name: d.title, r })); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setJob(null); await load().catch(() => undefined); }
  };
  const status = (d: Doc) => d.extraction_status === "done" ? [tx("Lido", "Read"), "bg-[#e8eedb] text-[#2f4a22]"] : d.extraction_status === "error" ? [tx("Erro na leitura", "Reading failed"), "bg-[#f6e4e0] text-[#9a3a26]"] : [tx("Leitura incompleta", "Not fully read"), "bg-[#f6eedc] text-[#7a5a17]"];
  return (
    <div className="mx-auto max-w-[860px] px-5 pb-20 pt-8 sm:px-8 lg:pt-14">
      <Eyebrow>{tx("Documentos", "Documents")}</Eyebrow>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <h1 className="serif min-w-0 flex-1 text-[36px] leading-tight sm:text-[46px]">{tx("Seus documentos.", "Your documents.")}</h1>
        {canWrite(c) && <label className={cx(btnDark, "cursor-pointer")}><Icon name="upload" size={17} /> {tx("Enviar documento", "Upload document")}<input type="file" accept="application/pdf,text/plain,.pdf,.txt" className="sr-only" disabled={!!job} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} data-testid="upload-doc" /></label>}
      </div>
      <p className="mt-3 text-[16px] text-ink/60">{tx("Tudo o que foi enviado para comparar ou consultar neste workspace.", "Everything uploaded to compare or consult in this workspace.")}</p>
      {job && (
        <div className="anim-rise mt-6 flex items-center gap-4 rounded-[20px] border border-[#e4e1d6] bg-white p-5" data-testid="read-progress">
          <PagesLoader />
          <div className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{job.name}</b><span className="text-[13.5px] text-ink/60">{job.r.phase === "upload" ? tx("Enviando com segurança", "Uploading securely") : job.r.total ? tx(`Lendo ${job.r.read} de ${job.r.total} páginas`, `Read ${job.r.read} of ${job.r.total} pages`) : tx("Lendo as primeiras páginas", "Reading the first pages")}<Dots /></span><Bar value={job.r.phase === "upload" ? 4 : job.r.total ? (job.r.read / job.r.total) * 100 : null} /></div>
        </div>
      )}
      {err && <div className="mt-5"><Alert>{err}</Alert></div>}
      <ul className="mt-6 grid gap-3" data-testid="docs">
        {docs === null ? <li className="text-ink/55">{tx("Carregando…", "Loading…")}</li>
          : !docs.length ? <li className="rounded-[22px] border border-dashed border-[#d9d6cb] px-6 py-12 text-center text-ink/60">{tx("Nenhum documento ainda.", "No documents yet.")}</li>
          : docs.map((d) => { const [label, cls] = status(d); return (
            <li key={d.id} className="rounded-[20px] border border-[#e4e1d6] bg-white px-5 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#eef0e6] text-[#3b5a2a]"><Icon name="file" size={18} /></span>
                <span className="min-w-0 flex-1"><b className="block truncate text-[15px] font-medium">{d.title}</b><small className="text-[13px] text-ink/55">{docLabel(d)} · {(d.bytes / 1024).toFixed(0)} KB · {new Date(d.created_at).toLocaleDateString()}</small></span>
                <span className={cx("rounded-full px-2.5 py-1 text-[12.5px] font-medium", cls)}>{label}</span>
                {d.extraction_status === "done" && <button type="button" className="h-10 rounded-xl px-3 text-[14px] font-medium text-[#2f4a22] hover:bg-[#f2f4ec]" onClick={() => setOpen(open === d.id ? null : d.id)}>{open === d.id ? tx("Fechar", "Close") : tx("Ver texto", "View text")}</button>}
                {canWrite(c) && d.extraction_status !== "done" && <button type="button" disabled={!!job} className="h-10 rounded-xl border border-[#d9d6cb] px-3 text-[14px] font-medium disabled:opacity-50" onClick={() => resume(d)}>{tx("Continuar leitura", "Resume reading")}</button>}
              </div>
              {d.extraction_error && <p className="mt-2 text-[13px] text-[#9a3a26]">{d.extraction_error}</p>}
              {open === d.id && <PagesView c={c} id={d.id} />}
            </li>); })}
      </ul>
    </div>
  );
}
function PagesView({ c, id }: { c: AgentCtx; id: string }) {
  const [pages, setPages] = useState<{ page: number; text: string }[] | null>(null);
  useEffect(() => { c.client.select<{ page: number; text: string }>("ci_pages", `document_id=eq.${id}&select=page,text&order=page.asc`).then(setPages).catch(() => setPages([])); }, [c.client, id]);
  const body = useMemo(() => pages?.map((p) => <div key={p.page}><p className="text-[11.5px] font-medium uppercase tracking-[0.08em] text-ink/45">{tx("Página", "Page")} {p.page}</p><p className="serif mt-1 whitespace-pre-wrap text-[14.5px] leading-relaxed" style={{ fontWeight: 400, letterSpacing: 0 }}>{p.text}</p></div>), [pages]);
  if (!pages) return <p className="mt-3 text-ink/55">…</p>;
  return <div className="mt-3 max-h-[440px] space-y-4 overflow-y-auto rounded-2xl bg-[#faf9f5] p-4">{body}</div>;
}


