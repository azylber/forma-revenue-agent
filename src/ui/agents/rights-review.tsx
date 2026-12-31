// Fila de revisão — list (35%) + analysis panel (65%). The panel reads top to bottom the way a person decides:
// the two images, what the agent found, what it recommends, the decision. Technical layers and history are
// folded away. Repeated findings (same image file, or same page) are one row. Decisions are explicit, each with
// a reason, recorded with who and when, and the last one can be undone.
// Keyboard: J/K move · C confirm · D dismiss · A authorized · I investigate · L later · X select · Z undo.
import { CHANNEL_INFO } from "../../rights/channels-info";
import { useEffect, useMemo, useRef, useState } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import {
  Badge, base, btn, canWrite, CLS, Empty, evidenceNote, field, FindingImg, Img, assetImage, SourceLinks, fmtDate, LEVEL, money, Note, Panel, platformOf, sourceLabel, STATUS, useAction, useEnriched, useStore,
  caseId, CATEGORY, guessPlatform, RISK, RISK_PART, type Enriched,
} from "./rights-shared";
import { isSharedHost, normalizeEntry, type AllowKind } from "../../rights/allow";
import { Compare, Layers, Timeline } from "./rights-compare";
import { ClipBox, PageBox, TypeBox } from "./rights-signals";
import { useMeasure, VT } from "./rights-shared";
import { byRank, groupRows, passesCut, recommend, sameSite, SIM_MAX, SIM_MIN, simBand, TAB_STATUSES, tabOf, type Group, type RecAction } from "../../agents/rights-queue";

type Decision = "confirmed" | "dismissed" | "authorized" | "later" | "new";
type Opts = { type?: string | null };
const REASONS: Record<"confirmed" | "dismissed" | "authorized", () => string[]> = {
  confirmed: () => [tx("Mesma imagem do catálogo", "Same image as the catalog"), tx("Produto idêntico ao original", "Identical product"), tx("Uso da marca", "Brand use"), tx("Outro", "Other")],
  dismissed: () => [tx("Não é meu produto", "Not my product"), tx("Imagem diferente", "Different image"), tx("Uso permitido (imprensa, avaliação, citação)", "Permitted use (press, review, quote)"), tx("Duplicado", "Duplicate"), tx("Página indisponível", "Page unavailable"), tx("Outro", "Other")],
  authorized: () => [tx("Revendedor autorizado", "Authorized reseller"), tx("Parceiro ou licenciado", "Partner or licensee"), tx("Canal próprio", "Own channel"), tx("Outro", "Other")],
};
const TABS: [string, () => string][] = [
  ["new", () => tx("Para revisar", "To review")], ["later", () => tx("Adiadas", "Later")], ["confirmed", () => tx("Em andamento", "In progress")],
  ["closed", () => tx("Encerradas", "Closed")], ["all", () => tx("Todas", "All")],
];
const TAB_HINT: Record<string, () => string> = {
  confirmed: () => tx("Correspondências confirmadas e casos em investigação.", "Confirmed matches and cases under investigation."),
  closed: () => tx("Autorizadas e descartadas.", "Authorized and dismissed."),
};
const DONE: Record<string, () => string> = {
  confirmed: () => tx("Correspondência confirmada", "Match confirmed"), dismissed: () => tx("Descartado", "Dismissed"), authorized: () => tx("Marcado como autorizado", "Marked as authorized"),
  later: () => tx("Adiado", "Set aside for later"), new: () => tx("Reaberto", "Reopened"),
};
const TONE_TXT: Record<string, string> = { bad: "text-r-bad", warn: "text-r-warn", info: "text-r-info", good: "text-r-good", accent: "text-r-accent", muted: "" };
const isUuid = (x?: string) => Boolean(x && /^[0-9a-f-]{36}$/i.test(x));
/** A confirmation that claims the image itself was copied (as opposed to brand use or an unauthorized seller). */
export const IMAGE_REASONS = () => [tx("Mesma imagem do catálogo", "Same image as the catalog"), tx("Produto idêntico ao original", "Identical product")];
export function needsImages(r: Pick<Enriched, "vt" | "sug" | "f">, reason: string | null, chosen?: string | null): boolean {
  const type = chosen !== undefined ? chosen : r.f.violation_type ?? r.vt ?? null;
  if (type === "copyright") return true;
  if (type && type !== "copyright") return false;
  return reason === null || IMAGE_REASONS().includes(reason);
}
let techMemo = false; // "technical details" stays open or closed while the person moves through the queue
interface Undo { label: string; prev: { id: string; status: string; review_reason: string | null; violation_type: string | null }[] }

export function Review({ openId }: { openId?: string }) {
  const s = useStore();
  const rows = useEnriched();
  const opened = isUuid(openId) ? rows.find((r) => r.f.id === openId) : undefined;
  const [tab, setTab] = useState(opened ? tabOf(opened.f.status) : "new");
  const [cls, setCls] = useState(openId === "exata" ? "exact" : "all");
  const [src, setSrc] = useState("all"); const [q, setQ] = useState(""); const [vt, setVt] = useState("all"); const [lvl, setLvl] = useState("all");
  // Cut by image similarity: starts at the brand's setting; moving it here is for trying levels, search by search.
  const [cut, setCut] = useState<number | null>(null);
  const min = cut ?? s.settings.min_similarity ?? SIM_MIN;
  const [below, setBelow] = useState(false); // look at what is under the cut without changing it
  const cutAct = useAction();
  const saveCut = () => cutAct.run(async () => { const { updated_at: _u, ...row } = s.settings; void _u; await s.c.client.upsert("rights_settings", { ...row, min_similarity: min }, "workspace_id"); await s.refresh(); setCut(null); }, tx("Corte salvo como padrão desta marca", "Cut saved as this brand's default"));
  const [grouped, setGrouped] = useState(true); const [sort, setSort] = useState<"priority" | "date" | "domain">("priority");
  const [showFilters, setShowFilters] = useState(openId === "exata");
  const [cur, setCur] = useState<string | null>(opened?.f.id ?? null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [mobilePanel, setMobilePanel] = useState(Boolean(opened));
  const [undo, setUndo] = useState<Undo | null>(null);
  // A link straight to one finding: wait for it before choosing a selection, so it is not replaced by the first row.
  const pendingOpen = useRef(isUuid(openId));
  const target = useRef<string | null>(null); // selection just requested (by the link or by undo), not applied to state yet
  useEffect(() => { if (opened) { setTab(tabOf(opened.f.status)); setCur(opened.f.id); setMobilePanel(true); pendingOpen.current = false; target.current = opened.f.id; } else if (s.loaded) pendingOpen.current = false; }, [opened?.f.id, s.loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => { const m: Record<string, number> = { all: rows.length }; for (const r of rows) { const t = tabOf(r.f.status); m[t] = (m[t] ?? 0) + 1; } return m; }, [rows]);
  const active = [cls, src, vt, lvl].filter((x) => x !== "all").length;
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase(); const st = TAB_STATUSES[tab];
    return rows.filter((r) => (!st || st.includes(r.f.status)) && (tab !== "new" || below || r.f.id === openId || passesCut({ sim: r.sim, match_type: r.f.match_type }, min)) && (cls === "all" || r.cls === cls) && (src === "all" || r.f.source === src) && (vt === "all" || (r.vt ?? r.sug.type) === vt) && (lvl === "all" || r.prio.level === lvl)
      && (!ql || [r.f.title, r.f.domain, r.f.url, r.f.seller].some((v) => v?.toLowerCase().includes(ql))));
  }, [rows, tab, cls, src, q, vt, lvl, min, below, openId]); // a finding opened by its link is shown even under the cut
  const pending = useMeasure(useMemo(() => rows.filter((r) => r.f.status === "new").map((r) => r.f), [rows]));
  const hidden = useMemo(() => rows.filter((r) => r.f.status === "new" && !passesCut({ sim: r.sim, match_type: r.f.match_type }, min)).length, [rows, min]);
  // Repeated findings are one row. The row stands where its best ranked member would.
  const groups = useMemo(() => {
    const rank = (r: Enriched, size = 1) => ({ level: r.prio.level, score: r.risk.score * 100 + r.sug.score, size, created: r.f.created_at });
    const pre = [...list].sort((x, y) => byRank(rank(x), rank(y)));
    const g = groupRows(pre, (r) => r.f, grouped);
    if (sort === "date") g.sort((x, y) => y.items[0].f.created_at.localeCompare(x.items[0].f.created_at));
    else if (sort === "domain") g.sort((x, y) => (x.items[0].f.domain ?? "~").localeCompare(y.items[0].f.domain ?? "~"));
    else g.sort((x, y) => byRank(rank(x.items[0], x.items.length), rank(y.items[0], y.items.length)));
    return g;
  }, [list, grouped, sort]);
  // The panel only ever shows a finding that is in the filtered list: actions apply to what is on screen.
  const gi = groups.findIndex((g) => g.items.some((r) => r.f.id === cur));
  const group = gi >= 0 ? groups[gi] : null;
  const current = group?.items.find((r) => r.f.id === cur) ?? null;
  const visible = useMemo(() => new Set(list.map((r) => r.f.id)), [list]);
  useEffect(() => {
    if (!s.loaded || pendingOpen.current) return;
    if (target.current) { if (target.current !== cur) return; target.current = null; }
    if (cur && visible.has(cur)) return;
    // Filter or tab changed and the selection is gone: take the first valid result, or clear the panel.
    setCur(groups[0]?.items[0].f.id ?? null);
    setMobilePanel(false);
  }, [visible, cur, s.loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSel((p) => { const n = new Set([...p].filter((id) => visible.has(id))); return n.size === p.size ? p : n; }); }, [visible]);
  const go = (g?: Group<Enriched>) => { if (!g) return; const id = g.items[0].f.id; setCur(id); document.getElementById(`row-${id}`)?.scrollIntoView({ block: "nearest" }); };
  const move = (d: number) => go(groups[Math.min(groups.length - 1, Math.max(0, (gi < 0 ? -1 : gi) + d))]);
  const a = useAction();
  const decide = (all: string[], status: Decision, reason: string | null, opts: Opts = {}) => a.run(async () => {
    const ids = all.filter((id) => visible.has(id)); // never touch a finding that is not in the list on screen
    if (!ids.length) return;
    const hit = list.filter((r) => ids.includes(r.f.id));
    // Confirming says "this is my image". Without both images to compare, that cannot be confirmed.
    if (status === "confirmed") {
      const weak = hit.filter((r) => !r.evidence.complete && needsImages(r, reason, opts.type));
      if (weak.length) throw new Error(tx(weak.length === 1 ? "Evidência incompleta: associe a imagem original antes de confirmar cópia de imagem." : `${weak.length} itens sem evidência completa: associe a imagem original antes de confirmar cópia de imagem.`, weak.length === 1 ? "Incomplete evidence: link the original image before confirming an image copy." : `${weak.length} items lack complete evidence: link the original image before confirming an image copy.`));
    }
    const prev = hit.map((r) => ({ id: r.f.id, status: r.f.status, review_reason: r.f.review_reason, violation_type: r.f.violation_type }));
    const patch: Record<string, unknown> = { status, review_reason: reason };
    if (opts.type !== undefined) patch.violation_type = opts.type;
    await s.c.client.updateIn("rights_candidates", ids, patch);
    setSel(new Set());
    // Move on by itself: the rest of this group first, then the next row.
    if (current && ids.includes(current.f.id) && tab !== "all") {
      const rest = group!.items.find((r) => !ids.includes(r.f.id));
      const nxt = rest ?? (groups[gi + 1] ?? groups[gi - 1])?.items[0];
      setCur(nxt && !ids.includes(nxt.f.id) ? nxt.f.id : null);
    }
    // A finding sent to a case is not undone from here: the case is where that is handled.
    setUndo(prev.every((p) => p.status !== "investigating") ? { label: ids.length > 1 ? `${ids.length} ${tx("itens", "items")}: ${DONE[status]().toLowerCase()}` : DONE[status](), prev } : null);
    await s.refresh();
  });
  const undoLast = () => { const u = undo; if (!u) return; a.run(async () => {
    const sets = new Map<string, { patch: Record<string, unknown>; ids: string[] }>();
    for (const p of u.prev) { const patch = { status: p.status, review_reason: p.review_reason, violation_type: p.violation_type }; const k = JSON.stringify(patch); sets.set(k, { patch, ids: [...(sets.get(k)?.ids ?? []), p.id] }); }
    for (const x of sets.values()) await s.c.client.updateIn("rights_candidates", x.ids, x.patch);
    setUndo(null);
    await s.refresh(); // the restored finding is back in its list before the panel returns to it
    target.current = u.prev[0].id; setTab(tabOf(u.prev[0].status)); setCur(u.prev[0].id);
  }, tx("Decisão desfeita", "Decision undone")); };
  // After a removal request the finding leaves the queue as a case: move on, and say where it went.
  const afterTakedown = (id: string) => { const rest = group?.items.find((r) => r.f.id !== id); const nxt = rest ?? (groups[gi + 1] ?? groups[gi - 1])?.items[0]; if (tab !== "all") setCur(nxt && nxt.f.id !== id ? nxt.f.id : null); setUndo(null); a.setMsg(tx("Remoção solicitada. Acompanhe em Investigações.", "Removal requested. Follow it in Investigations.")); };
  const [quick, setQuick] = useState<Decision | "investigate" | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(t.tagName) || t.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") { setMobilePanel(false); return; }
      if (key === "j" || e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (key === "k" || e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (key === "z" && undo && canWrite(s.c) && !a.busy) undoLast();
      else if (!current || !canWrite(s.c)) return;
      else if (key === "x") toggle(group!.items.map((r) => r.f.id));
      else if (key === "c") setQuick("confirmed"); else if (key === "d") setQuick("dismissed"); else if (key === "a") setQuick("authorized");
      else if (key === "i") setQuick("investigate"); else if (key === "l") decide([current.f.id], "later", null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  const toggle = (ids: string[]) => setSel((p) => { const n = new Set(p); const on = ids.every((id) => n.has(id)); for (const id of ids) if (on) n.delete(id); else n.add(id); return n; });
  const clear = () => { setCls("all"); setSrc("all"); setVt("all"); setLvl("all"); };
  const sel9 = "h-9 min-w-0 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]";
  let lastDomain: string | null | undefined;
  return (
    <div className="mx-auto max-w-[1500px]" data-testid="review">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="serif text-[26px] leading-tight text-r-text sm:text-[30px]">{tx("Fila de revisão", "Review queue")}</h1>
        <p className="text-[13.5px] text-r-muted">{tx("Você decide o que cada resultado é. Nada é enviado ou denunciado automaticamente.", "You decide what each result is. Nothing is sent or reported automatically.")}</p>
      </header>
      <div className="scroll-thin mt-4 flex gap-1 overflow-x-auto pb-1" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} title={TAB_HINT[k]?.()} onClick={() => { setTab(k); setSel(new Set()); }} data-testid={`tab-${k}`}
            className={cx("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px]", tab === k ? "bg-r-accent font-semibold text-r-on" : "border border-r-line text-r-muted hover:text-r-text")}>
            {l()}<span className={cx("text-[12px]", tab === k ? "text-r-on/70" : "text-r-muted/70")}>{counts[k] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[180px] flex-1 sm:max-w-[420px]"><span className="sr-only">{tx("Buscar", "Search")}</span><Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-r-muted" />
          <input className={cx(field, "h-9 pl-9")} placeholder={tx("Domínio, título, vendedor…", "Domain, title, seller…")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button className={cx(btn.ghost, "border border-r-line", (showFilters || active > 0) && "text-r-text")} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} data-testid="filters-toggle"><Icon name="filter" size={15} /> {tx("Filtros", "Filters")}{active > 0 && <span className="rounded-full bg-r-accent px-1.5 text-[11.5px] font-semibold text-r-on">{active}</span>}</button>
        {active > 0 && <button className={btn.ghost} onClick={clear} data-testid="filters-clear">{tx("Limpar filtros", "Clear filters")}</button>}
        <select className={cx(sel9, "ml-auto")} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={tx("Ordenar", "Sort")}>
          <option value="priority">{tx("Ordem: prioridade", "Order: priority")}</option><option value="date">{tx("Ordem: mais recentes", "Order: newest")}</option><option value="domain">{tx("Ordem: por site", "Order: by site")}</option></select>
      </div>
      {tab === "new" && (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-r-line bg-r-surface px-4 py-2.5" data-testid="sim-cut">
          <label htmlFor="sim-range" className="text-[13.5px] font-medium">{tx("Semelhança mínima da imagem", "Minimum image similarity")}</label>
          <input id="sim-range" type="range" min={SIM_MIN} max={SIM_MAX} step={1} value={min} onChange={(e) => { setCut(Number(e.target.value)); setBelow(false); }} className="h-2 min-w-[160px] flex-1 accent-r-accent sm:max-w-[320px]" data-testid="sim-range" />
          <b className="w-12 text-[15px] tabular-nums" data-testid="sim-value">{min}%</b>
          <span className="text-[12.5px] text-r-muted">{simBand(min) === "same" ? tx("só o que é praticamente a mesma imagem", "only what is practically the same image") : simBand(min) === "edited" ? tx("mesma imagem e possíveis edições", "same image and possible edits") : tx("inclui imagens só parecidas", "includes merely similar images")}</span>
          <span className="text-[12.5px] text-r-muted" data-testid="sim-hidden">{hidden > 0 ? (below ? tx(`mostrando também ${hidden} abaixo do corte`, `also showing ${hidden} below the cut`) : tx(`${hidden} abaixo do corte, fora da fila`, `${hidden} below the cut, out of the queue`)) : tx("nada abaixo do corte", "nothing below the cut")}</span>
          {pending > 0 && <span className="text-[12.5px] text-r-muted" data-testid="sim-pending">{tx(`medindo ${pending} imagens…`, `measuring ${pending} images…`)}</span>}
          {hidden > 0 && <button className="text-[12.5px] font-medium text-r-link hover:underline" onClick={() => setBelow(!below)} data-testid="sim-show">{below ? tx("Ocultar", "Hide") : tx("Mostrar", "Show")}</button>}
          {cut !== null && cut !== s.settings.min_similarity && (s.c.role === "owner" || s.c.role === "admin") && <button className={btn.ghost} disabled={cutAct.busy} onClick={saveCut} data-testid="sim-save">{tx("Salvar como padrão", "Save as default")}</button>}
          {cutAct.msg && <span className="text-[12.5px] text-r-good">{cutAct.msg}</span>}
        </div>
      )}
      {showFilters && (
        <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="filters">
          <select className={sel9} value={lvl} onChange={(e) => setLvl(e.target.value)} aria-label={tx("Prioridade", "Priority")} data-testid="filter-level">
            <option value="all">{tx("Todas as prioridades", "All priorities")}</option>{(["high", "medium", "low"] as const).map((k) => <option key={k} value={k}>{tx("Prioridade", "Priority")} {LEVEL[k].label().toLowerCase()}</option>)}</select>
          <select className={sel9} value={cls} onChange={(e) => setCls(e.target.value)} aria-label={tx("Tipo de correspondência", "Match type")} data-testid="filter-class">
            <option value="all">{tx("Todas as correspondências", "All match types")}</option>{(Object.keys(CLS) as (keyof typeof CLS)[]).map((k) => <option key={k} value={k}>{CLS[k].label()}</option>)}</select>
          <select className={sel9} value={vt} onChange={(e) => setVt(e.target.value)} aria-label={tx("Tipo de problema", "Problem type")} data-testid="filter-type">
            <option value="all">{tx("Todos os problemas", "All problem types")}</option>{Object.keys(VT).map((k) => <option key={k} value={k}>{VT[k].short()}</option>)}</select>
          <select className={sel9} value={src} onChange={(e) => setSrc(e.target.value)} aria-label={tx("Fonte", "Source")}>
            <option value="all">{tx("Todas as fontes", "All sources")}</option>{["google_vision", "google_lens", "web_search", ...CHANNEL_INFO.map((c) => c.id), "mercadolivre", "apify", "manual_link", "manual_upload"].map((k) => <option key={k} value={k}>{sourceLabel(k)}</option>)}</select>
          <label className="inline-flex h-9 items-center gap-2 text-[13px] text-r-muted" title={tx("Mesma imagem, ou mesma página, vira uma linha só.", "The same image, or the same page, becomes one row.")}><input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} className="accent-r-accent" data-testid="group-toggle" /> {tx("Juntar repetidas", "Group repeats")}</label>
        </div>
      )}
      {sel.size > 0 && canWrite(s.c) && <BulkBar ids={[...sel]} busy={a.busy} onDecide={decide} onClear={() => setSel(new Set())} />}
      {a.err && <div className="mt-3"><Note tone="bad">{a.err}</Note></div>}
      {undo && !a.err ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-r-good/40 bg-r-good/10 px-3.5 py-2 text-[13.5px] text-r-good" role="status" data-testid="undo">
          <Icon name="checkCircle" size={16} /><span className="min-w-0 flex-1">{undo.label}</span>
          {canWrite(s.c) && <button className="font-semibold underline underline-offset-2 disabled:opacity-40" disabled={a.busy} onClick={undoLast} data-testid="undo-go">{tx("Desfazer", "Undo")}</button>}
          <button className="opacity-70 hover:opacity-100" onClick={() => setUndo(null)} aria-label={tx("Fechar", "Close")}><Icon name="x" size={15} /></button>
        </div>
      ) : a.msg && !a.err ? <div className="mt-3"><Note tone="good">{a.msg}</Note></div> : null}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(340px,35fr)_minmax(0,65fr)]">
        <Panel className="min-w-0 self-start overflow-hidden">
          {!s.loaded ? <p className="p-6 text-r-muted">{tx("Carregando…", "Loading…")}</p> : !groups.length ? (
            <Empty icon="inbox" title={tab === "new" && !active && !q ? tx("Fila vazia", "Queue is empty") : tx("Nada nesta lista", "Nothing in this list")} action={tab === "new" && !active && !q ? <a className={btn.line} href={`${base(s.c.ws)}/descobrir`}>{tx("Fazer uma varredura", "Run a scan")}</a> : active || q ? <button className={btn.line} onClick={() => { clear(); setQ(""); }}>{tx("Limpar busca e filtros", "Clear search and filters")}</button> : undefined}>
              {tab === "new" && !active && !q ? tx("Quando uma varredura encontrar algo, aparece aqui para você decidir.", "When a scan finds something, it shows up here for you to decide.") : undefined}</Empty>
          ) : (<>
            <div className="flex items-center gap-3 border-b border-r-line px-3 py-2 text-[12.5px] text-r-muted sm:px-4">
              {canWrite(s.c) && <input type="checkbox" checked={sel.size > 0 && sel.size === list.length} onChange={() => setSel(sel.size === list.length ? new Set() : new Set(list.map((r) => r.f.id)))} aria-label={tx("Selecionar todos", "Select all")} className="h-4 w-4 shrink-0 accent-r-accent" data-testid="select-all" />}
              <span data-testid="queue-count">{groups.length === list.length ? tx(`${list.length} ${list.length === 1 ? "ocorrência" : "ocorrências"}`, `${list.length} ${list.length === 1 ? "finding" : "findings"}`) : tx(`${list.length} ocorrências em ${groups.length} linhas`, `${list.length} findings in ${groups.length} rows`)}</span>
            </div>
            <ul className="scroll-thin max-h-[calc(100dvh-270px)] divide-y divide-r-line overflow-y-auto" role="listbox" aria-label={tx("Resultados", "Results")} data-testid="queue">
              {groups.map((g) => {
                const r = g.items[0]; const ids = g.items.map((x) => x.f.id); const on = group?.key === g.key;
                const head = sort === "domain" && r.f.domain !== lastDomain ? (lastDomain = r.f.domain, true) : false;
                return [
                  head && <li key={`h-${r.f.domain}`} className="bg-r-bg/70 px-4 py-1.5 text-[12px] font-medium text-r-muted">{r.f.domain ?? tx("Sem domínio", "No domain")}</li>,
                  <li key={g.key} id={`row-${r.f.id}`} role="option" aria-selected={on}
                    className={cx("flex items-center gap-2.5 border-l-2 px-3 py-2.5", on ? "border-l-r-accent bg-r-elev" : "border-l-transparent hover:bg-r-elev/40")}>
                    {canWrite(s.c) && <input type="checkbox" checked={ids.every((id) => sel.has(id))} onChange={() => toggle(ids)} aria-label={tx("Selecionar", "Select")} className="h-4 w-4 shrink-0 accent-r-accent" />}
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => { setCur(r.f.id); setMobilePanel(true); }} data-testid="queue-row">
                      <FindingImg f={r.f} className="h-12 w-12 shrink-0 rounded-lg" />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-[14px] font-medium">{r.f.title || r.f.domain || r.f.url || tx("Sem título", "Untitled")}</b>
                        <span className="block truncate text-[12.5px] text-r-muted"><span className={TONE_TXT[CLS[r.cls].tone]}>{CLS[r.cls].label()}</span>{" · "}{g.items.length > 1 && !sameSite(g.items.map((x) => x.f.domain)) ? `${new Set(g.items.map((x) => x.f.domain)).size} sites` : r.f.domain ?? sourceLabel(r.f.source)}</span>
                        {(g.items.length > 1 || !r.evidence.complete || tab === "all" || tab === "confirmed" || tab === "closed") && <span className="mt-1 flex flex-wrap gap-1">
                          {g.items.length > 1 && <Badge tone="info" title={tx("A mesma imagem, ou a mesma página, apareceu mais de uma vez", "The same image, or the same page, showed up more than once")}><span data-testid="group-size">×{g.items.length} {tx("repetidas", "repeats")}</span></Badge>}
                          {!r.evidence.complete && <Badge tone="muted" title={evidenceNote(r.evidence)}>{tx("Evidência incompleta", "Incomplete evidence")}</Badge>}
                          {tab !== "new" && tab !== "later" && <Badge tone={STATUS[r.f.status]?.tone}>{STATUS[r.f.status]?.label()}</Badge>}</span>}
                      </span>
                      <span className={cx("shrink-0 text-[12.5px] tabular-nums", shownSim(r) == null ? "text-r-muted" : shownSim(r) >= 88 ? "font-semibold text-r-bad" : shownSim(r) >= 75 ? "font-medium text-r-warn" : "text-r-muted")} title={shownSim(r) == null ? tx("Sem imagem para medir a semelhança", "No image to measure similarity") : tx("Semelhança com a imagem mais próxima do seu catálogo", "Similarity to the closest image in your catalog")} data-testid="row-sim">{shownSim(r) == null ? "—" : `${shownSim(r)}%`}</span>
                      {(r.risk.level === "critical" || r.risk.level === "high") && <span className="h-2 w-2 shrink-0 rounded-full bg-r-bad" title={tx("Sinais fortes: veja primeiro", "Strong signals: look at this first")} data-testid="row-hot" />}
                    </button>
                  </li>,
                ];
              })}
            </ul>
          </>)}
        </Panel>
        <div className={cx("min-w-0", mobilePanel && current ? "fixed inset-0 z-50 overflow-y-auto bg-r-bg p-3 xl:static xl:z-auto xl:overflow-visible xl:bg-transparent xl:p-0" : "hidden xl:block")}>
          {current && group ? <Detail key={current.f.id} r={current} group={group.items} pos={[gi + 1, groups.length]} onMove={move} onPick={setCur} quick={quick} clearQuick={() => setQuick(null)} onDecide={decide} onTakedown={afterTakedown} busy={a.busy} onClose={() => setMobilePanel(false)} />
            : <Panel className="sticky top-6"><Empty icon="eye" title={tx("Selecione um resultado", "Select a result")}>{tx("Atalhos: J/K para navegar, C confirmar, D descartar, A autorizado, I investigar, L depois, X selecionar, Z desfazer.", "Shortcuts: J/K to move, C confirm, D dismiss, A authorized, I investigate, L later, X select, Z undo.")}</Empty></Panel>}
        </div>
      </div>
    </div>
  );
}

function BulkBar({ ids, busy, onDecide, onClear }: { ids: string[]; busy: boolean; onDecide: (ids: string[], s: Decision, r: string | null) => void; onClear: () => void }) {
  const [kind, setKind] = useState<"confirmed" | "dismissed" | "authorized">("dismissed");
  const [reason, setReason] = useState(REASONS.dismissed()[0]);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-r-accent/40 bg-r-elev px-3 py-2" data-testid="bulk">
      <b className="text-[13.5px]">{ids.length} {tx(ids.length === 1 ? "selecionado" : "selecionados", "selected")}</b>
      <select className="h-9 rounded-lg border border-r-line bg-r-bg px-2 text-[13px]" value={kind} onChange={(e) => { const k = e.target.value as typeof kind; setKind(k); setReason(REASONS[k]()[0]); }} aria-label={tx("Decisão", "Decision")}>
        <option value="dismissed">{tx("Descartar", "Dismiss")}</option><option value="confirmed">{tx("Confirmar correspondência", "Confirm match")}</option><option value="authorized">{tx("Marcar como autorizado", "Mark as authorized")}</option></select>
      <select className="h-9 max-w-[220px] rounded-lg border border-r-line bg-r-bg px-2 text-[13px]" value={reason} onChange={(e) => setReason(e.target.value)} aria-label={tx("Motivo", "Reason")}>{REASONS[kind]().map((x) => <option key={x}>{x}</option>)}</select>
      <button className={btn.primary} disabled={busy} onClick={() => onDecide(ids, kind, reason)} data-testid="bulk-apply">{tx("Aplicar", "Apply")}</button>
      <button className={btn.ghost} disabled={busy} onClick={() => onDecide(ids, "later", null)}>{tx("Revisar depois", "Review later")}</button>
      <button className={cx(btn.ghost, "ml-auto")} onClick={onClear}>{tx("Limpar", "Clear")}</button>
    </div>
  );
}

/** The percentage is the fingerprint distance to the closest catalog image. A result of a one-off picture search is
 *  about that picture, not about the catalog: showing that number next to it would be measuring against another image. */
const shownSim = (r: Enriched): number | null => (r.uploadRef && !r.best ? null : r.sim);

// ───────────── what the agent found, and what it recommends (sentences for the codes in rights-queue) ─────────────
const WHY: Record<string, () => string> = {
  official_domain: () => tx("É um endereço oficial da sua marca, cadastrado no catálogo.", "It is one of your brand's own addresses, from your catalog."),
  missing_original: () => tx("Falta a sua imagem original: sem ela não há com o que comparar.", "Your original image is missing: there is nothing to compare with."),
  missing_found: () => tx("A página foi encontrada, mas sem a imagem em si. Abra a página para conferir.", "The page was found, but without the image itself. Open the page to check."),
  same_image: () => tx("A imagem encontrada é a mesma do seu catálogo.", "The found image is the same as the one in your catalog."),
  partial_image: () => tx("Só parte da imagem coincide: compare as duas com zoom.", "Only part of the image matches: compare both with zoom."),
  similar_image: () => tx("A imagem é parecida, mas não é a mesma.", "The image is similar, but not the same."),
  only_similar: () => tx("A imagem é só parecida com a sua e não há outro sinal.", "The image is only similar to yours and there is no other signal."),
  no_image_match: () => tx("Não há correspondência de imagem com o seu catálogo.", "There is no image match with your catalog."),
  repeat_offender: () => tx("Este site já tem correspondências confirmadas por você.", "This site already has matches you confirmed."),
  price_far_below_official: () => tx("O preço anunciado está muito abaixo do seu preço oficial.", "The listed price is far below your official price."),
  brand_in_domain: () => tx("O nome da marca aparece no endereço do site.", "The brand name appears in the site address."),
  logo_on_found_image: () => tx("O logotipo da sua marca aparece na imagem encontrada.", "Your brand's logo appears on the found image."),
};
const REC: Record<RecAction, { title: () => string; pending: "confirmed" | "dismissed" | "authorized" | "investigate" | "takedown" | null }> = {
  confirm: { title: () => tx("Solicitar remoção, se este uso não foi autorizado", "Request removal, if this use was not authorized"), pending: "takedown" },
  investigate: { title: () => tx("Solicitar remoção: os sinais são fortes", "Request removal: the signals are strong"), pending: "takedown" },
  authorized: { title: () => tx("Marcar como autorizado", "Mark as authorized"), pending: "authorized" },
  dismiss: { title: () => tx("Descartar, se as imagens forem mesmo diferentes", "Dismiss, if the images really are different"), pending: "dismissed" },
  check: { title: () => tx("Conferir antes de decidir", "Check before deciding"), pending: null },
};
const FOUND: Record<string, () => string> = {
  exact: () => tx("A imagem encontrada é a mesma do seu catálogo.", "The found image is the same as the one in your catalog."),
  partial: () => tx("Parte da imagem encontrada coincide com a sua.", "Part of the found image matches yours."),
  similar: () => tx("A imagem encontrada é parecida com a sua, mas não é a mesma.", "The found image is similar to yours, but not the same."),
  brand: () => tx("Não há imagem igual, mas o logotipo da sua marca aparece na imagem encontrada.", "No identical image, but your brand's logo appears on the found image."),
  insufficient: () => tx("O Ivo não achou correspondência de imagem com o seu catálogo.", "Ivo found no image match with your catalog."),
};
function foundLines(r: Enriched, group: Enriched[]): string[] {
  const f = r.f; const has = (x: string) => r.sug.reasons.includes(x); const out: string[] = [];
  out.push(r.evidence.complete || r.cls !== "insufficient" ? FOUND[r.cls]() : evidenceNote(r.evidence));
  const net = platformOf(f); const name = r.asset?.name ?? r.best?.asset_name;
  if (f.domain) out.push(tx(`Está em ${f.domain}${net ? ` (${net})` : has("marketplace") ? ", um marketplace" : ""}${name ? `, comparada com “${name}”` : ""}.`, `It is on ${f.domain}${net ? ` (${net})` : has("marketplace") ? ", a marketplace" : ""}${name ? `, compared with “${name}”` : ""}.`));
  const price = f.price ?? f.page_meta?.price ?? null;
  if (price != null) out.push(tx(`Anúncio com preço de ${money(price, f.currency)}${r.asset?.official_price ? `; o seu preço oficial é ${money(r.asset.official_price, r.asset.currency)}` : ""}.`, `Listing priced at ${money(price, f.currency)}${r.asset?.official_price ? `; your official price is ${money(r.asset.official_price, r.asset.currency)}` : ""}.`));
  for (const k of ["brand_in_domain", "logo_on_found_image", "repeat_offender"]) if (has(k) && !(k === "logo_on_found_image" && r.cls === "brand")) out.push(WHY[k]());
  if (has("brand_in_text")) out.push(tx("O nome da marca aparece no título ou no vendedor.", "The brand name appears in the title or seller."));
  if (has("seen_again") && f.last_seen_at) out.push(tx(`Apareceu de novo em outra varredura (visto por último em ${fmtDate(f.last_seen_at)}).`, `It showed up again in a later scan (last seen ${fmtDate(f.last_seen_at)}).`));
  const cl = f.page_meta?.clone;
  if (cl?.isClone) out.push(tx(`Possível site clonado: ${cl.detail.map((k) => RISK_PART[`clone_${k}`]?.().toLowerCase() ?? k).join("; ")}.`, `Possible cloned site: ${cl.detail.map((k) => RISK_PART[`clone_${k}`]?.().toLowerCase() ?? k).join("; ")}.`));
  else if (cl && cl.count === 1) out.push(tx("Um sinal isolado de imitação da marca na página; sozinho não indica site clonado.", "One isolated sign of brand imitation on the page; on its own it does not indicate a cloned site."));
  if (group.length > 1) out.push(sameSite(group.map((x) => x.f.domain)) ? tx(`O mesmo resultado apareceu ${group.length} vezes neste site.`, `The same result showed up ${group.length} times on this site.`) : tx(`A mesma imagem aparece em ${group.length} páginas de ${new Set(group.map((x) => x.f.domain)).size} sites.`, `The same image appears on ${group.length} pages across ${new Set(group.map((x) => x.f.domain)).size} sites.`));
  return out;
}

function Detail({ r, group, pos, onMove, onPick, quick, clearQuick, onDecide, onTakedown, busy, onClose }: { onTakedown: (id: string) => void; r: Enriched; group: Enriched[]; pos: [number, number]; onMove: (d: number) => void; onPick: (id: string) => void; quick: Decision | "investigate" | null; clearQuick: () => void; onDecide: (ids: string[], s: Decision, reason: string | null, opts?: Opts) => void; busy: boolean; onClose: () => void }) {
  const s = useStore();
  const f = r.f;
  const [pending, setPending] = useState<"confirmed" | "dismissed" | "authorized" | "investigate" | "takedown" | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [tech, setTech] = useState(techMemo); const [hist, setHist] = useState(false);
  // "More" keeps its state while the person works through the queue (and across reloads of this tab).
  const [more, setMore] = useState(() => { try { return sessionStorage.getItem("forma-rights-more") === "1"; } catch { return false; } });
  const toggleMore = () => { const n = !more; setMore(n); try { sessionStorage.setItem("forma-rights-more", n ? "1" : "0"); } catch { /* fine */ } };
  const a = useAction();
  useEffect(() => { if (quick && quick !== "later" && quick !== "new") { open(quick as never); clearQuick(); } }, [quick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ptype, setPtype] = useState<string>(f.violation_type ?? (r.sug.type !== "unclear" ? r.sug.type : ""));
  const open = (k: "confirmed" | "dismissed" | "authorized" | "investigate") => { setPending(k); setReason(k === "investigate" ? "" : REASONS[k]()[0]); setNote(""); };
  const existing = s.cases.find((c) => c.candidate_id === f.id || c.id === f.investigation_id);
  const openCases = s.cases.filter((c) => c.status !== "closed" && c.id !== existing?.id);
  const [target, setTarget] = useState("new");
  const others = group.filter((x) => x.f.id !== f.id);
  const [all, setAll] = useState(others.length > 0 && sameSite(group.map((x) => x.f.domain)));
  const ids = all ? group.map((x) => x.f.id) : [f.id];
  // "Authorized" can also add the source to the allowlist, at the narrowest scope that makes sense:
  // the whole site for an ordinary store, only this seller (or this page) on a shared marketplace or network.
  const shared = !!f.domain && isSharedHost(f.domain);
  const seller = f.seller ?? f.page_meta?.seller ?? null;
  const scope: { kind: AllowKind; raw: string; label: string } | null = f.domain && !shared ? { kind: "domain", raw: f.domain, label: f.domain } : seller ? { kind: "seller", raw: seller, label: `${seller} (${tx("só este vendedor", "this seller only")})` } : f.url ? { kind: "url", raw: f.url, label: tx("só esta página", "this page only") } : null;
  const [future, setFuture] = useState(false);
  const [owns, setOwns] = useState(false);
  const allow = async () => { if (!future || !scope) return; const n = normalizeEntry(scope.kind, scope.raw); if ("error" in n) return; if (s.authorized.some((x) => x.kind === scope.kind && x.value === n.value)) return; await s.c.client.insert("rights_authorized", { kind: scope.kind, value: n.value, note: tx("Adicionado ao autorizar uma ocorrência", "Added when authorizing a finding") }); };
  /** The brand asks for removal: the finding becomes a case for the Forma team. Nothing is sent to any platform here. */
  const takedown = () => a.run(async () => {
    const row = await s.c.client.insert<{ id: string; case_number?: number }>("rights_investigations", { candidate_id: f.id, asset_id: r.asset?.id ?? r.best?.asset_id ?? null, title: (f.title || f.domain || tx("Ocorrência", "Finding")).slice(0, 160), priority: r.risk.level === "critical" || r.risk.level === "high" ? "high" : r.prio.level });
    await s.c.client.update("rights_investigations", row.id, { platform: guessPlatform(f.domain, f.source), notes: tx(`Remoção solicitada pela marca em ${fmtDate(new Date().toISOString(), true)}. Declarou ter autorização para pedir a remoção e não reconhecer este uso. Risco ${r.risk.score}/100 (${CATEGORY[r.risk.category]()}).`, `Removal requested by the brand on ${fmtDate(new Date().toISOString(), true)}. Stated they are authorized to request removal and do not recognise this use. Risk ${r.risk.score}/100 (${CATEGORY[r.risk.category]()}).`) }).catch(() => undefined);
    await s.c.client.update("rights_candidates", f.id, { status: "investigating", investigation_id: row.id });
    setPending(null); onTakedown(f.id);
    await s.refresh();
  });
  const investigate = () => a.run(async () => {
    let id = existing?.id;
    if (!id && target !== "new") id = target;
    if (!id) {
      const row = await s.c.client.insert<{ id: string }>("rights_investigations", {
        candidate_id: f.id, asset_id: r.asset?.id ?? r.best?.asset_id ?? null, title: (f.title || f.domain || tx("Ocorrência", "Finding")).slice(0, 160), priority: r.prio.level,
      });
      id = row.id;
    }
    await s.c.client.update("rights_candidates", f.id, { status: "investigating", investigation_id: id });
    await s.refresh();
    location.hash = `${base(s.c.ws)}/casos/${id}`;
  });
  const logo = () => a.run(async () => { await s.c.client.post("/api/rights/logo", { candidateId: f.id }); await s.refresh(); }, tx("Logotipos verificados", "Logos checked"));
  const finalReason = reason === tx("Outro", "Other") ? note.trim() || reason : reason;
  const weak = (all ? group : [r]).filter((x) => !x.evidence.complete);
  const blocked = weak.length > 0 && (ptype === "copyright" || (!ptype && IMAGE_REASONS().includes(reason)));
  const rec = recommend({ cls: r.cls, complete: r.evidence.complete, missing: r.evidence.missing, reasons: r.sug.reasons, score: r.sug.score });
  const decided = f.status !== "new" && f.status !== "later";
  const sug = (k: typeof pending) => !decided && REC[rec.action].pending === k;
  const B = (k: "confirmed" | "dismissed" | "authorized" | "investigate", normal: string) => sug(k) ? cx(btn.primary, "order-first xl:order-none") : normal;
  const save = async () => { if (pending === "authorized") await allow().catch(() => undefined); onDecide(ids, pending as Decision, finalReason, pending === "confirmed" ? { type: ptype || null } : {}); setPending(null); };
  return (
    <Panel className="flex flex-col xl:sticky xl:top-6 xl:max-h-[calc(100dvh-48px)]" data-testid="detail" data-risk={r.risk.score} data-priority={r.prio.level} data-category={r.risk.category}>
      <div className="flex items-start gap-2 border-b border-r-line p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-r-muted" data-testid="detail-facts"><Badge tone={STATUS[f.status]?.tone}>{STATUS[f.status]?.label() ?? f.status}</Badge><Badge tone={CLS[r.cls].tone}>{CLS[r.cls].label()}</Badge><span data-testid="detail-sim"><Badge tone={shownSim(r) == null ? "muted" : shownSim(r) >= 88 ? "bad" : shownSim(r) >= 75 ? "warn" : "muted"} title={tx("Semelhança entre a imagem encontrada e a mais próxima do seu catálogo, pela impressão digital. Não é probabilidade de infração.", "Similarity between the found image and the closest one in your catalog, by fingerprint. Not a probability of infringement.")}>{shownSim(r) == null ? tx("Semelhança: sem medida", "Similarity: no measure") : `${tx("Semelhança", "Similarity")} ${shownSim(r)}%`}</Badge></span><span>{platformOf(f) ?? f.domain ?? sourceLabel(f.source)} · {tx("encontrada em", "found on")} {fmtDate(f.created_at)}</span></div>
          <h2 className="mt-2 break-words text-[17px] font-semibold leading-snug">{f.title || f.domain || tx("Sem título", "Untitled")}</h2>
          <SourceLinks f={f} className="mt-0.5 max-w-full" />
        </div>
        <div className="flex shrink-0 items-center gap-0.5 text-[12.5px] text-r-muted" data-testid="detail-pos">
          <button className={btn.ghost} onClick={() => onMove(-1)} disabled={pos[0] <= 1} aria-label={tx("Anterior", "Previous")} title="K"><Icon name="arrowLeft" size={16} /></button>
          <span className="whitespace-nowrap">{pos[0]} {tx("de", "of")} {pos[1]}</span>
          <button className={btn.ghost} onClick={() => onMove(1)} disabled={pos[0] >= pos[1]} aria-label={tx("Próximo", "Next")} title="J"><Icon name="arrowRight" size={16} /></button>
          <button className={cx(btn.ghost, "xl:hidden")} onClick={onClose} aria-label={tx("Fechar", "Close")}><Icon name="x" size={18} /></button>
        </div>
      </div>
      <div className="scroll-thin grid min-h-0 flex-1 grid-cols-1 content-start gap-5 p-4 xl:overflow-y-auto">
        <Compare r={r} />
        {!r.evidence.complete && <EvidenceBox r={r} />}
        {r.evidence.complete && r.evidence.originalFrom !== "finding" && <p className="-mt-3 text-[12px] text-r-muted" data-testid="evidence-source">{r.evidence.originalFrom === "scan" ? tx("Imagem original: a que foi usada na varredura que encontrou este resultado.", "Original image: the one used in the scan that found this result.") : tx("Imagem original: a mais parecida do seu catálogo, pela impressão digital da imagem.", "Original image: the closest one in your catalog, by image fingerprint.")}</p>}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section data-testid="ivo-found">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-r-muted">{tx("O que o Ivo encontrou", "What Ivo found")}</h3>
            <ul className="mt-2 grid gap-1.5 text-[14px] leading-snug">{foundLines(r, group).map((x) => <li key={x} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-r-accent/70" aria-hidden="true" />{x}</li>)}</ul>
          </section>
          <section className="rounded-xl border border-r-accent/30 bg-r-accent/[0.06] p-3.5" data-testid="ivo-rec" data-action={rec.action}>
            <h3 className="flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.1em] text-r-accent"><Icon name="sparkle" size={13} /> {tx("Recomendação do Ivo", "Ivo's recommendation")}</h3>
            {decided ? <p className="mt-2 text-[14px]">{tx("Já decidido", "Already decided")}: <b className="font-semibold">{STATUS[f.status]?.label()}</b>{f.review_reason ? ` · ${f.review_reason}` : ""}{f.reviewed_at ? ` · ${fmtDate(f.reviewed_at)}` : ""}</p> : <>
              <p className="mt-2 text-[15px] font-semibold leading-snug">{REC[rec.action].title()}</p>
              <ul className="mt-1 grid gap-1 text-[13.5px] text-r-text/90">{rec.why.map((k) => <li key={k}>{WHY[k]?.() ?? k}</li>)}</ul>
              {!r.vt && r.sug.type !== "unclear" && rec.action !== "authorized" && rec.action !== "dismiss" && <p className="mt-1.5 text-[13px] text-r-muted">{tx("Tipo de problema provável", "Likely problem type")}: {VT[r.sug.type].short()}</p>}
            </>}
            <p className="mt-2 text-[12px] text-r-muted">{tx("É uma sugestão a partir dos sinais. Semelhança visual não prova violação: quem decide é você, e nada é enviado sozinho.", "This is a suggestion from the signals. Visual similarity does not prove infringement: you decide, and nothing is sent on its own.")}</p>
          </section>
        </div>
        {others.length > 0 && (
          <section className="rounded-xl border border-r-line bg-r-bg/40 p-3" data-testid="group-box">
            <h3 className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-r-muted">{tx(`Repetidas (${group.length})`, `Repeats (${group.length})`)}</h3>
            <ul className="mt-1.5 grid gap-0.5">{group.map((x) => (
              <li key={x.f.id}><button className={cx("flex w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px]", x.f.id === f.id ? "bg-r-elev font-medium" : "text-r-muted hover:bg-r-elev/50 hover:text-r-text")} onClick={() => onPick(x.f.id)} aria-current={x.f.id === f.id} data-testid="group-item">
                <span className="w-[38%] shrink-0 truncate">{x.f.domain ?? "—"}</span><span className="min-w-0 flex-1 truncate">{x.f.title || x.f.url || ""}</span><span className="shrink-0 text-[12px]">{fmtDate(x.f.created_at)}</span></button></li>))}</ul>
          </section>
        )}
        {(a.err || a.msg) && <Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note>}
        <div>
          <button className="flex w-full items-center gap-2 border-t border-r-line pt-3 text-left text-[13.5px] font-medium text-r-muted hover:text-r-text" onClick={() => { techMemo = !tech; setTech(!tech); }} aria-expanded={tech} data-testid="tech-toggle"><Icon name={tech ? "chevronDown" : "chevronRight"} size={15} /> {tx("Detalhes técnicos", "Technical details")}<span className="font-normal text-r-muted/80">· {CLS[r.cls].label()}</span></button>
          {tech && <div className="mt-3 grid grid-cols-1 gap-4" data-testid="tech">
            <div className="rounded-xl border border-r-line bg-r-bg/40 p-3" data-testid="risk-box">
              <div className="flex flex-wrap items-center gap-2"><span className="text-[11.5px] uppercase tracking-[0.1em] text-r-muted">{tx("Pontuação de risco", "Risk score")}</span><b className="text-[14px]">{r.risk.score}/100 · {RISK[r.risk.level].label()}</b><Badge tone="muted">{CATEGORY[r.risk.category]()}</Badge></div>
              {r.risk.parts.length ? <ul className="mt-2 grid gap-1 text-[13px]">{r.risk.parts.map((x) => <li key={x.code} className="flex justify-between gap-3"><span>{RISK_PART[x.code]?.() ?? x.code}</span><span className="tabular-nums text-r-muted">+{x.points}</span></li>)}</ul> : <p className="mt-1.5 text-[13px] text-r-muted">{tx("Nenhum sinal pontuado: sem correspondência visual com o catálogo.", "No scored signal: no visual match with the catalog.")}</p>}
              <p className="mt-2 text-[11.5px] text-r-muted">{tx("A pontuação ordena o trabalho; não é probabilidade nem confirma infração. Correspondência visual, pontuação de risco e a sua decisão são coisas separadas. Os pesos são ajustáveis pela equipe Forma.", "The score orders the work; it is not a probability and does not confirm an infringement. Visual match, risk score and your decision are separate things. Weights are adjustable by the Forma team.")}</p>
            </div>
            <TypeBox r={r} />
            <Layers r={r} />
            <PageBox r={r} />
            <ClipBox r={r} />
            {s.c.providers.googleVision && canWrite(s.c) && (f.image_url || f.storage_path) && (
              <button className={btn.line} disabled={a.busy} onClick={logo} data-testid="logo-check"><Icon name="tag" size={16} /> {f.logo ? tx("Verificar logotipos novamente", "Check logos again") : tx("Verificar logotipos nesta imagem", "Check logos in this image")} <small className="text-r-muted">· 1 {tx("requisição", "request")}</small></button>
            )}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px] sm:grid-cols-3">
              <Fact k={tx("Fonte", "Source")} v={sourceLabel(f.source)} />
              <Fact k={tx("Domínio", "Domain")} v={f.domain ?? "—"} />
              <Fact k={tx("Vendedor", "Seller")} v={f.seller ?? tx("Não informado", "Not provided")} />
              <Fact k={tx("Preço", "Price")} v={f.price != null ? money(f.price, f.currency) : tx("Não informado", "Not provided")} />
              <Fact k={tx("Encontrado em", "First found")} v={fmtDate(f.created_at, true)} />
              <Fact k={tx("Visto por último", "Last seen")} v={f.last_seen_at ? fmtDate(f.last_seen_at, true) : "—"} />
              {f.review_reason && <Fact k={tx("Motivo da decisão", "Decision reason")} v={f.review_reason} wide />}
              <Fact k={tx("Por que esta prioridade", "Why this priority")} v={r.prio.reasons.join(" · ")} wide />
            </dl>
            <p className="text-[12px] text-r-muted">{tx("Dados ausentes (vendedor, preço) não são indício de irregularidade.", "Missing data (seller, price) is not a sign of wrongdoing.")}</p>
          </div>}
          <button className="mt-3 flex w-full items-center gap-2 border-t border-r-line pt-3 text-left text-[13.5px] font-medium text-r-muted hover:text-r-text" onClick={() => setHist(!hist)} aria-expanded={hist} data-testid="history-toggle"><Icon name={hist ? "chevronDown" : "chevronRight"} size={15} /> {tx("Histórico", "History")}</button>
          {hist && <div className="mt-3"><Timeline filter={`candidate_id=eq.${f.id}`} refreshKey={`${f.status}${f.review_reason}${f.logo?.checked_at}`} /></div>}
        </div>
      </div>
      {canWrite(s.c) && (
        <div className="sticky -bottom-3 z-10 shrink-0 rounded-b-2xl border-t border-r-line bg-r-surface p-3 xl:static" data-testid="decision">
          {!pending && (
            <div data-testid="actions">
              <div className="flex flex-wrap items-center gap-2">
                {existing ? <a className={btn.primary} href={`${base(s.c.ws)}/casos/${existing.id}`} data-testid="act-case"><Icon name="folder" size={16} /> {tx("Abrir o caso", "Open the case")} {caseId(existing.case_number)}</a>
                  : <button className={sug("takedown") ? cx(btn.primary, "order-first") : btn.danger} disabled={busy} onClick={() => { setOwns(false); setPending("takedown"); }} data-testid="act-takedown"><Icon name="shieldOff" size={16} /> {tx("Solicitar remoção", "Request removal")}</button>}
                <button className={B("authorized", btn.line)} disabled={busy} onClick={() => open("authorized")} data-testid="act-authorized" title="A"><Icon name="shield" size={16} /> {tx("Uso autorizado", "Authorized use")}</button>
                <button className={B("dismissed", btn.line)} disabled={busy} onClick={() => onDecide(ids, "dismissed", REASONS.dismissed()[0])} data-testid="act-notmine" title={tx("Descarta com o motivo “Não é meu produto”. Dá para desfazer.", "Dismisses with the reason “Not my product”. Can be undone.")}><Icon name="x" size={16} /> {tx("Não é meu produto", "Not my product")}</button>
                <button className={cx(btn.ghost, "ml-auto")} onClick={toggleMore} aria-expanded={more} data-testid="more-toggle">{tx("Mais", "More")} <Icon name="chevronDown" size={14} className={cx("transition-transform", more && "rotate-180")} /></button>
              </div>
              {more && <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-r-line pt-2" data-testid="more-actions">
                <button className={B("confirmed", btn.line)} disabled={busy} onClick={() => open("confirmed")} data-testid="act-confirm" title="C"><Icon name="checkCircle" size={16} /> {tx("Confirmar sem pedir remoção", "Confirm without requesting removal")}</button>
                <button className={B("investigate", btn.line)} disabled={busy} onClick={() => existing ? (location.hash = `${base(s.c.ws)}/casos/${existing.id}`) : open("investigate")} data-testid="act-investigate" title="I"><Icon name="folder" size={16} /> {existing ? caseId(existing.case_number) : tx("Investigar", "Investigate")}</button>
                <button className={btn.line} disabled={busy} onClick={() => open("dismissed")} data-testid="act-dismiss" title="D"><Icon name="x" size={16} /> {tx("Descartar com outro motivo", "Dismiss with another reason")}</button>
                {f.status !== "later" && <button className={btn.ghost} disabled={busy} onClick={() => onDecide([f.id], "later", null)} data-testid="act-later" title="L"><Icon name="clock" size={16} /> {tx("Depois", "Later")}</button>}
                {f.status !== "new" && f.status !== "investigating" && <button className={btn.ghost} disabled={busy} onClick={() => onDecide([f.id], "new", null)} data-testid="act-reopen">{tx("Reabrir", "Reopen")}</button>}
              </div>}
            </div>
          )}
          {pending && pending !== "investigate" && pending !== "takedown" && (
            <div data-testid="reason-box">
              <p className="text-[13.5px] font-medium">{pending === "confirmed" ? tx("Confirmar correspondência", "Confirm match") : pending === "dismissed" ? tx("Descartar resultado", "Dismiss result") : tx("Marcar como autorizado", "Mark as authorized")}</p>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select className={field} value={reason} onChange={(e) => setReason(e.target.value)} aria-label={tx("Motivo", "Reason")} data-testid="reason">{REASONS[pending]().map((x) => <option key={x}>{x}</option>)}</select>
                {pending === "confirmed" && <select className={field} value={ptype} onChange={(e) => setPtype(e.target.value)} aria-label={tx("Tipo de problema", "Problem type")} data-testid="confirm-type">
                  <option value="">{tx("Tipo de problema: definir depois", "Problem type: decide later")}</option>
                  {(["copyright", "counterfeit", "copycat", "impersonation", "unauthorized_seller"] as const).map((k) => <option key={k} value={k}>{VT[k].label()}</option>)}</select>}
                {reason === tx("Outro", "Other") && <input className={cx(field, "sm:col-span-2")} placeholder={tx("Descreva o motivo", "Describe the reason")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 480))} />}
              </div>
              {pending === "authorized" && scope && <label className="mt-2 flex items-start gap-2 text-[13px]"><input type="checkbox" checked={future} onChange={(e) => setFuture(e.target.checked)} className="mt-0.5 h-4 w-4 accent-r-accent" data-testid="allow-future" /> <span>{tx("Autorizar também os usos futuros de", "Also authorize future uses by")} <b className="font-medium">{scope.label}</b>{shared && <span className="block text-[12px] text-r-muted">{tx("O site é compartilhado por muitos vendedores, então ele nunca é liberado inteiro.", "The site is shared by many sellers, so it is never authorized as a whole.")}</span>}</span></label>}
              {others.length > 0 && <label className="mt-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} className="h-4 w-4 accent-r-accent" data-testid="apply-group" /> {tx(`Aplicar às ${group.length} repetidas`, `Apply to all ${group.length} repeats`)}{!sameSite(group.map((x) => x.f.domain)) && <span className="text-r-muted">· {tx("estão em sites diferentes", "they are on different sites")}</span>}</label>}
              {pending === "confirmed" && <p className="mt-2 text-[12px] text-r-muted">{tx("Confirmar significa que a imagem corresponde ao seu ativo. Não é uma declaração de violação.", "Confirming means the image matches your asset. It is not a statement of infringement.")}</p>}
              {pending === "confirmed" && blocked && <div className="mt-2" data-testid="confirm-blocked"><Note tone="warn">{tx("Evidência incompleta. Para confirmar cópia de imagem, associe a imagem original acima. Se o problema é outro (uso da marca, vendedor não autorizado), escolha esse motivo e o tipo de problema.", "Incomplete evidence. To confirm an image copy, link the original image above. If the problem is something else (brand use, unauthorized seller), choose that reason and problem type.")}</Note></div>}
              <div className="mt-3 flex gap-2"><button className={btn.primary} disabled={busy || (pending === "confirmed" && blocked)} onClick={save} data-testid="reason-save">{tx("Salvar decisão", "Save decision")}</button><button className={btn.ghost} onClick={() => setPending(null)}>{tx("Cancelar", "Cancel")}</button></div>
            </div>
          )}
          {pending === "takedown" && (
            <div data-testid="takedown-box">
              <p className="text-[13.5px] font-medium">{tx("Solicitar remoção?", "Request removal?")}</p>
              <p className="mt-1 text-[13px] text-r-muted">{tx("A Forma confere os direitos e as evidências antes de preparar o pedido à plataforma. Nada é enviado automaticamente, e a remoção depende da análise da plataforma.", "Forma checks the rights and the evidence before preparing the request to the platform. Nothing is sent automatically, and removal depends on the platform's review.")}</p>
              {!r.evidence.complete && <div className="mt-2"><Note tone="warn">{tx("Evidência incompleta: a equipe vai precisar das duas imagens antes de seguir.", "Incomplete evidence: the team will need both images before going on.")}</Note></div>}
              <label className="mt-2 flex items-start gap-2 text-[13px]"><input type="checkbox" checked={owns} onChange={(e) => setOwns(e.target.checked)} className="mt-0.5 h-4 w-4 accent-r-accent" data-testid="takedown-owns" /> {tx("Tenho autorização para solicitar a remoção em nome da marca e não reconheço este uso.", "I am authorized to request removal on behalf of the brand and I do not recognise this use.")}</label>
              <div className="mt-3 flex gap-2"><button className={btn.primary} disabled={a.busy || !owns} onClick={takedown} data-testid="takedown-go">{tx("Confirmar solicitação", "Confirm request")}</button><button className={btn.ghost} onClick={() => setPending(null)}>{tx("Cancelar", "Cancel")}</button></div>
            </div>
          )}
          {pending === "investigate" && (
            <div data-testid="investigate-box">
              <p className="text-[13.5px] font-medium">{tx("Adicionar à investigação", "Add to investigation")}</p>
              <select className={cx(field, "mt-2")} value={target} onChange={(e) => setTarget(e.target.value)} aria-label={tx("Caso", "Case")}>
                <option value="new">{tx("Abrir novo caso", "Open a new case")}</option>
                {openCases.map((c) => <option key={c.id} value={c.id}>{caseId(c.case_number)} · {c.title ?? ""}</option>)}
              </select>
              <div className="mt-3 flex gap-2"><button className={btn.primary} disabled={a.busy} onClick={investigate} data-testid="investigate-go">{tx("Continuar", "Continue")}</button><button className={btn.ghost} onClick={() => setPending(null)}>{tx("Cancelar", "Cancel")}</button></div>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
const Fact = ({ k, v, wide }: { k: string; v: string; wide?: boolean }) => <div className={cx("min-w-0", wide && "col-span-2")}><dt className="text-[11.5px] uppercase tracking-[0.08em] text-r-muted">{k}</dt><dd className="break-words">{v}</dd></div>;

/** Evidence is incomplete: says what is missing and lets the person link the original image from their catalog.
 *  Nothing is linked automatically here; the choice is recorded on the finding. */
function EvidenceBox({ r }: { r: Enriched }) {
  const s = useStore();
  const a = useAction();
  const [asset, setAsset] = useState(r.asset?.id ?? "");
  const [img, setImg] = useState("");
  const assets = s.assets.filter((x) => !x.archived_at && s.images.some((i) => i.asset_id === x.id));
  const images = s.images.filter((i) => i.asset_id === asset);
  const link = () => a.run(async () => {
    const chosen = s.images.find((i) => i.id === img);
    if (!chosen) return;
    await s.c.client.update("rights_candidates", r.f.id, { asset_id: chosen.asset_id, asset_image_id: chosen.id });
    await s.refresh();
  }, tx("Imagem original associada", "Original image linked"));
  return (
    <div className="rounded-xl border border-r-line bg-r-elev p-3" data-testid="evidence-box">
      <p className="flex items-center gap-2 text-[13.5px] font-medium"><Icon name="alert" size={16} className="text-r-warn" /> {tx("Evidência incompleta", "Incomplete evidence")}</p>
      <p className="mt-1 text-[13px] text-r-muted">{evidenceNote(r.evidence)} {tx("Sem as duas imagens não dá para afirmar que houve cópia.", "Without both images, a copy cannot be asserted.")}</p>
      {r.evidence.missing.includes("original") && canWrite(s.c) && (assets.length ? (
        <div className="mt-3 grid gap-2">
          <label className="text-[12.5px] text-r-muted">{tx("Associar imagem original do catálogo", "Link an original image from the catalog")}
            <select className={cx(field, "mt-1")} value={asset} onChange={(e) => { setAsset(e.target.value); setImg(""); }} data-testid="evidence-asset"><option value="">{tx("Escolha o produto", "Choose the product")}</option>{assets.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {asset && <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tx("Imagem", "Image")}>{images.map((i) => (
            <button key={i.id} type="button" role="radio" aria-checked={img === i.id} onClick={() => setImg(i.id)} className={cx("h-16 w-16 overflow-hidden rounded-lg border-2", img === i.id ? "border-r-accent" : "border-transparent")} data-testid="evidence-image"><Img load={assetImage(s.c, i)} k={i.id} className="h-full w-full" /></button>))}</div>}
          <div><button className={btn.line} disabled={!img || a.busy} onClick={link} data-testid="evidence-link">{tx("Associar esta imagem", "Link this image")}</button></div>
        </div>
      ) : <a className={cx(btn.line, "mt-3")} href={`${base(s.c.ws)}/ativos`}>{tx("Adicionar imagens ao catálogo", "Add images to the catalog")}</a>)}
      {(a.err || a.msg) && <div className="mt-2"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
    </div>
  );
}
