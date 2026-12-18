// Visão geral — real counts only (each links to the filtered view), onboarding checklist, recent scans.
import { lang, tx } from "../../agents/client";
import { PERSONAS } from "../portal/personas";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { Badge, base, btn, CATEGORY, CLS, Empty, FindingImg, fmtDate, LEVEL, PageHead, Panel, platformOf, sourceLabel, useEnriched, useStore, type Run } from "./rights-shared";
import { byWeek, countBy, removalRate, type Bar } from "../../agents/rights-weekly";
import { isMarketplace } from "../../rights/classify";
import { CatalogSync } from "./rights-import";

export function Overview() {
  const s = useStore();
  const rows = useEnriched();
  const b = base(s.c.ws);
  const assets = s.assets.filter((a) => !a.archived_at);
  const imaged = new Set(s.images.map((i) => i.asset_id));
  const pending = rows.filter((r) => r.f.status === "new");
  const openCases = s.cases.filter((x) => x.status !== "closed").length;
  const steps: [boolean, string, string, string][] = [
    [assets.some((a) => a.brand || a.kind === "logo"), tx("Adicione sua marca", "Add your brand"), tx("Cadastre o nome da marca ou o logotipo oficial.", "Record the brand name or the official logo."), `${b}/ativos`],
    [assets.some((a) => imaged.has(a.id)), tx("Importe seu catálogo", "Import your catalog"), tx("Envie as fotos oficiais dos produtos que você quer proteger.", "Upload the official photos of the products you want to protect."), `${b}/ativos`],
    [s.runs.length > 0, tx("Configure sua primeira varredura", "Set up your first scan"), tx("Busque na web onde suas imagens aparecem.", "Search the web for where your images appear."), `${b}/descobrir`],
    [s.findings.some((f) => f.status !== "new"), tx("Revise suas correspondências", "Review your matches"), tx("Confirme, descarte ou marque como autorizado.", "Confirm, dismiss or mark as authorized."), `${b}/revisao`],
  ];
  const done = steps.filter((x) => x[0]).length;
  // Com imagem primeiro: a vitrine da visão geral mostra o que dá para reconhecer de relance.
  const hasImg = (r: (typeof pending)[number]) => (r.f.storage_path || r.f.image_url ? 1 : 0);
  const top = [...pending].sort((x, y) => hasImg(y) - hasImg(x) || rank(y.prio.level) - rank(x.prio.level) || (y.f.created_at ?? "").localeCompare(x.f.created_at ?? "")).slice(0, 3);
  const en = lang() === "en";
  const ivo = PERSONAS.rights;
  const ws = s.c.ws;
  const caps: [IconName, string, string][] = [["image", tx("Busca visual", "Visual search"), tx("por imagem", "by image")], ["store", tx("Vendedores", "Sellers"), tx("e marketplaces", "and marketplaces")], ["folder", tx("Investigações", "Investigations"), tx("documentadas", "documented")], ["mail", tx("Notificações", "Notices"), tx("só com seu ok", "only with your ok")]];
  // First access (no scan yet): who Ivo is and the setup steps. After that: an operational home, no sales pitch.
  const recurring = s.runs.length > 0 || s.findings.length > 0;
  const confirmed = s.findings.filter((f) => f.status === "confirmed" || f.status === "investigating").length;
  const verified = s.cases.filter((c) => c.enforcement_status === "removed" && c.removal_check?.result === "gone").length;
  const missing = steps.filter((x) => !x[0]);
  const drafts = s.cases.filter((c) => c.enforcement_status === "drafted").length;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const summary = !s.loaded ? tx("Carregando…", "Loading…")
    : pending.length ? tx(`Encontrei ${n(pending.length, "ocorrência que aguarda", "ocorrências que aguardam")} a sua revisão${openCases ? ` e acompanho ${n(openCases, "investigação", "investigações")} em andamento` : ""}.`, `I found ${n(pending.length, "finding", "findings")} awaiting your review${openCases ? ` and I am following ${n(openCases, "open investigation", "open investigations")}` : ""}.`)
    : openCases ? tx(`Nada novo para revisar. Acompanho ${n(openCases, "investigação", "investigações")} em andamento.`, `Nothing new to review. I am following ${n(openCases, "open investigation", "open investigations")}.`)
    : tx("Nada novo para revisar. Faça uma nova varredura quando quiser conferir de novo.", "Nothing new to review. Run a new scan whenever you want to check again.");
  const lastRun = s.runs[0];
  const lastSched = s.runs.find((r) => r.trigger_kind === "scheduled");
  const days = [tx("domingo", "Sunday"), tx("segunda", "Monday"), tx("terça", "Tuesday"), tx("quarta", "Wednesday"), tx("quinta", "Thursday"), tx("sexta", "Friday"), tx("sábado", "Saturday")];

  if (!recurring) return (
    <div className="mx-auto max-w-6xl" data-testid="overview" data-mode="first">
      <CatalogSync />
      <section className="grid gap-4 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" data-testid="agent-hero-rights">
        <div className="relative min-h-[300px] overflow-hidden rounded-[26px] border border-r-line" style={{ background: ivo.color }}>
          <img src={ivo.img} alt={en ? "Portrait of Ivo" : "Retrato do Ivo"} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "50% 22%" }} />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-gradient-to-t from-[#0B0C10]/90 to-transparent p-5 text-white">
            <div><div className="font-mono text-[11px] uppercase tracking-[0.14em] text-white/80">{tx("Proteção de marca", "Brand protection")}</div><div className="text-[46px] font-medium leading-none tracking-[-0.04em]">Ivo</div></div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[12.5px] backdrop-blur"><span className="h-2 w-2 rounded-full bg-[#3BB273]" />{tx("Ativo", "Active")}</span>
          </div>
        </div>
        <div className="flex flex-col rounded-[26px] bg-[#F1EEE7] p-6 text-[#0E1014] sm:p-8">
          <h1 className="text-[34px] font-medium leading-[1.02] tracking-[-0.035em] sm:text-[44px]">{tx("Proteja sua marca", "Protect your brand")}<br /><span className="serif-i" style={{ color: ivo.color }}>{tx("na internet.", "online.")}</span></h1>
          <p className="mt-3 max-w-xl text-[15.5px] text-[#3b3b38]">{tx("Encontra usos não autorizados das suas imagens, acompanha vendedores e prepara notificações que só saem com a sua aprovação.", "Finds unauthorized uses of your images, tracks sellers and prepares notices that only go out with your approval.")}</p>
          <ul className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {caps.map(([ic, a, b2]) => <li key={a} className="flex flex-col gap-2 border-[#0E1014]/10 text-[14px] leading-snug sm:border-l sm:pl-4 sm:first:border-0 sm:first:pl-0"><span className="grid h-10 w-10 place-items-center rounded-full bg-[#0E1014]/[0.06]"><Icon name={ic} size={18} /></span><span>{a}<br />{b2}</span></li>)}
          </ul>
          <div className="mt-7 flex flex-wrap gap-2">
            {!s.assets.length && <a href={`${b}/marca`} className="inline-flex h-12 items-center gap-2 rounded-full bg-[#0E1014] px-6 text-[14.5px] font-medium text-white" data-testid="setup-brand"><Icon name="tag" size={17} /> {tx("Configurar minha marca", "Set up my brand")} <Icon name="arrowRight" size={15} /></a>}
            <a href={`${b}/descobrir`} className={cx("inline-flex h-12 items-center gap-2 rounded-full px-6 text-[14.5px] font-medium", s.assets.length ? "bg-[#0E1014] text-white" : "border border-[#0E1014]/20 text-[#0E1014]")} data-testid="new-scan"><Icon name="scan" size={17} /> {tx("Nova varredura", "New scan")} <Icon name="arrowRight" size={15} /></a>
          </div>
        </div>
      </section>
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="metrics">
        <Metric label={tx("Para revisar", "To review")} scope={tx("agora", "now")} value={pending.length} href={`${b}/revisao`} loaded={s.loaded} />
        <Metric label={tx("Em investigação", "Under investigation")} scope={tx("agora", "now")} value={openCases} href={`${b}/casos`} loaded={s.loaded} />
        <Metric label={tx("Violações confirmadas", "Confirmed violations")} scope={tx("desde o início", "all time")} value={confirmed} href={`${b}/revisao`} loaded={s.loaded} />
        <Metric label={tx("Remoções verificadas", "Verified removals")} scope={tx("desde o início", "all time")} value={verified} href={`${b}/notificacoes`} loaded={s.loaded} />
      </div>
      {s.loaded && (
        <Panel className="mt-6 p-5 sm:p-6" data-testid="onboarding">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[19px] font-medium">{tx("Primeiros passos", "Getting started")}</h2>
            <span className="text-[13px] text-r-muted">{done}/{steps.length} {tx(done === 1 ? "concluído" : "concluídos", "done")}</span>
          </div>
          <ol className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
            {steps.map(([ok, title, sub, href], i) => (
              <li key={title}>
                <a href={href} className={cx("flex items-start gap-3 rounded-xl border p-3.5 transition-colors", ok ? "border-r-line/60 bg-r-bg/40" : "border-r-line bg-r-elev/40 hover:border-r-accent/50")}>
                  <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[13px] font-semibold", ok ? "border-r-accent bg-r-accent text-r-on" : "border-r-line text-r-muted")}>{ok ? <Icon name="check" size={15} /> : i + 1}</span>
                  <span className="min-w-0"><b className={cx("block text-[14.5px] font-medium", ok && "text-r-muted line-through decoration-r-muted/50")}>{title}</b><span className="block text-[13px] text-r-muted">{sub}</span></span>
                </a>
              </li>
            ))}
          </ol>
        </Panel>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl" data-testid="overview" data-mode="recurring">
      <CatalogSync />
      <header className="flex flex-wrap items-center gap-x-5 gap-y-4 rounded-[22px] border border-r-line bg-r-surface p-5 sm:p-6" data-testid="ivo-home">
        <img src={ivo.img} alt="" className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-r-line" style={{ objectPosition: "50% 18%" }} />
        <div className="min-w-0 flex-1 basis-[280px]">
          <p className="text-[13px] text-r-muted">Ivo · {tx("Proteção de marca", "Brand protection")}</p>
          <h1 className="mt-0.5 text-[22px] font-medium leading-snug tracking-[-0.02em] sm:text-[26px]" data-testid="ivo-summary">{summary}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {pending.length > 0 && <a href={`${b}/revisao`} className={cx(btn.primary, "h-11 px-5")} data-testid="review-cta">{tx("Revisar ocorrências", "Review findings")} <Icon name="arrowRight" size={16} /></a>}
          <a href={`${b}/descobrir`} className={cx(pending.length ? btn.line : btn.primary, "h-11 px-5")} data-testid="new-scan"><Icon name="scan" size={16} /> {tx("Nova varredura", "New scan")}</a>
        </div>
      </header>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="metrics">
        <Metric label={tx("Para revisar", "To review")} scope={tx("agora", "now")} value={pending.length} href={`${b}/revisao`} loaded={s.loaded} />
        <Metric label={tx("Em investigação", "Under investigation")} scope={tx("agora", "now")} value={openCases} href={`${b}/casos`} loaded={s.loaded} />
        <Metric label={tx("Violações confirmadas", "Confirmed violations")} scope={tx("desde o início", "all time")} value={confirmed} href={`${b}/revisao`} loaded={s.loaded} />
        <Metric label={tx("Remoções verificadas", "Verified removals")} scope={tx("desde o início", "all time")} value={verified} href={`${b}/notificacoes`} loaded={s.loaded} />
      </div>
      {s.loaded && (missing.length > 0 || drafts > 0) && (
        <ul className="mt-3 grid gap-2" data-testid="nudges">
          {drafts > 0 && <li><a href={`${b}/notificacoes`} className="flex items-center gap-3 rounded-xl border border-r-line bg-r-elev/40 px-4 py-3 text-[14px] hover:border-r-accent/50"><Icon name="mail" size={17} className="text-r-accent" /><span className="flex-1">{tx(`${n(drafts, "notificação preparada aguarda", "notificações preparadas aguardam")} a sua aprovação.`, `${n(drafts, "prepared notice awaits", "prepared notices await")} your approval.`)}</span><Icon name="arrowRight" size={15} className="text-r-muted" /></a></li>}
          {missing.map(([, title, sub, href]) => <li key={title}><a href={href} className="flex items-center gap-3 rounded-xl border border-r-line bg-r-elev/40 px-4 py-3 text-[14px] hover:border-r-accent/50" data-testid="setup-nudge"><Icon name="info" size={17} className="text-r-accent" /><span className="flex-1"><b className="font-medium">{title}.</b> <span className="text-r-muted">{sub}</span></span><Icon name="arrowRight" size={15} className="text-r-muted" /></a></li>)}
        </ul>
      )}

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="min-w-0 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[19px] font-medium tracking-[-0.02em]">{tx("Casos prioritários", "Priority cases")}</h2>
            {pending.length > 0 && <a href={`${b}/revisao`} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-r-accent">{tx("Ver todos", "See all")} <Icon name="arrowRight" size={15} /></a>}
          </div>
          {!s.loaded ? <p className="py-6 text-r-muted">{tx("Carregando…", "Loading…")}</p> : !top.length ? (
            <Empty icon="inbox" title={tx("Nada aguardando revisão", "Nothing awaiting review")}>{tx("Novas correspondências aparecem aqui depois de cada varredura.", "New matches show up here after each scan.")}</Empty>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="recent-findings">
              {top.map((r) => (
                <li key={r.f.id}>
                  <a href={`${b}/revisao/${r.f.id}`} className="group block">
                    <span className="relative block overflow-hidden rounded-2xl"><FindingImg f={r.f} className="h-36 w-full transition-transform duration-500 group-hover:scale-[1.04]" emptyLabel={tx("Sem prévia", "No preview")} />
                      <span className="absolute right-2 top-2"><Badge tone={LEVEL[r.prio.level].tone} title={r.prio.reasons.join(" · ")}>{LEVEL[r.prio.level].label()}</Badge></span></span>
                    <span className="mt-2 block truncate text-[13.5px] font-medium">{r.asset?.name ?? r.f.title ?? r.f.domain ?? ""}</span>
                    <span className="flex items-center justify-between gap-2 text-[12.5px] text-r-muted"><span className="min-w-0 truncate">{r.f.domain ?? sourceLabel(r.f.source)} · {CLS[r.cls].label()}</span><span className="shrink-0">{ago(r.f.created_at, en)}</span></span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <div className="grid min-w-0 content-start gap-5">
          <Charts />
          <Panel className="min-w-0 p-5" data-testid="monitoring">
            <h2 className="text-[19px] font-medium tracking-[-0.02em]">{tx("Monitoramento", "Monitoring")}</h2>
            <p className="mt-2 flex items-center gap-2 text-[14.5px]"><span className={cx("h-2 w-2 rounded-full", s.settings.weekly_scan ? "bg-[#3BB273]" : "bg-r-muted/50")} />{s.settings.weekly_scan ? tx(`Varredura automática toda ${days[s.settings.scan_weekday]}`, `Automatic scan every ${days[s.settings.scan_weekday]}`) : tx("Varredura automática desligada", "Automatic scan is off")}</p>
            <p className="mt-1 text-[13px] text-r-muted">{lastSched ? `${tx("Última automática", "Last automatic")}: ${fmtDate(lastSched.started_at, true)}` : lastRun ? `${tx("Última varredura", "Last scan")}: ${fmtDate(lastRun.started_at, true)}` : tx("Nenhuma varredura ainda", "No scan yet")} · {n(assets.length, tx("produto protegido", "protected product"), tx("produtos protegidos", "protected products"))}</p>
            <a href={`${b}/configuracoes`} className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-r-accent">{tx("Ajustar monitoramento e limites", "Adjust monitoring and limits")} <Icon name="arrowRight" size={15} /></a>
          </Panel>
          <Panel className="min-w-0 overflow-hidden" data-testid="recent-runs">
            <h2 className="px-5 pt-5 text-[19px] font-medium tracking-[-0.02em]">{tx("Atividade recente", "Recent activity")}</h2>
            {s.runs.length ? <ul className="mt-2 divide-y divide-r-line">{s.runs.slice(0, 4).map((r) => <RunRow key={r.id} r={r} plain />)}</ul> : <p className="px-5 pb-5 pt-2 text-[14px] text-r-muted">{tx("Nenhuma atividade registrada.", "No activity recorded.")}</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
function ago(iso: string | null | undefined, en: boolean) {
  if (!iso) return "";
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return en ? `${m} min ago` : `Há ${m} min`;
  const h = Math.round(m / 60); if (h < 48) return en ? `${h} h ago` : `Há ${h} h`;
  const d = Math.round(h / 24); return en ? `${d} days ago` : `Há ${d} dias`;
}
const rank = (l: string) => (l === "high" ? 3 : l === "medium" ? 2 : 1);

/** One indicator. `scope` says whether the number is a current state or a running total. */
function Metric({ label, scope, value, href, loaded }: { label: string; scope: string; value: number | null; href: string; loaded: boolean }) {
  return (
    <a href={href} className="group rounded-2xl border border-r-line bg-r-surface p-4 transition hover:border-r-accent/50 sm:p-5" data-testid="metric">
      <b className="block text-[34px] font-medium leading-none tracking-[-0.03em]">{loaded && value !== null ? value : "—"}</b>
      <span className="mt-2 block text-[14px] leading-tight">{label}</span>
      <span className="mt-0.5 block text-[12px] text-r-muted">{scope}</span>
    </a>
  );
}

/** One scan. `plain` (home): what was searched and what came out, without the technology or request counts. */
export function RunRow({ r, plain }: { r: Run; plain?: boolean }) {
  const kind = { asset_image: tx("Imagem do catálogo", "Catalog image"), upload: tx("Imagem enviada", "Uploaded image"), image_url: tx("URL de imagem", "Image URL"), keywords: tx("Palavras-chave", "Keywords"), logo_check: tx("Verificação de logotipo", "Logo check") }[r.source_kind ?? ""] ?? sourceLabel(r.provider);
  const sum = r.summary as { newFindings?: number; seenAgain?: number };
  return (
    <li className="px-5 py-3">
      <div className="flex items-center gap-2 text-[13.5px]">
        <span className={cx("h-2 w-2 shrink-0 rounded-full", r.status === "done" ? "bg-r-accent" : r.status === "error" ? "bg-r-bad" : "bg-r-warn")} aria-hidden="true" />
        <b className="truncate font-medium">{plain ? `${tx("Varredura", "Scan")} · ${kind}` : `${sourceLabel(r.provider)} · ${kind}`}</b>
        <span className="ml-auto shrink-0 text-[12px] text-r-muted">{fmtDate(r.started_at, true)}</span>
      </div>
      <p className="mt-0.5 truncate pl-4 text-[12.5px] text-r-muted">
        {r.status === "error" ? `${tx("Erro", "Error")}: ${r.error}` : r.status === "running" ? tx("Em andamento", "Running")
          : `${r.results} ${tx(r.results === 1 ? "resultado" : "resultados", r.results === 1 ? "result" : "results")}${sum.newFindings != null ? ` · ${sum.newFindings} ${tx("novos", "new")}` : ""}${sum.seenAgain ? ` · ${sum.seenAgain} ${tx("já conhecidos", "already known")}` : ""}${plain ? "" : ` · ${r.units} ${tx(r.units === 1 ? "requisição" : "requisições", r.units === 1 ? "request" : "requests")}`}`}
      </p>
    </li>
  );
}

// ───────────── charts (real records only; single hue, values written on each bar) ─────────────
function Bars({ rows, label, testid }: { rows: Bar[]; label?: (k: string) => string; testid: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <ul className="mt-2 grid gap-1.5" data-testid={testid}>{rows.map((r) => (
    <li key={r.key} className="grid grid-cols-[minmax(0,38%)_minmax(0,1fr)_auto] items-center gap-2 text-[13px]"><span className="truncate text-r-muted" title={label ? label(r.key) : r.key}>{label ? label(r.key) : r.key}</span>
      <span className="h-2 overflow-hidden rounded-full bg-r-bg"><span className="block h-full rounded-full bg-r-accent" style={{ width: `${(r.value / max) * 100}%` }} /></span><b className="tabular-nums font-medium">{r.value}</b></li>))}</ul>;
}
export function Charts() {
  const s = useStore(); const rows = useEnriched();
  const weeks = byWeek(rows.map((r) => r.f), 8);
  const max = Math.max(1, ...weeks.map((w) => w.value));
  const platforms = countBy(rows, (r) => platformOf(r.f) ?? (isMarketplace({ source: r.f.source, domain: r.f.domain }) ? tx("Marketplaces", "Marketplaces") : tx("Sites e lojas próprias", "Sites and own stores")), 6, tx("Outros", "Other"));
  const cats = countBy(rows.filter((r) => r.risk.score > 0), (r) => r.risk.category, 4);
  const domains = countBy(rows.filter((r) => r.f.status !== "authorized" && r.f.status !== "dismissed"), (r) => r.f.domain, 6, tx("Outros sites", "Other sites")).filter((d) => d.value > 1);
  const rate = removalRate(s.cases);
  if (!rows.length) return null;
  const H = "text-[12px] font-semibold uppercase tracking-[0.1em] text-r-muted";
  return (
    <Panel className="min-w-0 p-5" data-testid="charts">
      <h2 className="text-[19px] font-medium tracking-[-0.02em]">{tx("Detecções", "Detections")}</h2>
      <h3 className={cx(H, "mt-3")}>{tx("Por semana, últimas 8", "Per week, last 8")}</h3>
      <div className="mt-2 flex h-24 items-end gap-1.5" role="img" aria-label={weeks.map((w) => `${fmtDate(w.key)}: ${w.value}`).join(", ")} data-testid="chart-weeks">
        {weeks.map((w) => <div key={w.key} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${tx("Semana até", "Week to")} ${fmtDate(w.key)}: ${w.value}`}><span className="text-[11px] tabular-nums text-r-muted">{w.value || ""}</span><span className="w-full rounded-t bg-r-accent" style={{ height: `${Math.max(w.value ? 4 : 1, (w.value / max) * 64)}px`, opacity: w.value ? 1 : 0.25 }} /></div>)}
      </div>
      <p className="mt-1 flex justify-between text-[11px] text-r-muted"><span>{fmtDate(weeks[0].key)}</span><span>{fmtDate(weeks[weeks.length - 1].key)}</span></p>
      <h3 className={cx(H, "mt-4")}>{tx("Onde aparecem", "Where they appear")}</h3><Bars rows={platforms} testid="chart-platforms" />
      {cats.length > 0 && <><h3 className={cx(H, "mt-4")}>{tx("Por categoria (com pontuação de risco)", "By category (with a risk score)")}</h3><Bars rows={cats} label={(k) => CATEGORY[k]?.() ?? k} testid="chart-categories" /></>}
      {domains.length > 0 && <><h3 className={cx(H, "mt-4")}>{tx("Sites que mais aparecem", "Sites that appear most")}</h3><Bars rows={domains} testid="chart-domains" /></>}
      <p className="mt-4 text-[13px]" data-testid="removal-rate"><span className="text-r-muted">{tx("Taxa de remoção dos pedidos enviados", "Removal rate of filed requests")}:</span> <b className="font-medium">{rate === null ? tx("sem pedidos enviados ainda", "no requests filed yet") : `${Math.round(rate * 100)}%`}</b></p>
    </Panel>
  );
}
