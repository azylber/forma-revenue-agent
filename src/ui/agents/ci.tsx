// Forma Contract Intelligence — contract review workspace.
//   Nova análise     — mode, documents (new upload or from My contracts), perspective, optional concerns → processing.
//   Análise          — overview, changes, risks & impacts, obligations & deadlines, documents; Ask Forma; PDF export.
//   Histórico / Meus contratos.
// The deterministic comparison is the source of truth; AI only interprets it and always cites the documents.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { lang, tx } from "../../agents/client";
import { pagesText, parties as findParties, type Party, type Side } from "../../ci";
import { Icon, type IconName } from "../icons";
import { useTitle, cx, ThemeToggle } from "../ui";
import { Wave } from "../portal/art";
import { OrgLogo } from "../portal/logo";
import { AgentHero } from "../portal/personas";
import { SignedOutAgent, useAgentAccess, type AgentCtx } from "./shell";
import {
  Alert, Bar, btnDark, btnGhost, canWrite, checkFile, ciBase, docLabel, Dots, EXPLAIN_KEY, Eyebrow, FOCUS, kb, loadPages, pdfPageCount, readDocument,
  SIDES, uploadFile, useDocs, type Doc, type Reading,
} from "./ci-shared";
import { AnalysisView } from "./ci-analysis";
import { Contracts, History } from "./ci-library";

export function CiApp({ ws, tab = "", id }: { ws: string; tab?: string; id?: string }) {
  const { session, api, state, ctx, err } = useAgentAccess("contract-intelligence", ws);
  useTitle([tab === "analise" || tab === "caso" ? tx("Análise de contrato", "Contract analysis") : ["historico", "casos", "compare", "ask"].includes(tab) ? tx("Histórico de análises", "Analysis history") : ["contratos", "documentos", "documents"].includes(tab) ? tx("Meus contratos", "My contracts") : tx("Nova análise", "New analysis"), "Clara", ctx?.wsName]);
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
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-r-elev"><Icon name="lock" size={24} /></span>
      <h1 className="serif mt-5 text-[30px]">{tx("Este agente não está ativo neste workspace.", "This agent isn't active in this workspace.")}</h1>
      <a href={`#/workspace?org=${ws}`} className="mt-6 inline-block rounded-full bg-r-elev px-5 py-2.5 text-[14px] text-r-text">{tx("Voltar ao workspace", "Back to workspace")}</a>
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
    : <span className={cx("serif font-semibold leading-none tracking-[-0.035em]", size)}>forma<span className="text-r-link2">.</span></span>;
  const items = (
    <>
      <a href={ciBase(ws)} onClick={() => setMenu(false)} className="mb-3 flex h-12 items-center gap-2.5 rounded-xl bg-r-accent px-4 text-[15px] font-medium text-r-on hover:bg-r-accent-hi" aria-current={route === "new" ? "page" : undefined} data-testid="nav-new"><Icon name="plus" size={19} /> {tx("Nova análise", "New analysis")}</a>
      {nav.map(([id, label, ic, href]) => (
        <a key={id} href={href} onClick={() => setMenu(false)} aria-current={on(id) ? "page" : undefined} data-testid={`nav-${id}`}
          className={cx("flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors", on(id) ? "bg-r-tint font-medium text-ink" : "text-ink/70 hover:bg-r-text/[0.06] hover:text-ink")}>
          <Icon name={ic} size={19} /> {label}
        </a>
      ))}
    </>
  );
  const back = (<>
    <ThemeToggle className="mb-1 h-10" />
    {ctx?.staff && <a href="#/admin" className="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-1.5 text-[14.5px] text-ink/70 hover:bg-r-text/[0.06] hover:text-ink" data-testid="to-control"><Icon name="cpu" size={18} /> {tx("Painel da Forma (Control)", "Forma panel (Control)")}</a>}
    <a href={`#/workspace?org=${ws}`} className="flex min-h-[44px] items-center gap-3 rounded-xl px-3 py-1.5 text-[14.5px] text-ink/70 hover:bg-r-text/[0.06] hover:text-ink" data-testid="back-workspace">
      <Icon name="arrowLeft" size={18} /> <span className="min-w-0 truncate">{tx("Voltar ao workspace", "Back to workspace")}{ctx?.wsName ? <small className="block truncate text-[12px] text-ink/45">{ctx.wsName}</small> : null}</span>
    </a>
  </>);
  return (
    <div className="portal ci-dark min-h-dvh bg-r-bg text-ink lg:grid lg:grid-cols-[236px_minmax(0,1fr)]" data-testid="ci-app">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-r-line bg-r-side px-4 pb-5 pt-7 lg:flex" aria-label="Contract Intelligence">
        <div className="px-2">
          <a href={`#/workspace?org=${ws}`} className="inline-block" aria-label={tx("Ir para a página da organização", "Go to the organization page")} title={tx("Ir para a página da organização", "Go to the organization page")} data-testid="brand-org">{brand("text-[30px]")}</a>
          <a href={ciBase(ws)} className="mt-1.5 block text-[14px] text-ink/65 hover:text-ink">Contract Intelligence</a>
        </div>
        <nav className="mt-7 grid gap-1">{items}</nav>
        <div className="mt-auto border-t border-r-line pt-3">{back}</div>
      </aside>
      <header className="sticky top-0 z-40 border-b border-r-line bg-r-bg/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <div className="flex h-16 items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-baseline gap-2">
            <a href={`#/workspace?org=${ws}`} className="shrink-0" aria-label={tx("Ir para a página da organização", "Go to the organization page")} data-testid="brand-org-mobile">{brand("text-[26px]")}</a>
            <a href={ciBase(ws)} className="truncate text-[13.5px] text-ink/65">Contract Intelligence</a>
          </div>
          <button className="grid h-11 w-11 place-items-center rounded-xl border border-r-line bg-r-text/[0.06]" aria-expanded={menu} aria-label={menu ? tx("Fechar menu", "Close menu") : tx("Abrir menu", "Open menu")} onClick={() => setMenu(!menu)} data-testid="ci-menu"><Icon name={menu ? "x" : "menu"} size={21} /></button>
        </div>
        {menu && <div className="border-t border-r-line px-4 pb-4 pt-3"><nav className="grid gap-1">{items}</nav><div className="mt-2 border-t border-r-line pt-2">{back}</div></div>}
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
    <div className="relative mx-auto max-w-[1240px] overflow-x-clip px-4 pb-24 pt-6 sm:px-8" data-testid="ci-new">
      <section className="grid gap-4 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1.6fr)]" data-testid="agent-hero-contract-intelligence">
        <div className="relative min-h-[300px] overflow-hidden rounded-[26px] border border-r-text/10" style={{ background: "#6E9A5A" }}>
          <img src="/agents/clara.webp" alt={tx("Retrato da Clara", "Portrait of Clara")} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 22%" }} />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-[#0B0C10]/90 to-transparent p-5 text-white">
            <div><div className="font-mono text-[11px] uppercase leading-relaxed tracking-[0.14em] text-white/80">Contract<br />Intelligence</div><div className="text-[46px] font-medium leading-none tracking-[-0.04em]">Clara</div></div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[12.5px] backdrop-blur"><span className="h-2 w-2 rounded-full bg-[#3BB273]" />{tx("Ativa", "Active")}</span>
          </div>
        </div>
        <div className="ci-light flex flex-col rounded-[26px] bg-[#F1EEE7] p-6 text-[#0E1014] sm:p-8">
          <p className="font-mono text-[11.5px] uppercase tracking-[0.16em] text-[#4F7A3E]">Contract Intelligence</p>
          <h1 className="mt-2 text-[32px] font-medium leading-[1.02] tracking-[-0.035em] sm:text-[46px]">{tx("Revise seus contratos", "Review your contracts")}<br /><span className="serif-i text-[#4F7A3E]">{tx("com confiança.", "with confidence.")}</span></h1>
          <p className="mt-3 text-[16px] text-[#3b3b38]">{tx("Identifique alterações, riscos e obrigações antes de assinar.", "Spot changes, risks and obligations before you sign.")}</p>
          <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={tx("Tipo de análise", "Analysis type")}>
            <button type="button" role="radio" aria-checked="true" className="flex items-center gap-3.5 rounded-2xl border border-r-good bg-[#E6EFDD] px-4 py-4 text-left" data-testid="mode-compare">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/80 text-[#3F4CF2]"><Icon name="layers" size={21} /></span>
              <span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold">{tx("Comparar versões", "Compare versions")}</b><small className="text-[13.5px] text-[#4a4a47]">{tx("Descubra o que mudou entre dois contratos.", "See what changed between two contracts.")}</small></span>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#4F9A4A] text-white"><Icon name="check" size={15} /></span>
            </button>
            <button type="button" role="radio" aria-checked="false" aria-disabled="true" disabled className="flex cursor-not-allowed items-center gap-3.5 rounded-2xl border border-[#0E1014]/10 bg-white/50 px-4 py-4 text-left" data-testid="mode-single">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#0E1014]/[0.05] text-[#5b5b57]"><Icon name="search" size={21} /></span>
              <span className="min-w-0 flex-1"><b className="block text-[16px] font-semibold text-[#5b5b57]">{tx("Analisar contrato", "Review a contract")}</b><small className="text-[13.5px] text-[#6b6b66]">{tx("Identifique riscos em um único documento.", "Find risks in a single document.")}</small></span>
              <span className="shrink-0 rounded-full bg-[#0E1014]/[0.06] px-2.5 py-1 text-[12px] text-[#4a4a47]">{tx("Em breve", "Coming soon")}</span>
            </button>
          </div>
        </div>
      </section>
      {!c.providers.ai && <div className="mt-6"><Alert tone="warn">{tx("IA não configurada neste ambiente: a comparação de arquivos TXT funciona; leitura de PDF, resumo e perguntas ficam indisponíveis.", "AI isn't configured here: comparing TXT files works; PDF reading, summary and questions are unavailable.")}</Alert></div>}

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="min-w-0 rounded-[26px] border border-r-text/10 bg-r-surface p-5 sm:p-6">
          <h2 className="text-[19px] font-medium tracking-[-0.01em]">{tx("Adicione seus documentos", "Add your documents")}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <SlotCard k="a" label={tx("Versão original", "Original version")} slot={slots.a} docs={ready} invalid={tried && missing.a} disabled={!canWrite(c)} onFile={(f) => takeFile("a", f)} onPick={(d) => set("a", { ...empty, doc: d })} onClear={() => set("a", empty)} />
        <SlotCard k="b" label={tx("Versão revisada", "Revised version")} slot={slots.b} docs={ready} invalid={tried && missing.b} disabled={!canWrite(c)} onFile={(f) => takeFile("b", f)} onPick={(d) => set("b", { ...empty, doc: d })} onClear={() => set("b", empty)} />
          </div>
          {err && <div className="mt-4"><Alert>{err}</Alert></div>}
          <div className="mt-7">
            <div className="flex items-baseline gap-2"><label htmlFor="ci-concerns" className="text-[16px] font-medium">{tx("Alguma preocupação específica?", "Any specific concern?")}</label><span className="text-[13px] text-ink/50">({tx("Opcional", "Optional")})</span></div>
            <textarea id="ci-concerns" rows={3} maxLength={1000} value={concerns} onChange={(e) => setConcerns(e.target.value)} placeholder={tx("Ex.: Verifique alterações nas multas, prazos de pagamento ou responsabilidades.", "e.g. Check changes to penalties, payment terms or liability.")}
          className="mt-2 block w-full resize-y rounded-2xl border border-r-line bg-r-surface px-4 py-3 text-[16px] outline-none placeholder:text-ink/35 focus:border-[#5A66F0] focus:ring-4 focus:ring-r-accent/30" data-testid="concerns" />
            <div className="mt-3 flex flex-wrap gap-2" aria-label={tx("Prioridades", "Priorities")}>
              {FOCUS.map((f) => <button key={f.id} type="button" aria-pressed={focus.includes(f.id)} onClick={() => toggleFocus(f.id)} className={cx("min-h-[40px] rounded-full border px-3.5 text-[13.5px] transition-colors", focus.includes(f.id) ? "border-r-link2 bg-r-tint font-medium text-ink" : "border-r-line bg-r-surface text-ink/70 hover:border-r-link")} data-testid={`focus-${f.id}`}>{focus.includes(f.id) && <Icon name="check" size={13} className="-ml-0.5 mr-1 inline" />}{f.label}</button>)}
            </div>
            <p className="mt-2 text-[12.5px] text-ink/50">{tx("Os temas escolhidos aparecem primeiro; os demais achados relevantes continuam no relatório.", "Chosen topics come first; other relevant findings stay in the report.")}</p>
          </div>
        </section>
        <section className="flex min-w-0 flex-col rounded-[26px] border border-r-text/10 bg-r-surface p-5 sm:p-6">
          <fieldset>
            <legend className="text-[19px] font-medium tracking-[-0.01em]">{tx("Qual parte você representa?", "Which party do you represent?")}</legend>
            <p className="mt-1 text-[13.5px] text-ink/60">{tx("Personalizamos a análise de riscos de acordo com a sua posição no contrato.", "We tailor the risk review to your position in the contract.")}</p>
            <div className="mt-4 grid gap-2.5" role="radiogroup" data-testid="side">
              {SIDES.map((s) => {
            const p = partyList.find((x) => x.side === s.id);
            return (
              <button key={s.id} type="button" role="radio" aria-checked={side === s.id} onClick={() => setSide(s.id)} data-testid={`side-${s.id}`}
                className={cx("rounded-2xl border px-4 py-3.5 text-left transition-colors", side === s.id ? "border-r-link2 bg-r-tint" : tried && !side ? "border-[#c0573f] bg-r-surface" : "border-r-line bg-r-surface hover:border-r-line2")}>
                <span className="flex items-center gap-2"><span className={cx("grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border", side === s.id ? "border-[#2B35C2] bg-[#2B35C2]" : "border-r-line")}>{side === s.id && <span className="h-1.5 w-1.5 rounded-full bg-r-surface" />}</span><b className="text-[14.5px] font-semibold">{s.label}</b></span>
                <small className="mt-1 block text-[13px] leading-snug text-ink/60">{s.sub}</small>
                {p && <small className="mt-1.5 block text-[12.5px] font-medium text-r-link" data-testid="party">{p.role}: {p.name}</small>}
              </button>
            );
          })}
            </div>
            {tried && !side && <p className="mt-2 text-[13.5px] text-r-bad" role="alert">{tx("Escolha qual parte você representa.", "Choose which party you represent.")}</p>}
            {partyList.length > 0 && <p className="mt-2 text-[13px] text-ink/55">{tx("Partes encontradas no contrato. Confira se estão certas antes de continuar.", "Parties found in the contract. Check them before continuing.")}</p>}
          </fieldset>
          <div className="mt-auto pt-6">
            <button type="button" className={cx(btnDark, "h-14 w-full rounded-full text-[16px]")} onClick={start} disabled={!canWrite(c)} data-testid="start">{tx("Iniciar análise", "Start analysis")} <Icon name="arrowRight" size={18} /></button>
            {tried && (missing.a || missing.b) && <p className="mt-2 text-center text-[13.5px] text-r-bad" role="alert">{tx("Adicione a versão original e a revisada.", "Add the original and the revised version.")}</p>}
      {!canWrite(c) && <p className="mt-2 text-center text-[13.5px] text-ink/55">{tx("Seu acesso é só de leitura neste workspace.", "Your access is read-only in this workspace.")}</p>}
      <p className="mt-4 flex items-center justify-center gap-2 text-[13.5px] text-ink/55"><Icon name="lock" size={15} /> {tx("Seus documentos permanecem privados neste workspace.", "Your documents stay private in this workspace.")}</p>
      <p className="mx-auto mt-2 max-w-[38rem] text-center text-[12.5px] leading-relaxed text-ink/45">{tx("As diferenças são calculadas por regras, sem IA. A IA explica e sempre cita as páginas. Não é aconselhamento jurídico.", "Differences are computed by rules, without AI. AI explains and always cites pages. Not legal advice.")}</p>
          </div>
        </section>
      </div>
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
      <div className={cx(box, "border-r-line bg-r-surface")} data-testid={`slot-${k}`} data-ready="true">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.08em] text-ink/50">{label}</p>
        <div className="mt-3 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-r-surface text-r-link ring-1 ring-r-line"><Icon name="file" size={20} /></span>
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
    <div className={cx(box, "border-r-line bg-r-surface")} data-testid={`slot-${k}`}>
      <div className="flex items-center justify-between gap-2"><b className="text-[14.5px] font-semibold">{label}: {tx("meus contratos", "my contracts")}</b><button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg hover:bg-r-text/[0.06]" aria-label={tx("Fechar", "Close")} onClick={() => setChoosing(false)}><Icon name="x" size={17} /></button></div>
      <ul className="mt-1 max-h-[210px] space-y-1 overflow-y-auto">{docs.map((d) => <li key={d.id}><button type="button" onClick={() => { onPick(d); setChoosing(false); }} className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-r-elev" data-testid="pick-doc"><b className="block truncate text-[14px] font-medium">{d.title}</b><small className="text-[12.5px] text-ink/55">{docLabel(d)}</small></button></li>)}</ul>
    </div>
  );
  return (
    <label className={cx(box, "cursor-pointer items-center justify-center border-dashed bg-r-surface text-center", over ? "border-[#5A66F0] bg-r-tint" : invalid ? "border-[#c0573f]" : "border-r-line hover:border-r-link", disabled && "pointer-events-none opacity-60")} data-testid={`slot-${k}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}>
      <span className="text-r-link"><Icon name="upload" size={26} /></span>
      <b className="mt-2.5 text-[16px] font-semibold">{label}</b>
      <span className="mt-1 text-[13.5px] text-ink/60">{tx("Arraste o arquivo ou", "Drop the file or")} <span className="font-medium text-r-link underline decoration-r-line2 underline-offset-4">{tx("selecione", "browse")}</span></span>
      <span className="mt-2 rounded-full bg-r-elev px-2.5 py-1 text-[12px] text-ink/60">{tx("PDF (inclusive escaneado) ou TXT · máx. 32 MB", "PDF (scans too) or TXT · max 32 MB")}</span>
      <input type="file" accept="application/pdf,text/plain,.pdf,.txt" className="sr-only" disabled={disabled} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} data-testid={`file-${k}`} />
      {docs.length > 0 && !disabled && <button type="button" onClick={(e) => { e.preventDefault(); setChoosing(true); }} className="mt-2 inline-flex min-h-[40px] items-center text-[13.5px] font-medium text-r-link underline decoration-r-line2 underline-offset-4" data-testid={`pick-${k}`}>{tx("ou escolha dos meus contratos", "or choose from my contracts")}</button>}
    </label>
  );
}

function Processing({ steps, onRetry, onBack, onOpen }: { steps: Step[]; onRetry: () => void; onBack: () => void; onOpen?: () => void }) {
  const failed = steps.some((s) => s.state === "error");
  const cmpDone = steps.find((s) => s.key === "cmp")?.state === "done";
  const active = useMemo(() => steps.find((s) => s.state === "active"), [steps]);
  return (
    <div className="relative mx-auto flex min-h-[80dvh] max-w-[640px] flex-col justify-center overflow-x-clip px-5 py-12 sm:px-8" data-testid="ci-processing" aria-live="polite">
      <Wave className={cx("pointer-events-none mx-auto h-[110px] w-full max-w-[460px] text-r-link2", failed ? "opacity-30" : "opacity-80")} n={30} />
      <h1 className="serif mt-6 text-center text-[30px] leading-tight sm:text-[40px]">{failed ? tx("A análise parou.", "The analysis stopped.") : <>{tx("Analisando seus contratos", "Analysing your contracts")}<Dots /></>}</h1>
      <p className="mt-2 text-center text-[15px] text-ink/60">{failed ? tx("O que já foi feito está salvo. Você pode tentar de novo a partir da etapa que falhou.", "What's done is saved. You can retry from the step that failed.") : active?.label ?? ""}</p>
      <ol className="mt-8 grid gap-3.5 rounded-[22px] border border-r-line bg-r-surface p-5 sm:p-6">
        {steps.map((s) => (
          <li key={s.key} className="flex items-start gap-3" data-state={s.state} data-testid={`step-${s.key}`}>
            <span className={cx("mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full", s.state === "done" ? "bg-[#3F4CF2] text-white" : s.state === "active" ? "animate-spin border-2 border-[#3F4CF2] border-t-transparent" : s.state === "error" ? "bg-[#c0573f] text-white" : "border border-r-line")}>
              {s.state === "done" ? <Icon name="check" size={13} /> : s.state === "error" ? <Icon name="x" size={13} /> : s.state === "skipped" ? <span className="h-0.5 w-2.5 bg-ink/30" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cx("block text-[15px]", s.state === "pending" || s.state === "skipped" ? "text-ink/45" : "font-medium")}>{s.label}</span>
              {s.detail && <small className={cx("mt-0.5 block break-words text-[13px]", s.state === "error" ? "text-r-bad" : "text-ink/55")}>{s.detail}</small>}
              {s.state === "active" && s.progress !== undefined && <Bar value={s.progress ?? null} />}
            </span>
          </li>
        ))}
      </ol>
      {failed && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" className={btnDark} onClick={onRetry} data-testid="retry">{tx("Tentar novamente", "Try again")}</button>
          {cmpDone && onOpen && <button type="button" className="inline-flex h-12 items-center rounded-xl border border-r-line bg-r-surface px-5 text-[15px] font-medium" onClick={onOpen}>{tx("Abrir sem o resumo da IA", "Open without the AI summary")}</button>}
          <button type="button" className={cx(btnGhost, "h-12")} onClick={onBack}>{tx("Voltar", "Back")}</button>
        </div>
      )}
      {!failed && <p className="mt-5 text-center text-[13px] text-ink/50">{tx("Mantenha esta página aberta até terminar. Documentos já lidos ficam salvos em Meus contratos.", "Keep this page open until it finishes. Documents already read stay in My contracts.")}</p>}
    </div>
  );
}

