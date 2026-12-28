// Reports, scan settings, authorized list, repeat offenders, enforcement summary and detection analytics.
// Every number is computed from the workspace's own records. Verified facts and assumptions are labelled apart.
import { CHANNEL_INFO } from "../../rights/channels-info";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { tx } from "../../agents/client";
import { Icon } from "../icons";
import { cx } from "../ui";
import { AUTH_KIND, Badge, base, btn, canWrite, caseId, Empty, ENF, field, fmtDate, money, Note, PageHead, Panel, useAction, useEnriched, useStore, VT, type Settings, sourceLabel, fieldNarrow } from "./rights-shared";
import { normalizeEntry, type AllowKind } from "../../rights/allow";
import { cleanProfile } from "../../rights/queries";
import { DEFAULT_WEIGHTS, weightsFrom, type Weights } from "../../rights/risk";
import { weeklyReport } from "../../agents/rights-weekly";
import { requestSync } from "./rights-import";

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
      <WeeklyPanel />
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
        {runs.some((r) => r.status === "error") && <ul className="mt-3 grid gap-1 text-[12.5px] text-r-bad">{runs.filter((r) => r.status === "error").slice(0, 5).map((r) => <li key={r.id}>{fmtDate(r.started_at, true)} · {r.provider} · {r.error}</li>)}</ul>}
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
          <tbody className="divide-y divide-r-line">{rows.map((r) => <tr key={r.provider}><td className="py-2 pr-3 font-medium">{sourceLabel(r.provider)}</td><td className="pr-3">{r.findings}</td><td className="pr-3">{r.unique_findings}</td><td className="pr-3">{r.overlap}</td><td className="pr-3">{r.decided}</td>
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
  const [kind, setKind] = useState<AllowKind>("domain"); const [value, setValue] = useState(""); const [note, setNote] = useState("");
  const add = () => a.run(async () => {
    const n = normalizeEntry(kind, value);
    if ("error" in n) throw new Error(n.error === "shared_domain" ? tx("Este site é compartilhado por muitos vendedores (marketplace ou rede social). Autorize só o vendedor, a conta ou a página, não o site inteiro.", "This site is shared by many sellers (marketplace or social network). Authorize only the seller, the account or the page, not the whole site.") : tx("Valor inválido para este tipo.", "Invalid value for this kind."));
    await s.c.client.insert("rights_authorized", { kind, value: n.value, note: note.trim() || null }); setValue(""); setNote(""); await s.refresh(); }, tx("Adicionado. Novas ocorrências desse vendedor/domínio entram como autorizadas.", "Added. New findings from this seller/domain come in as authorized."));
  return (
    <Panel className="p-5" data-testid="authorized">
      <h2 className="serif text-[18px]">{tx("Vendedores e domínios autorizados", "Authorized sellers and domains")}</h2>
      <p className="mt-1 text-[12.5px] text-r-muted">{tx("Revendedores, parceiros e seus próprios canais. Ocorrências deles são marcadas como autorizadas automaticamente (dá para reabrir).", "Resellers, partners and your own channels. Their findings are marked authorized automatically (you can reopen them).")}</p>
      {w && <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[120px_minmax(0,1fr)]">
        <select className={field} value={kind} onChange={(e) => setKind(e.target.value as AllowKind)} aria-label={tx("Tipo", "Kind")} data-testid="auth-kind">{(["domain", "seller", "social", "url"] as const).map((k) => <option key={k} value={k}>{AUTH_KIND[k]()}</option>)}</select>
        <input className={field} placeholder={kind === "domain" ? "revendedor.com.br" : kind === "seller" ? tx("nome do vendedor no marketplace", "seller name on the marketplace") : kind === "social" ? "instagram.com/conta" : "https://site.com/pagina"} value={value} onChange={(e) => setValue(e.target.value)} data-testid="auth-value" />
        <input className={cx(field, "sm:col-span-2")} placeholder={tx("Observação (opcional)", "Note (optional)")} value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} />
        <button className={cx(btn.primary, "sm:col-span-2 sm:justify-self-start")} disabled={a.busy || value.trim().length < 2} onClick={add} data-testid="auth-add"><Icon name="plus" size={16} /> {tx("Adicionar", "Add")}</button>
      </div>}
      {(a.err || a.msg) && <div className="mt-2"><Note tone={a.err ? "bad" : "good"}>{a.err || a.msg}</Note></div>}
      <ul className="mt-3 divide-y divide-r-line text-[13.5px]">
        {s.authorized.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-2 py-2"><Badge tone="good">{AUTH_KIND[x.kind]?.() ?? x.kind}</Badge><b className="min-w-0 flex-1 truncate font-medium">{x.value}</b>{x.note && <span className="text-r-muted">{x.note}</span>}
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
    if ((row.brand.name ?? "").trim() && !/^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test((row.brand.website ?? "").trim())) throw new Error(tx("Informe o site oficial da marca (ex.: https://sualoja.com.br).", "Enter the brand's official website (e.g. https://yourstore.com)."));
    await s.c.client.upsert("rights_settings", { ...row, brand: cleanProfile(row.brand), monthly_budget_usd: Math.max(0, Math.min(1000, Number(row.monthly_budget_usd) || 0)), images_per_scan: Math.max(1, Math.min(200, Math.round(row.images_per_scan))) }, "workspace_id");
    if ((row.brand.website ?? "") !== (s.settings.brand.website ?? "") || (row.brand.auto_sync !== false && s.settings.brand.auto_sync === false)) requestSync(s.c.ws);
    await s.refresh();
  }, tx("Configurações salvas", "Settings saved"));
  const w = weightsFrom(v.risk_weights);
  const weight = (g: keyof Weights, k: string, x: number) => setV({ ...v, risk_weights: { ...w, [g]: { ...w[g], [k]: Math.max(0, Math.min(100, Math.round(x) || 0)) } } });
  const WL: Record<string, () => string> = { exact: () => tx("Imagem idêntica", "Identical image"), perceptual: () => tx("Correspondência perceptual forte", "Strong perceptual match"), commercial: () => tx("Uso em contexto comercial", "Commercial context"), multiple: () => tx("Várias imagens originais no mesmo site", "Several original images on one site"), official: () => tx("Diz ser oficial", "Claims to be official"), identity: () => tx("Reproduz a identidade da marca", "Reproduces the brand identity"), images: () => tx("Várias imagens originais copiadas", "Several original images copied"), texts: () => tx("Textos da marca copiados", "Brand texts copied"), domain: () => tx("Domínio imitando a marca", "Domain imitating the brand") };
  const set = <K extends keyof Settings>(k: K, x: Settings[K]) => setV({ ...v, [k]: x });
  const brand = (k: string, x: string | string[]) => setV({ ...v, brand: { ...v.brand, [k]: x } });
  const spend = s.spend;
  const est = (v.use_google_vision ? v.images_per_scan * 4.3 * 0.0035 : 0);
  return (
    <div className="mx-auto max-w-4xl" data-testid="settings">
      <PageHead eyebrow={tx("Organização", "Organization")} title={tx("Configurações de varredura", "Scan settings")} sub={tx("Fontes, frequência, orçamento e consumo. Nenhum provedor pago novo é ligado sem aprovação da equipe Forma.", "Sources, frequency, budget and usage. No new paid provider is turned on without the Forma team's approval.")} />
      {!admin && <div className="mt-4"><Note>{tx("Só proprietários e administradores alteram estas configurações.", "Only owners and admins can change these settings.")}</Note></div>}
      <Panel className="mt-6 p-5" data-testid="brand-profile">
        <h2 className="serif text-[18px]">{tx("Minha marca", "My brand")}</h2>
        <p className="mt-1 text-[12.5px] text-r-muted">{tx("Só o nome e o site oficial são necessários. O resto melhora as buscas na web e evita alertas sobre quem já é seu parceiro.", "Only the name and the official site are needed. The rest improves web searches and avoids alerts about your own partners.")}</p>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Nome da marca", "Brand name")}</span><input className={field} maxLength={80} value={v.brand.name ?? ""} disabled={!admin} onChange={(e) => brand("name", e.target.value)} data-testid="brand-name" /></label>
          <label className="grid gap-1 text-[13px]"><span className="text-r-muted">{tx("Site oficial", "Official website")}</span><input className={field} inputMode="url" placeholder="https://" value={v.brand.website ?? ""} disabled={!admin} onChange={(e) => brand("website", e.target.value)} data-testid="brand-website" /></label>
          <label className="grid gap-1 text-[13px] sm:col-span-2"><span className="text-r-muted">{tx("Descrição da marca (texto institucional)", "Brand description (institutional text)")}</span><textarea className={cx(field, "h-20 py-2")} maxLength={1000} value={v.brand.description ?? ""} disabled={!admin} onChange={(e) => brand("description", e.target.value)} /></label>
          {([["alt_names", tx("Outros nomes da marca", "Other brand names")], ["keywords", tx("Palavras protegidas", "Protected keywords")], ["socials", tx("Redes sociais oficiais", "Official social accounts")], ["marketplaces", tx("Lojas oficiais em marketplaces", "Official marketplace stores")], ["resellers", tx("Revendedores autorizados", "Authorized resellers")], ["countries", tx("Países de atuação", "Countries of operation")]] as const).map(([k, l]) => (
            <label key={k} className="grid gap-1 text-[13px]"><span className="text-r-muted">{l} <small>· {tx("separe por vírgula", "comma separated")}</small></span><input className={field} value={(v.brand[k] ?? []).join(", ")} disabled={!admin} onChange={(e) => brand(k, e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} data-testid={`brand-${k}`} /></label>))}
        </div>
        <label className="mt-3 flex items-center gap-3 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-r-accent" checked={v.brand.auto_sync !== false} disabled={!admin} onChange={(e) => setV({ ...v, brand: { ...v.brand, auto_sync: e.target.checked } })} data-testid="auto-sync" /> {tx("Manter o catálogo em dia com o site oficial", "Keep the catalog in step with the official site")}</label>
        <p className="mt-1 text-[12.5px] text-r-muted">{tx("Ao salvar o site, o Ivo importa os produtos. Depois, no máximo uma vez por dia, confere se há produtos novos e importa até 25 por vez. Isso acontece quando alguém com permissão de edição abre o Ivo, porque a impressão digital das imagens é calculada no navegador. Produto arquivado não volta.", "When the site is saved, Ivo imports its products. After that, at most once a day, it checks for new products and imports up to 25 at a time. This happens when someone who can edit opens Ivo, because image fingerprints are computed in the browser. Archived products do not come back.")}</p>
        <p className="mt-2 text-[12.5px] text-r-muted">{tx("Revendedores e contas oficiais listados aqui são contexto para a equipe. Para que as ocorrências deles nem entrem na fila, adicione-os à lista de autorizados em Vendedores e domínios.", "Resellers and official accounts listed here are context for the team. To keep their findings out of the queue, add them to the authorized list under Sellers and domains.")} {v.brand.website && <a className="text-r-link underline-offset-2 hover:underline" href={`${base(s.c.ws)}/ativos`}>{tx("Importar o catálogo do site", "Import the catalog from the site")}</a>}</p>
      </Panel>
      <Panel className="mt-4 p-5" data-testid="schedule">
        <h2 className="serif text-[18px]">{tx("Monitoramento contínuo", "Continuous monitoring")}</h2>
        <label className="mt-3 flex items-center gap-3 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-r-accent" checked={v.weekly_scan} disabled={!admin} onChange={(e) => set("weekly_scan", e.target.checked)} data-testid="weekly" /> {tx("Varrer o catálogo automaticamente", "Scan the catalog automatically")}</label>
        <label className="mt-3 grid max-w-xs gap-1 text-[13px]"><span className="text-r-muted">{tx("Frequência", "Frequency")}</span><select className={field} value={v.scan_frequency} disabled={!admin} onChange={(e) => set("scan_frequency", e.target.value as "weekly" | "daily")} data-testid="frequency"><option value="weekly">{tx("Semanal", "Weekly")}</option><option value="daily">{tx("Diária (o limite de produtos vale por dia)", "Daily (the product limit applies per day)")}</option></select></label>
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
          <Prov name={tx("Google Lens · busca por imagem", "Google Lens · image search")} ok={Boolean(p.googleLens)} on={Boolean(v.use_google_lens)} admin={admin} onToggle={(x) => set("use_google_lens", x)} desc={tx("Segunda busca reversa de imagem, feita pelo treg: acha páginas com a mesma foto ou parecida que o Google Vision não trouxe. Cerca de US$ 0,003 por imagem, cobrado mesmo sem resultado; o custo real é registrado a cada busca. A foto vai por um link temporário de 15 minutos. Usada nas buscas feitas na tela Descobrir; não entra na varredura automática.", "A second reverse image search, through treg: finds pages with the same or a similar picture that Google Vision missed. About US$ 0.003 per image, charged even with no result; the real cost is recorded per search. The picture goes as a 15-minute temporary link. Used in searches from the Discover screen; not part of the automatic scan.")} />
          <li className="rounded-xl border border-r-line bg-r-bg/50 p-3" data-testid="channels-settings">
            <div className="flex flex-wrap items-center gap-3"><Icon name={p.channels ? "checkCircle" : "minusCircle"} size={18} className={p.channels ? "text-r-accent" : "text-r-muted"} /><b className="text-[14.5px] font-medium">{tx("Marketplaces e anúncios pagos", "Marketplaces and paid ads")}</b>
              {admin && p.channels && <button type="button" className="ml-auto text-[12.5px] font-medium text-r-link hover:underline" onClick={() => set("channels", (v.channels ?? []).length === CHANNEL_INFO.length ? [] : CHANNEL_INFO.map((c) => c.id))} data-testid="channels-all">{(v.channels ?? []).length === CHANNEL_INFO.length ? tx("Desligar todos", "Turn all off") : tx("Ligar todos", "Turn all on")}</button>}</div>
            <p className="mt-1 text-[12.5px] text-r-muted sm:pl-[30px]">{tx("Busca por palavra-chave onde as cópias são vendidas e anunciadas, feita pelo treg. De US$ 0,001 a US$ 0,014 por busca em cada fonte (as mais caras são Amazon e anúncios da Meta); o custo real é registrado. As marcadas \"pelo Google\" enxergam só os anúncios que o Google indexou naquele site. Usadas na tela Descobrir; não entram na varredura automática.", "Keyword search where copies are sold and advertised, through treg. US$ 0.001 to US$ 0.014 per search on each source (Amazon and Meta ads cost the most); the real cost is recorded. Those marked \"through Google\" only see listings Google has indexed on that site. Used from the Discover screen; not part of the automatic scan.")}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px] sm:pl-[30px]">{CHANNEL_INFO.map((c) => <label key={c.id} className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-r-accent" disabled={!admin || !p.channels} checked={(v.channels ?? []).includes(c.id)} onChange={(e) => set("channels", e.target.checked ? [...(v.channels ?? []), c.id] : (v.channels ?? []).filter((x) => x !== c.id))} data-testid={`channel-${c.id}`} />{c.label}{c.viaGoogle ? <span className="text-r-muted">{tx(" (pelo Google)", " (through Google)")}</span> : null}</label>)}</div>
          </li>
          <Prov name={tx("Busca na web por nome da marca", "Web search by brand name")} ok={Boolean(p.webSearch)} on={v.use_web_search} admin={admin} onToggle={(x) => set("use_web_search", x)} desc={tx("Encontra lojas e anúncios que usam o nome da marca (outlet, promoção, loja oficial). Feita pelo treg (resultados do Google, cerca de US$ 0,001 por busca, custo real registrado a cada busca) ou, sem ele, pela Brave Search API.", "Finds stores and listings that use the brand name (outlet, sale, official store). Runs through treg (Google results, about US$ 0.001 per search, real cost recorded per search) or, without it, the Brave Search API.")}>
            {p.webSearch && <label className="mt-2 inline-flex items-center gap-2 text-[13px]">{tx("Buscas por varredura automática", "Searches per automatic scan")} <input type="number" min={1} max={30} className={cx(fieldNarrow, "h-8 w-20")} value={v.web_queries_per_scan} disabled={!admin || !v.use_web_search} onChange={(e) => set("web_queries_per_scan", Math.max(1, Math.min(30, Math.round(Number(e.target.value) || 1))))} /></label>}
          </Prov>
          <Prov name="Apify · marketplaces" ok={Boolean(p.apify && p.apifyMarketplaces?.length)} on={v.use_apify} admin={admin} onToggle={(x) => set("use_apify", x)} desc={tx("Busca de anúncios por palavras-chave em marketplaces, com os créditos gratuitos do Apify. Custo real lido do Apify a cada execução.", "Keyword listing search on marketplaces using Apify's free credits. Real cost read from Apify on every run.")}>
            {p.apifyMarketplaces?.length ? <div className="mt-2 flex flex-wrap gap-3 text-[13px]">{p.apifyMarketplaces.map((m) => <label key={m} className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-r-accent" disabled={!admin || !v.use_apify} checked={v.apify_marketplaces.includes(m)} onChange={(e) => set("apify_marketplaces", e.target.checked ? [...v.apify_marketplaces, m] : v.apify_marketplaces.filter((x) => x !== m))} /> {m} {tx("(semanal)", "(weekly)")}</label>)}</div> : null}
          </Prov>
          <Prov name={tx("Mercado Livre · API oficial", "Mercado Livre · official API")} ok={p.mercadolivre} desc={tx("Busca de anúncios por palavras-chave (sob demanda).", "Keyword listing search (on demand).")} />
          <Prov name={tx("PDQ (impressão visual) + CLIP (código aberto)", "PDQ (visual fingerprint) + CLIP (open source)")} ok desc={tx("Comparação e deduplicação no seu navegador, sem custo. O CLIP baixa o modelo na primeira vez.", "Comparison and deduplication in your browser, at no cost. CLIP downloads its model the first time.")} />
          <Prov name={tx("Leitura de páginas públicas", "Public page reading")} ok desc={tx("Título, preço, vendedor e imagem, sem login e respeitando o robots.txt. Sem captura de tela (exigiria um navegador no servidor).", "Title, price, seller and image, no login and respecting robots.txt. No screenshot (it would need a browser on the server).")} />
        </ul>
      </Panel>
      <Panel className="mt-4 p-5" data-testid="risk-weights">
        <h2 className="serif text-[18px]">{tx("Pesos da pontuação de risco", "Risk score weights")}</h2>
        <p className="mt-1 text-[12.5px] text-r-muted">{tx("Quantos pontos cada sinal soma (0 a 100). São heurísticas para ordenar a fila, não probabilidades. Imagem idêntica e correspondência perceptual nunca somam juntas. Faixas: 80+ crítico, 50+ alto, 30+ médio.", "How many points each signal adds (0 to 100). They are heuristics to order the queue, not probabilities. Identical image and perceptual match never add together. Bands: 80+ critical, 50+ high, 30+ medium.")}</p>
        {(["image", "clone"] as const).map((g) => (
          <div key={g} className="mt-3"><h3 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-r-muted">{g === "image" ? tx("Uso de imagem", "Image use") : tx("Site clonado", "Cloned site")}</h3>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">{Object.keys(w[g]).map((k) => (
              <label key={k} className="flex items-center gap-2 text-[13px]"><span className="min-w-0 flex-1">{WL[k]?.() ?? k}</span><input type="number" min={0} max={100} className={cx(fieldNarrow, "h-9 w-20")} value={(w[g] as Record<string, number>)[k]} disabled={!admin} onChange={(e) => weight(g, k, Number(e.target.value))} data-testid={`weight-${g}-${k}`} /></label>))}</div></div>))}
        {admin && <button className={cx(btn.ghost, "mt-3")} onClick={() => setV({ ...v, risk_weights: DEFAULT_WEIGHTS as unknown as Record<string, unknown> })} data-testid="weights-reset">{tx("Voltar aos pesos padrão", "Back to default weights")}</button>}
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
        {!ok ? <Badge tone="muted">{tx("Não configurado", "Not configured")}</Badge> : onToggle ? <label className="inline-flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-r-accent" checked={!!on} disabled={!admin} onChange={(e) => onToggle(e.target.checked)} /> {on ? tx("Ligado", "On") : tx("Desligado", "Off")}</label> : <Badge tone="good">{tx("Disponível", "Available")}</Badge>}</div>
      <p className="mt-1 pl-[30px] text-[12.5px] text-r-muted">{desc}</p>{children && <div className="pl-[30px]">{children}</div>}
    </li>
  );
}

// ───────────── weekly report ─────────────
/** The last seven days, from the records. It is shown here and can be copied; e-mail and Slack delivery are not
 *  connected yet, and say so instead of pretending to send. */
export function WeeklyPanel() {
  const s = useStore(); const rows = useEnriched();
  const [copied, setCopied] = useState(false);
  const r = useMemo(() => weeklyReport(rows.map((x) => x.f), s.cases, s.runs, new Date(), rows.filter((x) => x.f.status === "new" && !x.evidence.complete).length), [rows, s.cases, s.runs]);
  const ACT: Record<string, (n: number) => string> = {
    review: (n) => tx(`Revisar ${n} ${n === 1 ? "ocorrência" : "ocorrências"} na fila`, `Review ${n} ${n === 1 ? "finding" : "findings"} in the queue`),
    evidence: (n) => tx(`Associar a imagem original em ${n} ${n === 1 ? "ocorrência" : "ocorrências"}`, `Link the original image on ${n} ${n === 1 ? "finding" : "findings"}`),
    failed_scans: (n) => tx(`${n} ${n === 1 ? "varredura falhou" : "varreduras falharam"}: os resultados desta semana estão incompletos`, `${n} ${n === 1 ? "scan failed" : "scans failed"}: this week's results are incomplete`),
    no_scans: () => tx("Nenhuma varredura rodou nesta semana: sem varredura não há como saber se houve uso novo", "No scan ran this week: without a scan there is no way to know about new uses"),
  };
  const lines: [string, number][] = [[tx("Novas ocorrências detectadas", "New findings detected"), r.newFindings], [tx("Aguardando a sua decisão (agora)", "Awaiting your decision (now)"), r.pendingApproval], [tx("Casos abertos", "Cases opened"), r.casesOpened], [tx("Pedidos de remoção enviados", "Removal requests filed"), r.submitted], [tx("Conteúdos removidos", "Content removed"), r.removed], [tx("Pedidos recusados", "Requests rejected"), r.rejected]];
  const text = [`${tx("Relatório semanal do Ivo", "Ivo weekly report")} · ${s.c.wsName ?? ""} · ${fmtDate(r.from)} – ${fmtDate(r.to)}`, "", ...lines.map(([l, n]) => `${l}: ${n}`),
    `${tx("Cobertura", "Coverage")}: ${r.coverage.scans} ${tx("varreduras", "scans")}, ${r.coverage.products} ${tx("produtos varridos", "products scanned")}${r.coverage.failed ? `, ${r.coverage.failed} ${tx("com falha", "failed")}` : ""}`,
    ...(r.recurring.length ? ["", tx("Sites que voltaram a aparecer:", "Sites that showed up again:"), ...r.recurring.map((x) => `- ${x.domain} (${x.count})`)] : []),
    ...(r.actions.length ? ["", tx("O que precisa de você:", "What needs you:"), ...r.actions.map((x) => `- ${ACT[x.code](x.count)}`)] : [])].join("\n");
  const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); } };
  return (
    <Panel className="mt-6 p-5" data-testid="weekly-report">
      <div className="flex flex-wrap items-center gap-3"><h2 className="serif min-w-0 flex-1 text-[18px]">{tx("Relatório da semana", "This week's report")} <span className="text-[13px] font-normal text-r-muted">· {fmtDate(r.from)} – {fmtDate(r.to)}</span></h2>
        <button className={btn.line} onClick={copy} data-testid="weekly-copy"><Icon name={copied ? "check" : "copy"} size={15} /> {copied ? tx("Copiado", "Copied") : tx("Copiar resumo", "Copy summary")}</button></div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">{lines.map(([l, n]) => <div key={l}><dd className="text-[24px] font-medium tracking-[-0.02em]" data-testid="weekly-number">{n}</dd><dt className="text-[12.5px] text-r-muted">{l}</dt></div>)}</dl>
      <p className="mt-4 text-[13px] text-r-muted">{tx("Cobertura", "Coverage")}: {r.coverage.scans} {tx("varreduras", "scans")} · {r.coverage.products} {tx("produtos varridos", "products scanned")}{r.coverage.failed ? <span className="text-r-bad"> · {r.coverage.failed} {tx("com falha", "failed")}</span> : null}</p>
      {r.recurring.length > 0 && <p className="mt-2 text-[13px]"><span className="text-r-muted">{tx("Sites que voltaram a aparecer", "Sites that showed up again")}:</span> {r.recurring.map((x) => `${x.domain} (${x.count})`).join(" · ")}</p>}
      {r.actions.length > 0 && <div className="mt-3 rounded-xl border border-r-line bg-r-bg/50 p-3" data-testid="weekly-actions"><h3 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-r-muted">{tx("O que precisa de você", "What needs you")}</h3><ul className="mt-1.5 grid gap-1 text-[13.5px]">{r.actions.map((x) => <li key={x.code}>{ACT[x.code](x.count)}</li>)}</ul></div>}
      <p className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px] text-r-muted" data-testid="weekly-channels">{tx("Entrega automática", "Automatic delivery")}: <Badge tone="muted">{tx("E-mail: não configurado", "E-mail: not configured")}</Badge><Badge tone="muted">{tx("Slack: não configurado", "Slack: not configured")}</Badge><span>{tx("Hoje o relatório fica aqui e pode ser copiado; nada é enviado sozinho.", "For now the report lives here and can be copied; nothing is sent on its own.")}</span></p>
    </Panel>
  );
}
