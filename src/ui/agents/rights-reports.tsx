// Reports, scan settings, authorized list, repeat offenders, enforcement summary and detection analytics.
// Every number is computed from the workspace's own records. Verified facts and assumptions are labelled apart.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { Badge, base, btn, canWrite, caseId, Empty, ENF, field, fmtDate, money, Note, PageHead, Panel, useAction, useEnriched, useStore, VT, type Settings } from "./rights-shared";

const DONE = ["confirmed", "investigating"];
const priceOf = (f: { price: number | null; page_meta: { price?: number } | null }) => f.price ?? f.page_meta?.price ?? null;

// ───────────── reports ─────────────
export function Reports() {
  const s = useStore(); const rows = useEnriched();
  const [period, setPeriod] = useState<"month" | "30" | "all">("month");
  const since = useMemo(() => { const d = new Date(); if (period === "all") return ""; if (period === "30") return new Date(Date.now() - 30 * 864e5).toISOString(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString(); }, [period]);
  const inP = (iso: string | null) => !!iso && iso >= since;
  const detected = rows.filter((r) => inP(r.f.created_at));
  const confirmed = rows.filter((r) => DONE.includes(r.f.status) && inP(r.f.reviewed_at ?? r.f.created_at));
  const filed = s.cases.filter((c) => inP(c.filed_at));
  const removed = s.cases.filter((c) => c.enforcement_status === "removed" && inP(c.resolved_at));
  const removedVerified = removed.filter((c) => c.removal_check?.result === "gone");
  const byType = Object.keys(VT).filter((k) => k !== "unclear").map((k) => [k, confirmed.filter((r) => r.vt === k).length] as const);
  const untyped = confirmed.filter((r) => !r.vt).length;
  const exposure = confirmed.filter((r) => r.vt === "counterfeit" || r.vt === "unauthorized_seller");
  const priced = exposure.filter((r) => priceOf(r.f) != null);
  const listedBrl = priced.filter((r) => (r.f.currency ?? r.f.page_meta?.currency ?? "BRL") === "BRL").reduce((n, r) => n + (priceOf(r.f) ?? 0), 0);
  const runs = s.runs.filter((r) => inP(r.started_at));
  const csv = () => {
    const head = ["id", "status", "violation_type", "suggested_type", "source", "url", "domain", "seller", "price", "currency", "found_at", "reviewed_at", "case"];
    const lines = confirmed.map((r) => [r.f.id, r.f.status, r.vt ?? "", r.sug.type, r.f.source, r.f.url ?? "", r.f.domain ?? "", r.f.seller ?? r.f.page_meta?.seller ?? "", priceOf(r.f) ?? "", r.f.currency ?? "", r.f.created_at, r.f.reviewed_at ?? "", s.cases.find((c) => c.id === r.f.investigation_id)?.case_number ?? ""]);
    const body = [head, ...lines].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const u = URL.createObjectURL(new Blob([body], { type: "text/csv;charset=utf-8" })); const a = document.createElement("a"); a.href = u; a.download = `forma-rights-${period}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
  };
  const K = ({ v, l, sub }: { v: string | number; l: string; sub?: string }) => <Panel className="p-5"><b className="block text-[30px] font-medium leading-none tracking-[-0.03em]">{s.loaded ? v : "—"}</b><span className="mt-1.5 block text-[13px] text-r-muted">{l}</span>{sub && <span className="mt-1 block text-[11.5px] text-r-muted/80">{sub}</span>}</Panel>;
  return (
    <div className="mx-auto max-w-6xl" data-testid="reports">
      <PageHead eyebrow={tx("Análise", "Analysis")} title={tx("Relatórios", "Reports")} sub={tx("Tudo aqui vem dos seus registros. Fatos verificados e estimativas aparecem separados.", "Everything here comes from your records. Verified facts and estimates are shown apart.")}
        action={<><div role="group" className="inline-flex rounded-xl border border-r-line bg-r-bg p-0.5">{([["month", tx("Este mês", "This month")], ["30", tx("30 dias", "30 days")], ["all", tx("Tudo", "All")]] as const).map(([k, l]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)} className={cx("h-8 rounded-[10px] px-3 text-[13px]", period === k ? "bg-r-elev font-medium" : "text-r-muted")}>{l}</button>)}</div>
          <button className={btn.line} onClick={csv} disabled={!confirmed.length} data-testid="export-csv"><Icon name="download" size={16} /> CSV</button></>} />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <K v={detected.length} l={tx("ocorrências detectadas", "findings detected")} />
        <K v={confirmed.length} l={tx("violações confirmadas por uma pessoa", "violations confirmed by a person")} />
        <K v={filed.length} l={tx("notificações enviadas à plataforma", "notices filed with platforms")} />
        <K v={removed.length} l={tx("remoções registradas", "removals recorded")} sub={tx(`${removedVerified.length} confirmadas pelo servidor (página fora do ar)`, `${removedVerified.length} confirmed by the server (page gone)`)} />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel className="p-5"><h2 className="serif text-[18px]">{tx("Violações confirmadas por tipo", "Confirmed violations by type")}</h2>
          <dl className="mt-3 grid grid-cols-1 gap-1.5 text-[13.5px]">{byType.map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-r-line/60 pb-1.5"><dt className="text-r-muted">{VT[k].label()}</dt><dd className="font-medium">{v}</dd></div>)}
            <div className="flex justify-between gap-3 pb-1.5"><dt className="text-r-muted">{tx("Tipo ainda não definido", "Type not set yet")}</dt><dd className="font-medium">{untyped}</dd></div></dl></Panel>
        <Panel className="p-5" data-testid="exposure"><h2 className="serif text-[18px]">{tx("Exposição financeira estimada", "Estimated financial exposure")}</h2>
          <p className="mt-2 text-[13.5px]"><Badge tone="warn">{tx("Estimativa", "Estimate")}</Badge></p>
          {priced.length ? <p className="mt-2 text-[26px] font-medium tracking-[-0.02em]">{money(listedBrl, "BRL")}</p> : <p className="mt-2 text-[14px] text-r-muted">{tx("Sem dados de preço nas violações confirmadas do período.", "No price data on confirmed violations in this period.")}</p>}
          <p className="mt-2 text-[12.5px] leading-relaxed text-r-muted">{tx(`Soma dos preços anunciados em ${priced.length} de ${exposure.length} anúncios confirmados como possível falsificação ou vendedor não autorizado. Premissa: 1 unidade por anúncio. Não é receita perdida nem vendas comprovadas; serve só para dimensionar.`, `Sum of listed prices on ${priced.length} of ${exposure.length} listings confirmed as possible counterfeit or unauthorized seller. Assumption: 1 unit per listing. It is not lost revenue or proven sales; it only gives a sense of scale.`)}</p></Panel>
      </div>
      <Panel className="mt-4 p-5"><h2 className="serif text-[18px]">{tx("Varreduras e custo", "Scans and cost")}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-[13.5px] sm:grid-cols-4">
          <div><dt className="text-r-muted">{tx("Varreduras", "Scans")}</dt><dd className="text-[20px] font-medium">{runs.length}</dd></div>
          <div><dt className="text-r-muted">{tx("Do cache (sem custo)", "From cache (free)")}</dt><dd className="text-[20px] font-medium">{runs.filter((r) => r.cached).length}</dd></div>
          <div><dt className="text-r-muted">{tx("Com falha", "Failed")}</dt><dd className="text-[20px] font-medium">{runs.filter((r) => r.status === "error").length}</dd></div>
          <div><dt className="text-r-muted">{tx("Custo (US$)", "Cost (US$)")}</dt><dd className="text-[20px] font-medium">{runs.reduce((n, r) => n + Number(r.cost_usd ?? 0), 0).toFixed(2)}</dd></div>
        </dl>
        {runs.some((r) => r.status === "error") && <ul className="mt-3 grid gap-1 text-[12.5px] text-[#f0a38e]">{runs.filter((r) => r.status === "error").slice(0, 5).map((r) => <li key={r.id}>{fmtDate(r.started_at, true)} · {r.provider} · {r.error}</li>)}</ul>}
      </Panel>
      <div className="mt-4"><ProviderStats /></div>
    </div>
  );
}

// ───────────── analytics per provider ─────────────
interface PStat { provider: string; findings: number; unique_findings: number; overlap: number; confirmed: number; dismissed: number; decided: number; precision_pct: number | null; cost_usd: number; cost_per_confirmed: number | null }
export function ProviderStats() {
  const s = useStore(); const [rows, setRows] = useState<PStat[] | null>(null);
  useEffect(() => { s.c.client.rpc<PStat[]>("rights_provider_stats", { p_ws: s.c.ws }).then(setRows).catch(() => setRows([])); }, [s.c, s.findings.length]);
  return (
    <Panel className="overflow-x-auto p-5" data-testid="provider-stats">
      <h2 className="serif text-[18px]">{tx("Qualidade da detecção por fonte", "Detection quality by source")}</h2>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("Precisão = confirmadas ÷ (confirmadas + descartadas + autorizadas), só entre as já decididas. Exclusivas = endereços que só essa fonte encontrou.", "Precision = confirmed ÷ (confirmed + dismissed + authorized), only among decided ones. Unique = addresses only this source found.")}</p>
      {!rows ? <p className="mt-3 text-r-muted">…</p> : !rows.length ? <p className="mt-3 text-[13.5px] text-r-muted">{tx("Sem dados ainda.", "No data yet.")}</p> : (
        <table className="mt-3 w-full min-w-[640px] text-left text-[13px]">
          <thead className="text-[11.5px] uppercase tracking-[0.08em] text-r-muted"><tr>{[tx("Fonte", "Source"), tx("Ocorrências", "Findings"), tx("Exclusivas", "Unique"), tx("Em comum", "Overlap"), tx("Decididas", "Decided"), tx("Precisão", "Precision"), tx("Custo", "Cost"), tx("Custo por confirmada", "Cost per confirmed")].map((h) => <th key={h} className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-r-line">{rows.map((r) => <tr key={r.provider}><td className="py-2 pr-3 font-medium">{r.provider}</td><td className="pr-3">{r.findings}</td><td className="pr-3">{r.unique_findings}</td><td className="pr-3">{r.overlap}</td><td className="pr-3">{r.decided}</td>
            <td className="pr-3">{r.precision_pct == null ? "—" : `${r.precision_pct}%`}</td><td className="pr-3">US$ {Number(r.cost_usd).toFixed(2)}</td><td className="pr-3">{r.cost_per_confirmed == null ? "—" : `US$ ${Number(r.cost_per_confirmed).toFixed(3)}`}</td></tr>)}</tbody>
        </table>
      )}
    </Panel>
  );
}

// ───────────── repeat offenders & authorized list ─────────────
export function RepeatOffenders() {
  const rows = useEnriched(); const s = useStore();
  const list = useMemo(() => {
    const m = new Map<string, { key: string; kind: "domain" | "seller"; n: number; cases: number; last: string }>();
    for (const r of rows) {
      if (!DONE.includes(r.f.status)) continue;
      for (const [kind, key] of [["domain", r.f.domain], ["seller", r.f.seller ?? r.f.page_meta?.seller]] as const) {
        if (!key) continue; const k = `${kind}:${key.toLowerCase()}`;
        const x = m.get(k) ?? { key, kind, n: 0, cases: 0, last: r.f.created_at };
        x.n++; if (r.f.investigation_id) x.cases++; if (r.f.created_at > x.last) x.last = r.f.created_at; m.set(k, x);
      }
    }
    return [...m.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 20);
  }, [rows]);
  return (
    <Panel className="p-5" data-testid="repeat-offenders">
      <h2 className="serif text-[18px]">{tx("Reincidentes", "Repeat offenders")}</h2>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("Domínios e vendedores com 2 ou mais violações confirmadas. Os produtos ligados a eles sobem de prioridade nas varreduras.", "Domains and sellers with 2 or more confirmed violations. Products linked to them move up in scan priority.")}</p>
      {!list.length ? <p className="mt-3 text-[13.5px] text-r-muted">{s.loaded ? tx("Nenhum reincidente até agora.", "No repeat offenders so far.") : "…"}</p> : (
        <ul className="mt-3 divide-y divide-r-line text-[13.5px]">{list.map((x) => <li key={x.kind + x.key} className="flex flex-wrap items-center gap-2 py-2"><Badge tone="muted">{x.kind === "domain" ? tx("Domínio", "Domain") : tx("Vendedor", "Seller")}</Badge><b className="min-w-0 flex-1 truncate font-medium">{x.key}</b><span>{x.n} {tx("confirmadas", "confirmed")}</span><span className="text-r-muted">{x.cases} {tx("em casos", "in cases")} · {fmtDate(x.last)}</span></li>)}</ul>
      )}
    </Panel>
  );
}

export function AuthorizedList() {
  const s = useStore(); const a = useAction(); const w = canWrite(s.c);
  const [kind, setKind] = useState<"domain" | "seller">("domain"); const [value, setValue] = useState(""); const [note, setNote] = useState("");
  const add = () => a.run(async () => { await s.c.client.insert("rights_authorized", { kind, value: value.trim(), note: note.trim() || null }); setValue(""); setNote(""); await s.refresh(); }, tx("Adicionado. Novas ocorrências desse vendedor/domínio entram como autorizadas.", "Added. New findings from this seller/domain come in as authorized."));
  return (
    <Panel className="p-5" data-testid="authorized">
      <h2 className="serif text-[18px]">{tx("Vendedores e domínios autorizados", "Authorized sellers and domains")}</h2>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("Revendedores, parceiros e seus próprios canais. Ocorrências deles são marcadas como autorizadas automaticamente (dá para reabrir).", "Resellers, partners and your own channels. Their findings are marked authorized automatically (you can reopen them).")}</p>
      {w && <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[120px_minmax(0,1fr)]">
        <select className={field} value={kind} onChange={(e) => setKind(e.target.value as "domain" | "seller")} aria-label={tx("Tipo", "Kind")}><option value="domain">{tx("Domínio", "Domain")}</option><option value="seller">{tx("Vendedor", "Seller")}</option></select>
        <input className={field} placeholder={kind === "domain" ? "revendedor.com.br" : tx("nome do vendedor no marketplace", "seller name on the marketplace")} value={value} onChange={(e) => setValue(e.target.value)} data-testid="auth-value" />
        <input className={cx(field, "sm:col-span-2")} placeholder={tx("Observação (opcional)", "Note (optional)")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} />
        <button className={cx(btn.primary, "sm:col-span-2 sm:justify-self-start")} disabled={a.busy || value.trim().length < 2} onClick={add} data-testid="auth-add"><Icon name="plus" size={16} /> {tx("Adicionar", "Add")}</button>
      </div>}
      {(a.err || a.msg) && <div className="mt-2"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      <ul className="mt-3 divide-y divide-r-line text-[13.5px]">
        {s.authorized.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 py-2"><Badge tone="good">{x.kind === "domain" ? tx("Domínio", "Domain") : tx("Vendedor", "Seller")}</Badge><b className="min-w-0 flex-1 truncate font-medium">{x.value}</b>{x.note && <span className="text-r-muted">{x.note}</span>}
          {w && <button className={btn.ghost} onClick={() => a.run(async () => { await s.c.client.remove("rights_authorized", x.id); await s.refresh(); })} aria-label={tx("Remover", "Remove")}><Icon name="trash" size={15} /></button>}</li>)}
        {!s.authorized.length && <li className="py-2 text-r-muted">{tx("Nenhum ainda.", "None yet.")}</li>}
      </ul>
    </Panel>
  );
}

export function EnforcementSummary() {
  const s = useStore();
  const groups = Object.keys(ENF).map((k) => [k, s.cases.filter((c) => c.enforcement_status === k)] as const).filter(([, l]) => l.length);
  return (
    <Panel className="p-5" data-testid="enforcement-summary">
      <h2 className="serif text-[18px]">{tx("Acompanhamento das ações", "Action tracking")}</h2>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("Em que pé está cada caso. “Removido” aparece com o selo do servidor só quando a página foi verificada fora do ar.", "Where each case stands. “Removed” carries the server badge only when the page was verified down.")}</p>
      {!groups.length ? <Empty icon="folder" title={tx("Nenhum caso ainda", "No cases yet")} /> : groups.map(([k, l]) => (
        <div key={k} className="mt-4"><h3 className="flex items-center gap-2 text-[13px] font-medium"><Badge tone={ENF[k].tone}>{ENF[k].label()}</Badge><span className="text-r-muted">{l.length}</span></h3>
          <ul className="mt-1.5 divide-y divide-r-line text-[13.5px]">{l.map((c) => <li key={c.id}><a href={`${base(s.c.ws)}/casos/${c.id}`} className="flex flex-wrap items-center gap-2 py-2 hover:text-r-accent"><span className="font-semibold text-r-accent">{caseId(c.case_number)}</span><span className="min-w-0 flex-1 truncate">{c.title}</span>
            {c.platform && <span className="text-r-muted">{c.platform}</span>}{c.removal_check?.result === "gone" && <Badge tone="good">{tx("verificado pelo servidor", "server-verified")}</Badge>}</a></li>)}</ul></div>
      ))}
    </Panel>
  );
}

// ───────────── settings ─────────────
const DAYS = () => [tx("domingo", "Sunday"), tx("segunda", "Monday"), tx("terça", "Tuesday"), tx("quarta", "Wednesday"), tx("quinta", "Thursday"), tx("sexta", "Friday"), tx("sábado", "Saturday")];
export function Settings() {
  const s = useStore(); const p = s.c.providers; const a = useAction();
  const admin = s.c.role === "owner" || s.c.role === "admin";
  const [v, setV] = useState<Settings>(s.settings);
  useEffect(() => setV(s.settings), [s.settings]);
  const dirty = JSON.stringify(v) !== JSON.stringify(s.settings);
  const save = () => a.run(async () => {
    const { updated_at: _u, ...row } = v; void _u;
    await s.c.client.upsert("rights_settings", { ...row, monthly_budget_usd: Math.max(0, Math.min(1000, Number(row.monthly_budget_usd) || 0)), images_per_scan: Math.max(1, Math.min(200, Math.round(row.images_per_scan))) }, "workspace_id");
    await s.refresh();
  }, tx("Configurações salvas", "Settings saved"));
  const set = <K extends keyof Settings>(k: K, x: Settings[K]) => setV({ ...v, [k]: x });
  const spend = s.spend;
  const est = (v.use_google_vision ? v.images_per_scan * 4.3 * 0.0035 : 0);
  return (
    <div className="mx-auto max-w-4xl" data-testid="settings">
      <PageHead eyebrow={tx("Organização", "Organization")} title={tx("Configurações de varredura", "Scan settings")} sub={tx("Fontes, frequência, orçamento e consumo. Nenhum provedor pago novo é ligado sem aprovação da equipe Forma.", "Sources, frequency, budget and usage. No new paid provider is turned on without the Forma team's approval.")} />
      {!admin && <div className="mt-4"><Note>{tx("Só proprietários e administradores alteram estas configurações.", "Only owners and admins can change these settings.")}</Note></div>}
      <Panel className="mt-6 p-5" data-testid="schedule">
        <h2 className="serif text-[18px]">{tx("Monitoramento semanal", "Weekly monitoring")}</h2>
        <label className="mt-3 flex items-center gap-3 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-[#C3C9FF]" checked={v.weekly_scan} disabled={!admin} onChange={(e) => set("weekly_scan", e.target.checked)} data-testid="weekly" /> {tx("Varrer o catálogo toda semana", "Scan the catalog every week")}</label>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Dia (UTC)", "Day (UTC)")}</span><select className={field} value={v.scan_weekday} disabled={!admin} onChange={(e) => set("scan_weekday", Number(e.target.value))}>{DAYS().map((d, i) => <option key={i} value={i}>{d}</option>)}</select></label>
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Produtos por semana", "Products per week")}</span><input type="number" min={1} max={200} className={field} value={v.images_per_scan} disabled={!admin} onChange={(e) => set("images_per_scan", Number(e.target.value))} /></label>
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Reaproveitar resultados por (dias)", "Reuse results for (days)")}</span><input type="number" min={1} max={60} className={field} value={v.cache_days} disabled={!admin} onChange={(e) => set("cache_days", Number(e.target.value))} /></label>
        </div>
        <p className="mt-2 text-[12.5px] text-r-muted">{tx("Ordem: produtos de alta prioridade, depois os ligados a reincidentes, depois os varridos há mais tempo. A mesma imagem não é paga de novo dentro do período de reaproveitamento.", "Order: high-priority products, then those linked to repeat offenders, then the least recently scanned. The same image isn't paid for again within the reuse period.")}</p>
      </Panel>
      <Panel className="mt-4 p-5" data-testid="providers">
        <h2 className="serif text-[18px]">{tx("Fontes de detecção", "Detection sources")}</h2>
        <ul className="mt-3 grid grid-cols-1 gap-2">
          <Prov name="Google Cloud Vision · Web Detection" ok={p.googleVision} on={v.use_google_vision} admin={admin} onToggle={(x) => set("use_google_vision", x)} desc={tx("Busca reversa de imagem: páginas com a imagem completa, parcial ou semelhante. Fonte principal. ~US$ 3,50 por 1.000 imagens após a cota gratuita do Google.", "Reverse image search: pages with full, partial or similar matches. Primary source. ~US$ 3.50 per 1,000 images after Google's free tier.")} />
          <Prov name="Apify · marketplaces" ok={Boolean(p.apify && p.apifyMarketplaces?.length)} on={v.use_apify} admin={admin} onToggle={(x) => set("use_apify", x)} desc={tx("Busca de anúncios por palavras-chave em marketplaces, com os créditos gratuitos do Apify. Custo real lido do Apify a cada execução.", "Keyword listing search on marketplaces using Apify's free credits. Real cost read from Apify on every run.")}>
            {p.apifyMarketplaces?.length ? <div className="mt-2 flex flex-wrap gap-3 text-[13px]">{p.apifyMarketplaces.map((m) => <label key={m} className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-[#C3C9FF]" disabled={!admin || !v.use_apify} checked={v.apify_marketplaces.includes(m)} onChange={(e) => set("apify_marketplaces", e.target.checked ? [...v.apify_marketplaces, m] : v.apify_marketplaces.filter((x) => x !== m))} /> {m} {tx("(semanal)", "(weekly)")}</label>)}</div> : null}
          </Prov>
          <Prov name={tx("Mercado Livre · API oficial", "Mercado Livre · official API")} ok={p.mercadolivre} desc={tx("Busca de anúncios por palavras-chave (sob demanda).", "Keyword listing search (on demand).")} />
          <Prov name={tx("PDQ (impressão visual) + CLIP (código aberto)", "PDQ (visual fingerprint) + CLIP (open source)")} ok desc={tx("Comparação e deduplicação no seu navegador, sem custo. O CLIP baixa o modelo na primeira vez.", "Comparison and deduplication in your browser, at no cost. CLIP downloads its model the first time.")} />
          <Prov name={tx("Leitura de páginas públicas", "Public page reading")} ok desc={tx("Título, preço, vendedor e imagem, sem login e respeitando o robots.txt. Sem captura de tela (exigiria um navegador no servidor).", "Title, price, seller and image, no login and respecting robots.txt. No screenshot (it would need a browser on the server).")} />
        </ul>
      </Panel>
      <Panel className="mt-4 p-5" data-testid="budget-settings">
        <h2 className="serif text-[18px]">{tx("Orçamento mensal", "Monthly budget")}</h2>
        <label className="mt-3 grid max-w-xs gap-1 text-[13px]"><span className="text-r-muted">{tx("Limite de gasto com provedores (US$)", "Provider spend limit (US$)")}</span><input type="number" min={0} max={1000} step={1} className={field} value={v.monthly_budget_usd} disabled={!admin} onChange={(e) => set("monthly_budget_usd", Number(e.target.value))} data-testid="budget-input" /></label>
        <p className="mt-2 text-[12.5px] text-r-muted">{tx(`Antes de cada chamada paga verificamos o limite; ao atingi-lo, as varreduras param até o próximo mês. Estimativa da varredura semanal configurada: ~US$ ${est.toFixed(2)}/mês (sem contar cache e cota gratuita).`, `Before every paid call we check the limit; once reached, scans stop until next month. Estimate for the configured weekly scan: ~US$ ${est.toFixed(2)}/month (before cache and free tier).`)}</p>
        {spend && <div className="mt-3"><div className="flex justify-between text-[13px]"><span>{tx("Gasto neste mês", "Spent this month")}</span><b>US$ {spend.spent_usd.toFixed(2)} / {spend.budget_usd.toFixed(2)}</b></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-r-bg"><div className="h-full rounded-full bg-r-accent" style={{ width: `${Math.min(100, (spend.spent_usd / Math.max(0.01, spend.budget_usd)) * 100)}%` }} /></div>
          <p className="mt-1 text-[11.5px] text-r-muted">{tx(`US$ ${spend.measured_usd.toFixed(2)} informados pelo provedor · US$ ${spend.estimated_usd.toFixed(2)} estimados pelo preço de tabela.`, `US$ ${spend.measured_usd.toFixed(2)} reported by the provider · US$ ${spend.estimated_usd.toFixed(2)} estimated from list price.`)}</p></div>}
      </Panel>
      {admin && <div className="mt-4 flex items-center gap-3"><button className={btn.primary} disabled={a.busy || !dirty} onClick={save} data-testid="save-settings">{tx("Salvar configurações", "Save settings")}</button>{(a.err || a.msg) && <Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note>}</div>}
      <div className="mt-6"><ProviderStats /></div>
      <Panel className="mt-4 p-5"><h2 className="serif text-[18px]">{tx("Seu acesso", "Your access")}</h2><p className="mt-2 text-[14px]">{tx("Papel", "Role")}: <b>{s.c.role}</b></p>
        <a href={`#/workspace?org=${s.c.ws}`} className={cx(btn.line, "mt-3")}>{tx("Abrir workspace", "Open workspace")}</a></Panel>
    </div>
  );
}
function Prov({ name, ok, on, admin, onToggle, desc, children }: { name: string; ok: boolean; on?: boolean; admin?: boolean; onToggle?: (v: boolean) => void; desc: string; children?: ReactNode }) {
  return (
    <li className="rounded-xl border border-r-line bg-r-bg/50 p-3">
      <div className="flex flex-wrap items-center gap-3"><Icon name={ok ? "checkCircle" : "minusCircle"} size={18} className={ok ? "text-r-accent" : "text-r-muted"} />
        <b className="min-w-0 flex-1 text-[14px] font-medium">{name}</b>
        {!ok ? <Badge tone="muted">{tx("Não configurado", "Not configured")}</Badge> : onToggle ? <label className="inline-flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-[#C3C9FF]" checked={!!on} disabled={!admin} onChange={(e) => onToggle(e.target.checked)} /> {on ? tx("Ligado", "On") : tx("Desligado", "Off")}</label> : <Badge tone="good">{tx("Disponível", "Available")}</Badge>}</div>
      <p className="mt-1 pl-[30px] text-[12.5px] text-r-muted">{desc}</p>{children && <div className="pl-[30px]">{children}</div>}
    </li>
  );
}
