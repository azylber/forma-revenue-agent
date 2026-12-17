// Fila de revisão — list + side panel. Decisions are explicit (confirm, dismiss, authorized, investigate, later),
// each with a reason, recorded with who and when. Keyboard: J/K move · C confirm · D dismiss · A authorized ·
// I investigate · L later · X select. Bulk actions on the selection. Duplicates grouped by domain.
import { useEffect, useMemo, useRef, useState } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import {
  Badge, base, btn, canWrite, CLS, Empty, evidenceNote, ExtLink, field, FindingImg, Img, assetImage, SourceLinks, fmtDate, LEVEL, money, Note, PageHead, Panel, sourceLabel, STATUS, useAction, useEnriched, useStore,
  caseId, type Enriched, type Level,
} from "./rights-shared";
import { Compare, Layers, Timeline } from "./rights-compare";
import { ClipBox, PageBox, TypeBox } from "./rights-signals";
import { VT } from "./rights-shared";

type Decision = "confirmed" | "dismissed" | "authorized" | "later" | "new";
const REASONS: Record<"confirmed" | "dismissed" | "authorized", () => string[]> = {
  confirmed: () => [tx("Mesma imagem do catálogo", "Same image as the catalog"), tx("Produto idêntico ao original", "Identical product"), tx("Uso da marca", "Brand use"), tx("Outro", "Other")],
  dismissed: () => [tx("Não é meu produto", "Not my product"), tx("Imagem diferente", "Different image"), tx("Uso permitido (imprensa, avaliação, citação)", "Permitted use (press, review, quote)"), tx("Duplicado", "Duplicate"), tx("Página indisponível", "Page unavailable"), tx("Outro", "Other")],
  authorized: () => [tx("Revendedor autorizado", "Authorized reseller"), tx("Parceiro ou licenciado", "Partner or licensee"), tx("Canal próprio", "Own channel"), tx("Outro", "Other")],
};
const TABS: [string, () => string][] = [
  ["new", () => tx("Aguardando", "Awaiting")], ["later", () => tx("Depois", "Later")], ["confirmed", () => tx("Confirmados", "Confirmed")],
  ["investigating", () => tx("Em investigação", "Investigating")], ["authorized", () => tx("Autorizados", "Authorized")], ["dismissed", () => tx("Descartados", "Dismissed")], ["all", () => tx("Todos", "All")],
];
const isUuid = (x?: string) => Boolean(x && /^[0-9a-f-]{36}$/i.test(x));
/** A confirmation that claims the image itself was copied (as opposed to brand use or an unauthorized seller). */
export const IMAGE_REASONS = () => [tx("Mesma imagem do catálogo", "Same image as the catalog"), tx("Produto idêntico ao original", "Identical product")];
export function needsImages(r: Pick<Enriched, "vt" | "sug" | "f">, reason: string | null): boolean {
  const type = r.f.violation_type ?? r.vt ?? null;
  if (type === "copyright") return true;
  if (type && type !== "copyright") return false;
  return reason === null || IMAGE_REASONS().includes(reason);
}
const rank = (l: Level) => (l === "high" ? 3 : l === "medium" ? 2 : 1);

export function Review({ openId }: { openId?: string }) {
  const s = useStore();
  const rows = useEnriched();
  const opened = isUuid(openId) ? rows.find((r) => r.f.id === openId) : undefined;
  const [tab, setTab] = useState(opened?.f.status ?? "new");
  const [cls, setCls] = useState(openId === "exata" ? "exact" : "all");
  const [src, setSrc] = useState("all"); const [q, setQ] = useState(""); const [vt, setVt] = useState("all");
  const [group, setGroup] = useState(false); const [sort, setSort] = useState<"priority" | "date">("priority");
  const [cur, setCur] = useState<string | null>(opened?.f.id ?? null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [mobilePanel, setMobilePanel] = useState(Boolean(opened));
  // A link straight to one finding: wait for it before choosing a selection, so it is not replaced by the first row.
  const pendingOpen = useRef(isUuid(openId));
  const target = useRef<string | null>(null); // selection just requested by the link, not applied to state yet
  useEffect(() => { if (opened) { setTab(opened.f.status); setCur(opened.f.id); setMobilePanel(true); pendingOpen.current = false; target.current = opened.f.id; } else if (s.loaded) pendingOpen.current = false; }, [opened?.f.id, s.loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const dupes = useMemo(() => { const m = new Map<string, number>(); for (const r of rows) if (r.f.image_url) m.set(r.f.image_url, (m.get(r.f.image_url) ?? 0) + 1); return m; }, [rows]);
  const counts = useMemo(() => { const m: Record<string, number> = { all: rows.length }; for (const r of rows) m[r.f.status] = (m[r.f.status] ?? 0) + 1; return m; }, [rows]);
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const l = rows.filter((r) => (tab === "all" || r.f.status === tab) && (cls === "all" || r.cls === cls) && (src === "all" || r.f.source === src) && (vt === "all" || (r.vt ?? r.sug.type) === vt)
      && (!ql || [r.f.title, r.f.domain, r.f.url, r.f.seller].some((v) => v?.toLowerCase().includes(ql))));
    l.sort((x, y) => sort === "date" ? y.f.created_at.localeCompare(x.f.created_at) : rank(y.prio.level) - rank(x.prio.level) || y.f.created_at.localeCompare(x.f.created_at));
    if (group) l.sort((x, y) => (x.f.domain ?? "~").localeCompare(y.f.domain ?? "~"));
    return l;
  }, [rows, tab, cls, src, q, sort, group, vt]);
  // The panel only ever shows a finding that is in the filtered list: actions apply to what is on screen.
  const current = list.find((r) => r.f.id === cur) ?? null;
  const idx = list.findIndex((r) => r.f.id === cur);
  const visible = useMemo(() => new Set(list.map((r) => r.f.id)), [list]);
  useEffect(() => {
    if (!s.loaded || pendingOpen.current) return;
    if (target.current) { if (target.current !== cur) return; target.current = null; }
    if (cur && visible.has(cur)) return;
    // Filter or tab changed and the selection is gone: take the first valid result, or clear the panel.
    setCur(list[0]?.f.id ?? null);
    setMobilePanel(false);
  }, [visible, cur, s.loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSel((p) => { const n = new Set([...p].filter((id) => visible.has(id))); return n.size === p.size ? p : n; }); }, [visible]);
  const move = (d: number) => { const n = list[Math.min(list.length - 1, Math.max(0, (idx < 0 ? -1 : idx) + d))]; if (n) { setCur(n.f.id); document.getElementById(`row-${n.f.id}`)?.scrollIntoView({ block: "nearest" }); } };
  const a = useAction();
  const decide = (all: string[], status: Decision, reason: string | null) => a.run(async () => {
    const ids = all.filter((id) => visible.has(id)); // never touch a finding that is not in the list on screen
    if (!ids.length) return;
    // Confirming says "this is my image". Without both images to compare, that cannot be confirmed.
    if (status === "confirmed") {
      const weak = ids.filter((id) => { const r = list.find((x) => x.f.id === id); return r && !r.evidence.complete && needsImages(r, reason); });
      if (weak.length) throw new Error(tx(weak.length === 1 ? "Evidência incompleta: associe a imagem original antes de confirmar cópia de imagem." : `${weak.length} itens sem evidência completa: associe a imagem original antes de confirmar cópia de imagem.`, weak.length === 1 ? "Incomplete evidence: link the original image before confirming an image copy." : `${weak.length} items lack complete evidence: link the original image before confirming an image copy.`));
    }
    await s.c.client.updateIn("rights_candidates", ids, { status, review_reason: reason });
    setSel(new Set());
    if (ids.length === 1 && ids[0] === cur && tab !== "all") { const nxt = list[idx + 1] ?? list[idx - 1]; setCur(nxt && nxt.f.id !== cur ? nxt.f.id : null); }
    await s.refresh();
  }, all.length > 1 ? tx(`${all.length} itens atualizados`, `${all.length} items updated`) : undefined);
  const [quick, setQuick] = useState<Decision | "investigate" | null>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(t.tagName) || t.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (e.key === "Escape") { setMobilePanel(false); return; }
      if (key === "j" || e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (key === "k" || e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (!current || !canWrite(s.c)) return;
      else if (key === "x") setSel((p) => { const n = new Set(p); if (n.has(current.f.id)) n.delete(current.f.id); else n.add(current.f.id); return n; });
      else if (key === "c") setQuick("confirmed"); else if (key === "d") setQuick("dismissed"); else if (key === "a") setQuick("authorized");
      else if (key === "i") setQuick("investigate"); else if (key === "l") decide([current.f.id], "later", null);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });
  let lastDomain: string | null | undefined;
  return (
    <div className="mx-auto max-w-[1400px]" data-testid="review">
      <PageHead eyebrow={tx("Triagem", "Triage")} title={tx("Fila de revisão", "Review queue")} sub={tx("Decida o que cada resultado é. Nada é enviado ou denunciado automaticamente.", "Decide what each result is. Nothing is sent or reported automatically.")} />
      <div className="scroll-thin mt-5 flex gap-1 overflow-x-auto pb-1" role="tablist">
        {TABS.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setSel(new Set()); }} data-testid={`tab-${k}`}
            className={cx("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13.5px]", tab === k ? "bg-r-accent font-semibold text-[#0B0C10]" : "border border-r-line text-r-muted hover:text-r-text")}>
            {l()}<span className={cx("text-[12px]", tab === k ? "text-[#0B0C10]/70" : "text-r-muted/70")}>{counts[k] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[180px] flex-1"><span className="sr-only">{tx("Buscar", "Search")}</span><Icon name="search" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-r-muted" />
          <input className={cx(field, "h-9 pl-9")} placeholder={tx("Domínio, título, vendedor…", "Domain, title, seller…")} value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <select className="h-9 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]" value={cls} onChange={(e) => setCls(e.target.value)} aria-label={tx("Tipo de correspondência", "Match type")} data-testid="filter-class">
          <option value="all">{tx("Todos os tipos", "All types")}</option>{(Object.keys(CLS) as (keyof typeof CLS)[]).map((k) => <option key={k} value={k}>{CLS[k].label()}</option>)}</select>
        <select className="h-9 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]" value={src} onChange={(e) => setSrc(e.target.value)} aria-label={tx("Fonte", "Source")}>
          <option value="all">{tx("Todas as fontes", "All sources")}</option>{["google_vision", "mercadolivre", "apify", "manual_link", "manual_upload"].map((k) => <option key={k} value={k}>{sourceLabel(k)}</option>)}</select>
        <select className="h-9 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]" value={vt} onChange={(e) => setVt(e.target.value)} aria-label={tx("Tipo de problema", "Problem type")} data-testid="filter-type">
          <option value="all">{tx("Todos os problemas", "All problem types")}</option>{Object.keys(VT).map((k) => <option key={k} value={k}>{VT[k].short()}</option>)}</select>
        <select className="h-9 rounded-xl border border-r-line bg-r-bg px-2 text-[13px]" value={sort} onChange={(e) => setSort(e.target.value as "priority" | "date")} aria-label={tx("Ordenar", "Sort")}>
          <option value="priority">{tx("Prioridade", "Priority")}</option><option value="date">{tx("Mais recentes", "Newest")}</option></select>
        <label className="inline-flex h-9 items-center gap-2 text-[13px] text-r-muted"><input type="checkbox" checked={group} onChange={(e) => setGroup(e.target.checked)} className="accent-[#C3C9FF]" /> {tx("Agrupar por domínio", "Group by domain")}</label>
      </div>
      {sel.size > 0 && canWrite(s.c) && <BulkBar ids={[...sel]} busy={a.busy} onDecide={decide} onClear={() => setSel(new Set())} />}
      {(a.err || a.msg) && <div className="mt-3"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(420px,0.9fr)]">
        <Panel className="min-w-0 overflow-hidden">
          {!s.loaded ? <p className="p-6 text-r-muted">{tx("Carregando…", "Loading…")}</p> : !list.length ? (
            <Empty icon="inbox" title={tab === "new" ? tx("Fila vazia", "Queue is empty") : tx("Nada nesta lista", "Nothing in this list")} action={tab === "new" ? <a className={btn.line} href={`${base(s.c.ws)}/descobrir`}>{tx("Fazer uma varredura", "Run a scan")}</a> : undefined}>
              {tab === "new" ? tx("Quando uma varredura encontrar algo, aparece aqui para você decidir.", "When a scan finds something, it shows up here for you to decide.") : undefined}</Empty>
          ) : (
            <ul className="scroll-thin max-h-[calc(100dvh-280px)] divide-y divide-r-line overflow-y-auto" role="listbox" aria-label={tx("Resultados", "Results")} data-testid="queue">
              {list.map((r) => {
                const head = group && r.f.domain !== lastDomain ? (lastDomain = r.f.domain, true) : false;
                const n = list.filter((x) => x.f.domain === r.f.domain).length;
                return [
                  head && <li key={`h-${r.f.domain}`} className="bg-r-bg/70 px-4 py-1.5 text-[12px] font-medium text-r-muted">{r.f.domain ?? tx("Sem domínio", "No domain")} · {n}</li>,
                  <li key={r.f.id} id={`row-${r.f.id}`} role="option" aria-selected={cur === r.f.id}
                    className={cx("flex items-center gap-3 px-3 py-2.5 sm:px-4", cur === r.f.id ? "bg-r-elev" : "hover:bg-r-elev/40")}>
                    {canWrite(s.c) && <input type="checkbox" checked={sel.has(r.f.id)} onChange={() => setSel((p) => { const x = new Set(p); if (x.has(r.f.id)) x.delete(r.f.id); else x.add(r.f.id); return x; })} aria-label={tx("Selecionar", "Select")} className="h-4 w-4 shrink-0 accent-[#C3C9FF]" />}
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => { setCur(r.f.id); setMobilePanel(true); }} data-testid="queue-row">
                      <FindingImg f={r.f} className="h-14 w-14 shrink-0 rounded-lg" />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate text-[14px] font-medium">{r.f.title || r.f.domain || r.f.url || tx("Sem título", "Untitled")}</b>
                        <span className="block truncate text-[12.5px] text-r-muted">{[r.f.domain, sourceLabel(r.f.source), fmtDate(r.f.created_at)].filter(Boolean).join(" · ")}</span>
                        <span className="mt-1 flex flex-wrap gap-1"><Badge tone={CLS[r.cls].tone}>{CLS[r.cls].label()}</Badge>
                          {!r.evidence.complete && <Badge tone="muted" title={evidenceNote(r.evidence)}>{tx("Evidência incompleta", "Incomplete evidence")}</Badge>}
                          {r.vt ? <Badge tone={VT[r.vt].tone}>{VT[r.vt].short()}</Badge> : r.sug.type !== "unclear" && <Badge tone="muted" title={tx("Sugestão automática", "Automatic suggestion")}>{VT[r.sug.type].short()}?</Badge>}
                          {tab === "all" && <Badge tone={STATUS[r.f.status]?.tone}>{STATUS[r.f.status]?.label()}</Badge>}
                          {r.f.image_url && (dupes.get(r.f.image_url) ?? 0) > 1 && <Badge tone="muted" title={tx("A mesma imagem aparece em outros resultados", "The same image appears in other results")}>{tx("Duplicada", "Duplicate")} ×{dupes.get(r.f.image_url)}</Badge>}</span>
                      </span>
                      <Badge tone={LEVEL[r.prio.level].tone} title={r.prio.reasons.join(" · ")}>{LEVEL[r.prio.level].label()}</Badge>
                    </button>
                  </li>,
                ];
              })}
            </ul>
          )}
        </Panel>
        <div className={cx("min-w-0", mobilePanel && current ? "fixed inset-0 z-50 overflow-y-auto bg-r-bg p-3 xl:static xl:z-auto xl:bg-transparent xl:p-0" : "hidden xl:block")}>
          {current ? <Detail key={current.f.id} r={current} quick={quick} clearQuick={() => setQuick(null)} onDecide={decide} busy={a.busy} onClose={() => setMobilePanel(false)} />
            : <Panel className="sticky top-6"><Empty icon="eye" title={tx("Selecione um resultado", "Select a result")}>{tx("Atalhos: J/K para navegar, C confirmar, D descartar, A autorizado, I investigar, L depois, X selecionar.", "Shortcuts: J/K to move, C confirm, D dismiss, A authorized, I investigate, L later, X select.")}</Empty></Panel>}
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
      <b className="text-[13.5px]">{ids.length} {tx("selecionados", "selected")}</b>
      <select className="h-9 rounded-lg border border-r-line bg-r-bg px-2 text-[13px]" value={kind} onChange={(e) => { const k = e.target.value as typeof kind; setKind(k); setReason(REASONS[k]()[0]); }} aria-label={tx("Decisão", "Decision")}>
        <option value="dismissed">{tx("Descartar", "Dismiss")}</option><option value="confirmed">{tx("Confirmar correspondência", "Confirm match")}</option><option value="authorized">{tx("Marcar como autorizado", "Mark as authorized")}</option></select>
      <select className="h-9 max-w-[220px] rounded-lg border border-r-line bg-r-bg px-2 text-[13px]" value={reason} onChange={(e) => setReason(e.target.value)} aria-label={tx("Motivo", "Reason")}>{REASONS[kind]().map((x) => <option key={x}>{x}</option>)}</select>
      <button className={btn.primary} disabled={busy} onClick={() => onDecide(ids, kind, reason)} data-testid="bulk-apply">{tx("Aplicar", "Apply")}</button>
      <button className={btn.ghost} disabled={busy} onClick={() => onDecide(ids, "later", null)}>{tx("Revisar depois", "Review later")}</button>
      <button className={cx(btn.ghost, "ml-auto")} onClick={onClear}>{tx("Limpar", "Clear")}</button>
    </div>
  );
}

function Detail({ r, quick, clearQuick, onDecide, busy, onClose }: { r: Enriched; quick: Decision | "investigate" | null; clearQuick: () => void; onDecide: (ids: string[], s: Decision, reason: string | null) => void; busy: boolean; onClose: () => void }) {
  const s = useStore();
  const f = r.f;
  const [pending, setPending] = useState<"confirmed" | "dismissed" | "authorized" | "investigate" | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const a = useAction();
  useEffect(() => { if (quick && quick !== "later" && quick !== "new") { open(quick as never); clearQuick(); } }, [quick]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ptype, setPtype] = useState<string>(f.violation_type ?? (r.sug.type !== "unclear" ? r.sug.type : ""));
  const open = (k: "confirmed" | "dismissed" | "authorized" | "investigate") => { setPending(k); setReason(k === "investigate" ? "" : REASONS[k]()[0]); setNote(""); };
  const existing = s.cases.find((c) => c.candidate_id === f.id || c.id === f.investigation_id);
  const openCases = s.cases.filter((c) => c.status !== "closed" && c.id !== existing?.id);
  const [target, setTarget] = useState("new");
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
  const blocked = !r.evidence.complete && (ptype === "copyright" || (!ptype && IMAGE_REASONS().includes(reason)));
  return (
    <Panel className="xl:sticky xl:top-6" data-testid="detail">
      <div className="flex items-start gap-2 border-b border-r-line p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1.5"><Badge tone={STATUS[f.status]?.tone}>{STATUS[f.status]?.label() ?? f.status}</Badge><Badge tone={LEVEL[r.prio.level].tone}>{tx("Prioridade", "Priority")} {LEVEL[r.prio.level].label().toLowerCase()}</Badge></div>
          <h2 className="mt-2 break-words text-[16px] font-semibold leading-snug">{f.title || f.domain || tx("Sem título", "Untitled")}</h2>
          <SourceLinks f={f} className="mt-0.5 max-w-full" />
        </div>
        <button className={cx(btn.ghost, "xl:hidden")} onClick={onClose} aria-label={tx("Fechar", "Close")}><Icon name="x" size={18} /></button>
      </div>
      <div className="scroll-thin grid grid-cols-1 gap-5 p-4 xl:max-h-[calc(100dvh-200px)] xl:overflow-y-auto">
        <Compare r={r} compact />
        {!r.evidence.complete && <EvidenceBox r={r} />}
        {r.evidence.complete && r.evidence.originalFrom !== "finding" && <p className="text-[12px] text-r-muted" data-testid="evidence-source">{r.evidence.originalFrom === "scan" ? tx("Imagem original: a que foi usada na varredura que encontrou este resultado.", "Original image: the one used in the scan that found this result.") : tx("Imagem original: a mais parecida do seu catálogo, pela impressão digital da imagem.", "Original image: the closest one in your catalog, by image fingerprint.")}</p>}
        <TypeBox r={r} />
        {canWrite(s.c) && !pending && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-testid="actions">
            <button className={btn.danger} disabled={busy} onClick={() => open("confirmed")} data-testid="act-confirm"><Icon name="checkCircle" size={16} /> {tx("Confirmar", "Confirm")}</button>
            <button className={btn.line} disabled={busy} onClick={() => open("dismissed")} data-testid="act-dismiss"><Icon name="x" size={16} /> {tx("Descartar", "Dismiss")}</button>
            <button className={btn.line} disabled={busy} onClick={() => open("authorized")} data-testid="act-authorized"><Icon name="shield" size={16} /> {tx("Autorizado", "Authorized")}</button>
            <button className={btn.primary} disabled={busy} onClick={() => existing ? (location.hash = `${base(s.c.ws)}/casos/${existing.id}`) : open("investigate")} data-testid="act-investigate"><Icon name="folder" size={16} /> {existing ? caseId(existing.case_number) : tx("Investigar", "Investigate")}</button>
            <button className={btn.ghost} disabled={busy} onClick={() => onDecide([f.id], "later", null)} data-testid="act-later"><Icon name="clock" size={16} /> {tx("Depois", "Later")}</button>
            {f.status !== "new" && f.status !== "investigating" && <button className={btn.ghost} disabled={busy} onClick={() => onDecide([f.id], "new", null)}>{tx("Reabrir", "Reopen")}</button>}
          </div>
        )}
        {pending && pending !== "investigate" && (
          <div className="rounded-xl border border-r-accent/40 bg-r-elev p-3" data-testid="reason-box">
            <p className="text-[13.5px] font-medium">{pending === "confirmed" ? tx("Confirmar correspondência", "Confirm match") : pending === "dismissed" ? tx("Descartar resultado", "Dismiss result") : tx("Marcar como autorizado", "Mark as authorized")}</p>
            <select className={cx(field, "mt-2")} value={reason} onChange={(e) => setReason(e.target.value)} aria-label={tx("Motivo", "Reason")} data-testid="reason">{REASONS[pending]().map((x) => <option key={x}>{x}</option>)}</select>
            {reason === tx("Outro", "Other") && <input className={cx(field, "mt-2")} placeholder={tx("Descreva o motivo", "Describe the reason")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 480))} />}
            {pending === "confirmed" && <label className="mt-2 block text-[12.5px] text-r-muted">{tx("Tipo de problema", "Problem type")}
              <select className={cx(field, "mt-1")} value={ptype} onChange={(e) => setPtype(e.target.value)} data-testid="confirm-type">
                <option value="">{tx("Definir depois", "Decide later")}</option>
                {(["copyright", "counterfeit", "copycat", "impersonation", "unauthorized_seller"] as const).map((k) => <option key={k} value={k}>{VT[k].label()}</option>)}</select></label>}
            {pending === "confirmed" && <p className="mt-2 text-[12px] text-r-muted">{tx("Confirmar significa que a imagem corresponde ao seu ativo. Não é uma declaração de violação.", "Confirming means the image matches your asset. It is not a statement of infringement.")}</p>}
            {pending === "confirmed" && blocked && <div className="mt-2" data-testid="confirm-blocked"><Note tone="warn">{tx("Evidência incompleta. Para confirmar cópia de imagem, associe a imagem original abaixo. Se o problema é outro (uso da marca, vendedor não autorizado), escolha esse motivo e o tipo de problema.", "Incomplete evidence. To confirm an image copy, link the original image below. If the problem is something else (brand use, unauthorized seller), choose that reason and problem type.")}</Note></div>}
            <div className="mt-3 flex gap-2"><button className={btn.primary} disabled={busy || (pending === "confirmed" && blocked)} onClick={async () => { if (pending === "confirmed" && ptype !== (f.violation_type ?? "")) await s.c.client.update("rights_candidates", f.id, { violation_type: ptype || null }).catch(() => undefined); onDecide([f.id], pending, finalReason); setPending(null); }} data-testid="reason-save">{tx("Salvar decisão", "Save decision")}</button><button className={btn.ghost} onClick={() => setPending(null)}>{tx("Cancelar", "Cancel")}</button></div>
          </div>
        )}
        {pending === "investigate" && (
          <div className="rounded-xl border border-r-accent/40 bg-r-elev p-3" data-testid="investigate-box">
            <p className="text-[13.5px] font-medium">{tx("Adicionar à investigação", "Add to investigation")}</p>
            <select className={cx(field, "mt-2")} value={target} onChange={(e) => setTarget(e.target.value)} aria-label={tx("Caso", "Case")}>
              <option value="new">{tx("Abrir novo caso", "Open a new case")}</option>
              {openCases.map((c) => <option key={c.id} value={c.id}>{caseId(c.case_number)} · {c.title ?? ""}</option>)}
            </select>
            <div className="mt-3 flex gap-2"><button className={btn.primary} disabled={a.busy} onClick={investigate} data-testid="investigate-go">{tx("Continuar", "Continue")}</button><button className={btn.ghost} onClick={() => setPending(null)}>{tx("Cancelar", "Cancel")}</button></div>
          </div>
        )}
        {(a.err || a.msg) && <Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note>}
        <Layers r={r} />
        <PageBox r={r} />
        <ClipBox r={r} />
        {s.c.providers.googleVision && canWrite(s.c) && (f.image_url || f.storage_path) && (
          <button className={btn.line} disabled={a.busy} onClick={logo} data-testid="logo-check"><Icon name="tag" size={16} /> {f.logo ? tx("Verificar logotipos novamente", "Check logos again") : tx("Verificar logotipos nesta imagem", "Check logos in this image")} <small className="text-r-muted">· 1 {tx("requisição", "request")}</small></button>
        )}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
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
        <div><h3 className="mb-2 text-[12px] uppercase tracking-[0.1em] text-r-muted">{tx("Histórico", "History")}</h3><Timeline filter={`candidate_id=eq.${f.id}`} refreshKey={`${f.status}${f.review_reason}${f.logo?.checked_at}`} /></div>
      </div>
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
      <p className="flex items-center gap-2 text-[13.5px] font-medium"><Icon name="alert" size={16} className="text-[#ECC77F]" /> {tx("Evidência incompleta", "Incomplete evidence")}</p>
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
