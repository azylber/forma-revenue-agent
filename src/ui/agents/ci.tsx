// Forma Contract Intelligence — contract review workspace.
//   Nova análise     — mode, documents (new upload or from My contracts), perspective, optional concerns → processing.
//   Análise          — overview, changes, risks & impacts, obligations & deadlines, documents; Ask Forma; PDF export.
//   Histórico / Meus contratos.
// The deterministic comparison is the source of truth; AI only interprets it and always cites the documents.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { lang, tx } from "../../agents/client";
import { pagesText, parties as findParties, type Party, type Side } from "../../ci";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { Wave } from "../portal/art";
import { OrgLogo } from "../portal/logo";
import { SignedOutAgent, useAgentAccess, type AgentCtx } from "./shell";
import {
  Alert, Bar, btnDark, btnGhost, canWrite, checkFile, ciBase, docLabel, Dots, EXPLAIN_KEY, Eyebrow, FOCUS, kb, loadPages, pdfPageCount, readDocument,
  SIDES, uploadFile, useDocs, type Doc, type Reading,
} from "./ci-shared";
import { AnalysisView } from "./ci-analysis";
import { Contracts, History } from "./ci-library";

export function CiApp({ ws, tab = "", id }: { ws: string; tab?: string; id?: string }) {
  const { session, api, state, ctx, err } = useAgentAccess("contract-intelligence", ws);
  if (!session || !api) return <SignedOutAgent />;
  const route = (tab === "analise" || tab === "caso") && id ? "analysis" : ["historico", "casos", "compare", "ask"].includes(tab) ? "history" : ["contratos", "documentos", "documents"].includes(tab) ? "contracts" : "new";
  return (
    <Frame ws={ws} ctx={ctx} route={route}>
      {state === "loading" ? <p className="py-24 text-center text-ink/55" role="status">{tx("Carregando…", "Loading…")}</p>
        : state === "denied" ? <Denied ws={ws} />
        : state === "error" ? <div className="mx-auto max-w-lg px-6 py-20"><Alert>{err}</Alert></div>
        : ctx && (route === "analysis" ? <AnalysisView key={id} c={ctx} id={id!} /> : route === "history" ? <History c={ctx} /> : route === "contracts" ? <Contracts c={ctx} /> : <NewAnalysis c={ctx} />)}
    </Frame>
  );
}

function Denied({ ws }: { ws: string }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-20 text-center" data-testid="denied">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#f0efe8]"><Icon name="lock" size={24} /></span>
      <h1 className="serif mt-5 text-[30px]">{tx("Este agente não está ativo neste workspace.", "This agent isn't active in this workspace.")}</h1>
      <a href={`#/workspace?org=${ws}`} className="mt-6 inline-block rounded-full bg-[#24331f] px-5 py-2.5 text-[14px] text-white">{tx("Voltar ao workspace", "Back to workspace")}</a>
    </div>
  );
}

function Frame({ ws, ctx, route, children }: { ws: string; ctx: AgentCtx | null; route: string; children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const nav: [string, string, IconName, string][] = [
    ["history", tx("Histórico de análises", "Analysis history"), "clock", `${ciBase(ws)}/historico`],
    ["contracts", tx("Meus contratos", "My contracts"), "folder", `${ciBase(ws)}/contratos`],
  ];
  const on = (id: string) => id === route || (id === "history" && route === "analysis");
  const brand = (size: string) => ctx?.logo
    ? <OrgLogo src={ctx.logo} name={ctx.wsName} className="!h-7" />
    : <span className={cx("serif font-semibold leading-none tracking-[-0.035em]", size)}>forma<span className="text-[#8aa070]">.</span></span>;
  const items = (
    <>
      <a href={ciBase(ws)} onClick={() => setMenu(false)} className="mb-3 flex h-12 items-center gap-2.5 rounded-xl bg-[#24331f] px-4 text-[15px] font-medium text-white hover:bg-[#1b2817]" aria-current={route === "new" ? "page" : undefined} data-testid="nav-new"><Icon name="plus" size={19} /> {tx("Nova análise", "New analysis")}</a>
      {nav.map(([id, label, ic, href]) => (
        <a key={id} href={href} onClick={() => setMenu(false)} aria-current={on(id) ? "page" : undefined} data-testid={`nav-${id}`}
          className={cx("flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors", on(id) ? "bg-[#e4e9d8] font-medium text-[#1f2c1b]" : "text-ink/70 hover:bg-black/[0.035] hover:text-ink")}>
          <Icon name={ic} size={19} /> {label}
        </a>
      ))}
    </>
  );
  const back = (
    <a href={`#/workspace?org=${ws}`} className="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-1.5 text-[14.5px] text-ink/70 hover:bg-black/[0.035] hover:text-ink" data-testid="back-workspace">
      <Icon name="arrowLeft" size={18} /> <span className="min-w-0 truncate">{tx("Voltar ao workspace", "Back to workspace")}{ctx?.wsName ? <small className="block truncate text-[12px] text-ink/45">{ctx.wsName}</small> : null}</span>
    </a>
  );
  return (
    <div className="portal min-h-dvh bg-[#f6f4ee] text-[#1b1d1a] lg:grid lg:grid-cols-[236px_minmax(0,1fr)]" data-testid="ci-app">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-[#e4e1d6] bg-[#f1efe7] px-4 pb-5 pt-7 lg:flex" aria-label="Contract Intelligence">
        <a href={ciBase(ws)} className="block px-2">{brand("text-[30px]")}<span className="mt-1.5 block text-[14px] text-ink/65">Contract Intelligence</span></a>
        <nav className="mt-7 grid gap-1">{items}</nav>
        <div className="mt-auto border-t border-[#e4e1d6] pt-3">{back}</div>
      </aside>
      <header className="sticky top-0 z-40 border-b border-[#e4e1d6] bg-[#f6f4ee]/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-4">
          <a href={ciBase(ws)} className="flex min-w-0 items-baseline gap-2">{brand("text-[26px]")}<span className="truncate text-[13.5px] text-ink/65">Contract Intelligence</span></a>
          <button className="grid h-11 w-11 place-items-center rounded-xl border border-[#e4e1d6] bg-white/60" aria-expanded={menu} aria-label={menu ? tx("Fechar menu", "Close menu") : tx("Abrir menu", "Open menu")} onClick={() => setMenu(!menu)} data-testid="ci-menu"><Icon name={menu ? "x" : "menu"} size={21} /></button>
        </div>
        {menu && <div className="border-t border-[#e4e1d6] px-4 pb-4 pt-3"><nav className="grid gap-1">{items}</nav><div className="mt-2 border-t border-[#e4e1d6] pt-2">{back}</div></div>}
      </header>
      <main id="conteudo" className="min-w-0">{children}</main>
    </div>
  );
}

// ───────────── Nova análise ─────────────
type Slot = { file: File | null; pages: number | null; doc: Doc | null; url: string | null };
const empty: Slot = { file: null, pages: null, doc: null, url: null };
type Step = { key: string; label: string; state: "pending" | "active" | "done" | "error" | "skipped"; detail?: string; progress?: number | null };

function NewAnalysis({ c }: { c: AgentCtx }) {
  const [docs, loadDocs] = useDocs(c);
  const [slots, setSlots] = useState<{ a: Slot; b: Slot }>({ a: empty, b: empty });
  const [side, setSide] = useState<Side | null>(null);
  const [concerns, setConcerns] = useState("");
  const [focus, setFocus] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [tried, setTried] = useState(false);
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [partyList, setPartyList] = useState<Party[]>([]);
  const running = useRef(false);
  const ids = useRef<{ a?: string; b?: string; cmp?: string }>({});
  const ready = (docs ?? []).filter((d) => d.extraction_status === "done");
  const set = (k: "a" | "b", s: Slot) => setSlots((x) => { if (x[k].url) URL.revokeObjectURL(x[k].url!); return { ...x, [k]: s }; });
  const takeFile = async (k: "a" | "b", f: File) => {
    const bad = checkFile(c, f);
    if (bad) { setErr(bad); return; }
    setErr("");
    set(k, { file: f, pages: null, doc: null, url: URL.createObjectURL(f) });
    const n = await pdfPageCount(f);
    setSlots((x) => (x[k].file === f ? { ...x, [k]: { ...x[k], pages: n } } : x));
  };
  // Party names, when an already-read document names them explicitly.
  const docB = slots.b.doc ?? slots.a.doc;
  useEffect(() => {
    if (!docB || docB.extraction_status !== "done") { setPartyList([]); return; }
    loadPages(c, docB.id).then((p) => setPartyList(findParties(pagesText(p)))).catch(() => setPartyList([]));
  }, [c, docB]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (running.current) { e.preventDefault(); e.returnValue = ""; } };
    addEventListener("beforeunload", warn); return () => removeEventListener("beforeunload", warn);
  }, []);
  const missing = { a: !slots.a.file && !slots.a.doc, b: !slots.b.file && !slots.b.doc, side: !side };
  const sameDoc = slots.a.doc && slots.b.doc && slots.a.doc.id === slots.b.doc.id;

  const patch = (key: string, p: Partial<Step>) => setSteps((s) => s && s.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const runFrom = async (from: number) => {
    running.current = true;
    try {
      if (from <= 0) {
        patch("prep", { state: "active", detail: undefined });
        for (const k of ["a", "b"] as const) {
          const s = slots[k];
          if (s.doc) { ids.current[k] = s.doc.id; continue; }
          if (ids.current[k]) continue;
          patch("prep", { detail: tx(`Enviando ${s.file!.name} com segurança`, `Uploading ${s.file!.name} securely`) });
          ids.current[k] = (await uploadFile(c, s.file!)).id;
        }
        patch("prep", { state: "done", detail: undefined });
      }
      if (from <= 1) {
        patch("read", { state: "active", detail: undefined });
        for (const k of ["a", "b"] as const) {
          const d = slots[k].doc;
          if (d && d.extraction_status === "done") continue;
          const name = slots[k].file?.name ?? d?.title ?? "";
          await readDocument(c, ids.current[k]!, (r: Reading) => patch("read", {
            detail: r.total ? tx(`${name}: ${r.read} de ${r.total} páginas lidas`, `${name}: ${r.read} of ${r.total} pages read`) : tx(`${name}: lendo as primeiras páginas`, `${name}: reading the first pages`),
            progress: r.total ? (r.read / r.total) * 100 : null,
          }));
        }
        patch("read", { state: "done", detail: undefined, progress: undefined });
        await loadDocs();
      }
      if (from <= 2) {
        patch("cmp", { state: "active" });
        const r = await c.client.post<{ id: string }>("/api/ci/compare", { baseId: ids.current.a, revisedId: ids.current.b, side, explain: false, language: lang(), concerns: concerns.trim() || undefined, focus });
        ids.current.cmp = r.id;
        patch("cmp", { state: "done" });
      }
      if (c.providers.ai && from <= 3) {
        patch("ai", { state: "active", detail: tx("A IA lê as cláusulas alteradas e cita as páginas. Costuma levar de 10 a 40 segundos.", "AI reads the changed clauses and cites pages. Usually 10 to 40 seconds.") });
        try { sessionStorage.setItem(EXPLAIN_KEY(ids.current.cmp!), "1"); } catch { /* ignore */ }
        await c.client.post("/api/ci/compare", { comparisonId: ids.current.cmp, side, explain: true, language: lang() });
        try { sessionStorage.removeItem(EXPLAIN_KEY(ids.current.cmp!)); } catch { /* ignore */ }
        patch("ai", { state: "done", detail: undefined });
      }
      running.current = false;
      location.hash = `${ciBase(c.ws)}/analise/${ids.current.cmp}`;
    } catch (e) {
      running.current = false;
      const msg = e instanceof Error ? e.message : String(e);
      setSteps((s) => s && s.map((x) => (x.state === "active" ? { ...x, state: "error", detail: msg } : x)));
    }
  };
  const start = async () => {
    setTried(true);
    if (missing.a || missing.b || missing.side) return;
    if (sameDoc) { setErr(tx("Escolha duas versões diferentes.", "Choose two different versions.")); return; }
    setErr(""); ids.current = {};
    const ai = c.providers.ai;
    setSteps([
      { key: "prep", label: tx("Preparando documentos", "Preparing documents"), state: "active" },
      { key: "read", label: tx("Extraindo conteúdo", "Extracting content"), state: "pending" },
      { key: "cmp", label: tx("Identificando cláusulas e comparando versões", "Identifying clauses and comparing versions"), state: "pending", detail: tx("Comparação determinística, sem IA.", "Deterministic comparison, no AI.") },
      { key: "ai", label: tx("Avaliando riscos e impactos", "Assessing risks and impacts"), state: ai ? "pending" : "skipped", detail: ai ? undefined : tx("IA não configurada: os impactos usam só as regras.", "AI not configured: impacts use rules only.") },
    ]);
    await runFrom(0);
  };
  if (steps) return <Processing steps={steps} onRetry={() => { const i = steps.findIndex((s) => s.state === "error"); runFrom(Math.max(0, i)); }} onOpen={ids.current.cmp ? () => { location.hash = `${ciBase(c.ws)}/analise/${ids.current.cmp}`; } : undefined} onBack={() => { setSteps(null); ids.current = {}; }} />;

  const toggleFocus = (id: string) => setFocus((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));
  return (
    <div className="relative mx-auto max-w-[920px] overflow-x-clip px-5 pb-24 pt-8 sm:px-8 lg:pt-12" data-testid="ci-new">
      <Wave className="pointer-events-none absolute -right-4 top-0 h-[110px] w-[280px] text-[#9fb382] opacity-55 sm:h-[170px] sm:w-[520px]" n={24} />
      <div className="relative">
        <Eyebrow>Contract Intelligence</Eyebrow>
        <h1 className="serif mt-3 text-[34px] leading-[1.04] sm:text-[50px]">{tx("Revise seus contratos com confiança.", "Review your contracts with confidence.")}</h1>
        <p className="mt-3 text-[16.5px] text-ink/60">{tx("Identifique alterações, riscos e obrigações antes de assinar.", "Spot changes, risks and obligations before you sign.")}</p>
      </div>
      {!c.providers.ai && <div className="mt-6"><Alert tone="warn">{tx("IA não configurada neste ambiente: a comparação de arquivos TXT funciona; leitura de PDF, resumo e perguntas ficam indisponíveis.", "AI isn't configured here: comparing TXT files works; PDF reading, summary and questions are unavailable.")}</Alert></div>}

      <h2 className="mt-9 text-[15.5px] font-semibold">{tx("O que você deseja fazer?", "What would you like to do?")}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={tx("Tipo de análise", "Analysis type")}>
        <button type="button" role="radio" aria-checked="true" className="flex items-center gap-4 rounded-2xl border border-[#9fb382] bg-[#eef2e5] px-4 py-4 text-left" data-testid="mode-compare">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/70 text-[#3b5a2a]"><Icon name="layers" size={21} /></span>
          <span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold">{tx("Comparar versões", "Compare versions")}</b><small className="text-[13.5px] text-ink/60">{tx("Descubra o que mudou entre dois contratos.", "See what changed between two contracts.")}</small></span>
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#2f4a22] text-white"><Icon name="check" size={14} /></span>
        </button>
        <button type="button" role="radio" aria-checked="false" aria-disabled="true" disabled className="flex cursor-not-allowed items-center gap-4 rounded-2xl border border-[#e4e1d6] bg-white/50 px-4 py-4 text-left" data-testid="mode-single">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#f0efe8] text-ink/45"><Icon name="search" size={21} /></span>
          <span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold text-ink/60">{tx("Analisar contrato", "Review a contract")}</b><small className="text-[13.5px] text-ink/50">{tx("Identifique riscos em um único documento.", "Find risks in a single document.")}</small></span>
          <span className="shrink-0 rounded-full bg-[#eceae2] px-2.5 py-1 text-[12px] text-ink/60">{tx("Em breve", "Coming soon")}</span>
        </button>
      </div>

      <h2 className="mt-9 text-[15.5px] font-semibold">{tx("Adicione seus documentos", "Add your documents")}</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <SlotCard k="a" label={tx("Versão original", "Original version")} slot={slots.a} docs={ready} invalid={tried && missing.a} disabled={!canWrite(c)} onFile={(f) => takeFile("a", f)} onPick={(d) => set("a", { ...empty, doc: d })} onClear={() => set("a", empty)} />
        <SlotCard k="b" label={tx("Versão revisada", "Revised version")} slot={slots.b} docs={ready} invalid={tried && missing.b} disabled={!canWrite(c)} onFile={(f) => takeFile("b", f)} onPick={(d) => set("b", { ...empty, doc: d })} onClear={() => set("b", empty)} />
      </div>
      {err && <div className="mt-4"><Alert>{err}</Alert></div>}

      <fieldset className="mt-9">
        <legend className="text-[15.5px] font-semibold">{tx("Qual parte você representa?", "Which party do you represent?")}</legend>
        <p className="mt-1 text-[14px] text-ink/60">{tx("Personalizamos a análise de riscos de acordo com a sua posição no contrato.", "We tailor the risk review to your position in the contract.")}</p>
        <div className="mt-3 grid gap-2.5 md:grid-cols-3" role="radiogroup" data-testid="side">
          {SIDES.map((s) => {
            const p = partyList.find((x) => x.side === s.id);
            return (
              <button key={s.id} type="button" role="radio" aria-checked={side === s.id} onClick={() => setSide(s.id)} data-testid={`side-${s.id}`}
                className={cx("rounded-2xl border px-4 py-3.5 text-left transition-colors", side === s.id ? "border-[#8ea46d] bg-[#eef2e5]" : tried && !side ? "border-[#c0573f] bg-white" : "border-[#e0ddd2] bg-white hover:border-[#c9d3b6]")}>
                <span className="flex items-center gap-2"><span className={cx("grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border", side === s.id ? "border-[#2f4a22] bg-[#2f4a22]" : "border-[#c9c5b8]")}>{side === s.id && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span><b className="text-[14.5px] font-semibold">{s.label}</b></span>
                <small className="mt-1 block text-[13px] leading-snug text-ink/60">{s.sub}</small>
                {p && <small className="mt-1.5 block text-[12.5px] font-medium text-[#2f4a22]" data-testid="party">{p.role}: {p.name}</small>}
              </button>
            );
          })}
        </div>
        {tried && !side && <p className="mt-2 text-[13.5px] text-[#9a3a26]" role="alert">{tx("Escolha qual parte você representa.", "Choose which party you represent.")}</p>}
        {partyList.length > 0 && <p className="mt-2 text-[13px] text-ink/55">{tx("Partes encontradas no contrato. Confira se estão certas antes de continuar.", "Parties found in the contract. Check them before continuing.")}</p>}
      </fieldset>

      <div className="mt-9">
        <div className="flex items-baseline justify-between"><label htmlFor="ci-concerns" className="text-[15.5px] font-semibold">{tx("Alguma preocupação específica?", "Any specific concern?")}</label><span className="text-[13px] text-ink/50">{tx("Opcional", "Optional")}</span></div>
        <textarea id="ci-concerns" rows={3} maxLength={1000} value={concerns} onChange={(e) => setConcerns(e.target.value)} placeholder={tx("Ex.: Verifique alterações nas multas, prazos de pagamento ou responsabilidades.", "e.g. Check changes to penalties, payment terms or liability.")}
          className="mt-2 block w-full resize-y rounded-2xl border border-[#d9d6cb] bg-white px-4 py-3 text-[16px] outline-none placeholder:text-ink/35 focus:border-[#6f8a52] focus:ring-4 focus:ring-[#a9bd86]/30" data-testid="concerns" />
        <div className="mt-3 flex flex-wrap gap-2" aria-label={tx("Prioridades", "Priorities")}>
          {FOCUS.map((f) => <button key={f.id} type="button" aria-pressed={focus.includes(f.id)} onClick={() => toggleFocus(f.id)} className={cx("min-h-[40px] rounded-full border px-3.5 text-[13.5px] transition-colors", focus.includes(f.id) ? "border-[#8ea46d] bg-[#e4e9d8] font-medium text-[#1f2c1b]" : "border-[#dedbd0] bg-white text-ink/70 hover:border-[#9fb382]")} data-testid={`focus-${f.id}`}>{focus.includes(f.id) && <Icon name="check" size={13} className="-ml-0.5 mr-1 inline" />}{f.label}</button>)}
        </div>
        <p className="mt-2 text-[12.5px] text-ink/50">{tx("Os temas escolhidos aparecem primeiro; os demais achados relevantes continuam no relatório.", "Chosen topics come first; other relevant findings stay in the report.")}</p>
      </div>

      <button type="button" className={cx(btnDark, "mt-9 h-14 w-full text-[16px]")} onClick={start} disabled={!canWrite(c)} data-testid="start">{tx("Iniciar análise", "Start analysis")} <Icon name="arrowRight" size={18} /></button>
      {tried && (missing.a || missing.b) && <p className="mt-2 text-center text-[13.5px] text-[#9a3a26]" role="alert">{tx("Adicione a versão original e a revisada.", "Add the original and the revised version.")}</p>}
      {!canWrite(c) && <p className="mt-2 text-center text-[13.5px] text-ink/55">{tx("Seu acesso é só de leitura neste workspace.", "Your access is read-only in this workspace.")}</p>}
      <p className="mt-4 flex items-center justify-center gap-2 text-[13.5px] text-ink/55"><Icon name="lock" size={15} /> {tx("Seus documentos permanecem privados neste workspace.", "Your documents stay private in this workspace.")}</p>
      <p className="mx-auto mt-2 max-w-[38rem] text-center text-[12.5px] leading-relaxed text-ink/45">{tx("As diferenças são calculadas por regras, sem IA. A IA explica e sempre cita as páginas. Não é aconselhamento jurídico.", "Differences are computed by rules, without AI. AI explains and always cites pages. Not legal advice.")}</p>
    </div>
  );
}

function SlotCard({ k, label, slot, docs, invalid, disabled, onFile, onPick, onClear }: { k: string; label: string; slot: Slot; docs: Doc[]; invalid: boolean; disabled: boolean; onFile: (f: File) => void; onPick: (d: Doc) => void; onClear: () => void }) {
  const [over, setOver] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const box = "relative flex min-h-[178px] flex-col rounded-[20px] border px-5 py-5 transition-colors";
  if (slot.file || slot.doc) {
    const name = slot.file?.name ?? slot.doc!.title;
    const meta = slot.file ? [/\.pdf$/i.test(slot.file.name) || slot.file.type === "application/pdf" ? "PDF" : "TXT", kb(slot.file.size), slot.pages ? `${slot.pages} ${tx(slot.pages === 1 ? "página" : "páginas", "pages")}` : null].filter(Boolean).join(" · ") : docLabel(slot.doc);
    return (
      <div className={cx(box, "border-[#b9c8a0] bg-[#fbfcf7]")} data-testid={`slot-${k}`} data-ready="true">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-ink/50">{label}</p>
        <div className="mt-3 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-[#3b5a2a] ring-1 ring-[#dfe6d2]"><Icon name="file" size={20} /></span>
          <span className="min-w-0 flex-1"><b className="block truncate text-[15.5px] font-medium" title={name}>{name}</b><small className="text-[13px] text-ink/55">{meta}{slot.doc ? ` · ${tx("já está nos seus contratos", "already in your contracts")}` : ""}</small></span>
        </div>
        <div className="mt-auto flex flex-wrap gap-1 pt-3">
          {slot.url && <a href={slot.url} target="_blank" rel="noopener" className={btnGhost}><Icon name="eye" size={16} /> {tx("Visualizar", "Preview")}</a>}
          {!disabled && <label className={cx(btnGhost, "cursor-pointer")}><Icon name="repeat" size={16} /> {tx("Substituir", "Replace")}<input type="file" accept="application/pdf,text/plain,.pdf,.txt" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} /></label>}
          {!disabled && <button type="button" onClick={onClear} className={cx(btnGhost, "text-ink/60")} data-testid={`remove-${k}`}><Icon name="trash" size={16} /> {tx("Remover", "Remove")}</button>}
        </div>
      </div>
    );
  }
  if (choosing) return (
    <div className={cx(box, "border-[#d9d6cb] bg-white")} data-testid={`slot-${k}`}>
      <div className="flex items-center justify-between gap-2"><b className="text-[14.5px] font-semibold">{label}: {tx("meus contratos", "my contracts")}</b><button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-black/[0.04]" aria-label={tx("Fechar", "Close")} onClick={() => setChoosing(false)}><Icon name="x" size={17} /></button></div>
      <ul className="mt-1 max-h-[210px] space-y-1 overflow-y-auto">{docs.map((d) => <li key={d.id}><button type="button" onClick={() => { onPick(d); setChoosing(false); }} className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-[#f2f4ec]" data-testid="pick-doc"><b className="block truncate text-[14px] font-medium">{d.title}</b><small className="text-[12.5px] text-ink/55">{docLabel(d)}</small></button></li>)}</ul>
    </div>
  );
  return (
    <label className={cx(box, "cursor-pointer items-center justify-center border-dashed bg-[#fdfcf9] text-center", over ? "border-[#6f8a52] bg-[#f4f7ee]" : invalid ? "border-[#c0573f]" : "border-[#cfcbbf] hover:border-[#9fb382]", disabled && "pointer-events-none opacity-60")} data-testid={`slot-${k}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
      <span className="text-[#3b5a2a]"><Icon name="upload" size={26} /></span>
      <b className="mt-2.5 text-[16px] font-semibold">{label}</b>
      <span className="mt-1 text-[13.5px] text-ink/60">{tx("Arraste o arquivo ou", "Drop the file or")} <span className="font-medium text-[#2f4a22] underline decoration-[#b7c99a] underline-offset-4">{tx("selecione", "browse")}</span></span>
      <span className="mt-2 rounded-full bg-[#f0efe8] px-2.5 py-1 text-[12px] text-ink/60">{tx("PDF (inclusive escaneado) ou TXT · máx. 32 MB", "PDF (scans too) or TXT · max 32 MB")}</span>
      <input type="file" accept="application/pdf,text/plain,.pdf,.txt" className="sr-only" disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} data-testid={`file-${k}`} />
      {docs.length > 0 && !disabled && <button type="button" onClick={(e) => { e.preventDefault(); setChoosing(true); }} className="mt-2 inline-flex min-h-[40px] items-center text-[13.5px] font-medium text-[#2f4a22] underline decoration-[#b7c99a] underline-offset-4" data-testid={`pick-${k}`}>{tx("ou escolha dos meus contratos", "or choose from my contracts")}</button>}
    </label>
  );
}

function Processing({ steps, onRetry, onBack, onOpen }: { steps: Step[]; onRetry: () => void; onBack: () => void; onOpen?: () => void }) {
  const failed = steps.some((s) => s.state === "error");
  const cmpDone = steps.find((s) => s.key === "cmp")?.state === "done";
  const active = useMemo(() => steps.find((s) => s.state === "active"), [steps]);
  return (
    <div className="relative mx-auto flex min-h-[80dvh] max-w-[640px] flex-col justify-center overflow-x-clip px-5 py-12 sm:px-8" data-testid="ci-processing" aria-live="polite">
      <Wave className={cx("pointer-events-none mx-auto h-[110px] w-full max-w-[460px] text-[#8ea46d]", failed ? "opacity-30" : "opacity-80")} n={30} />
      <h1 className="serif mt-6 text-center text-[30px] leading-tight sm:text-[40px]">{failed ? tx("A análise parou.", "The analysis stopped.") : <>{tx("Analisando seus contratos", "Analysing your contracts")}<Dots /></>}</h1>
      <p className="mt-2 text-center text-[15px] text-ink/60">{failed ? tx("O que já foi feito está salvo. Você pode tentar de novo a partir da etapa que falhou.", "What's done is saved. You can retry from the step that failed.") : active?.label ?? ""}</p>
      <ol className="mt-8 grid gap-3.5 rounded-[22px] border border-[#e4e1d6] bg-white p-5 sm:p-6">
        {steps.map((s) => (
          <li key={s.key} className="flex items-start gap-3" data-state={s.state} data-testid={`step-${s.key}`}>
            <span className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full", s.state === "done" ? "bg-[#3b5a2a] text-white" : s.state === "active" ? "animate-spin border-2 border-[#3b5a2a] border-t-transparent" : s.state === "error" ? "bg-[#c0573f] text-white" : "border border-[#d5d2c6]")}>
              {s.state === "done" ? <Icon name="check" size={13} /> : s.state === "error" ? <Icon name="x" size={13} /> : s.state === "skipped" ? <span className="h-0.5 w-2.5 bg-ink/30" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cx("block text-[15px]", s.state === "pending" || s.state === "skipped" ? "text-ink/45" : "font-medium")}>{s.label}</span>
              {s.detail && <small className={cx("mt-0.5 block break-words text-[13px]", s.state === "error" ? "text-[#9a3a26]" : "text-ink/55")}>{s.detail}</small>}
              {s.state === "active" && s.progress !== undefined && <Bar value={s.progress ?? null} />}
            </span>
          </li>
        ))}
      </ol>
      {failed && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" className={btnDark} onClick={onRetry} data-testid="retry">{tx("Tentar novamente", "Try again")}</button>
          {cmpDone && onOpen && <button type="button" className="inline-flex h-12 items-center rounded-xl border border-[#d9d6cb] bg-white px-5 text-[15px] font-medium" onClick={onOpen}>{tx("Abrir sem o resumo da IA", "Open without the AI summary")}</button>}
          <button type="button" className={cx(btnGhost, "h-12")} onClick={onBack}>{tx("Voltar", "Back")}</button>
        </div>
      )}
      {!failed && <p className="mt-5 text-center text-[13px] text-ink/50">{tx("Mantenha esta página aberta até terminar. Documentos já lidos ficam salvos em Meus contratos.", "Keep this page open until it finishes. Documents already read stay in My contracts.")}</p>}
    </div>
  );
}

