// Visão geral — real counts only (each links to the filtered view), onboarding checklist, recent scans.
import { lang, tx } from "../../agents/client";
import { AgentHero } from "../portal/personas";
import { Icon, type IconName } from "../icons";
import { cx } from "../ui";
import { Badge, base, btn, CLS, Empty, FindingImg, fmtDate, LEVEL, PageHead, Panel, sourceLabel, useEnriched, useStore, type Run } from "./rights-shared";

export function Overview() {
  const s = useStore();
  const rows = useEnriched();
  const b = base(s.c.ws);
  const assets = s.assets.filter((a) => !a.archived_at);
  const imaged = new Set(s.images.map((i) => i.asset_id));
  const pending = rows.filter((r) => r.f.status === "new");
  const exact = pending.filter((r) => r.cls === "exact").length;
  const openCases = s.cases.filter((x) => x.status !== "closed").length;
  const domains = new Set(rows.filter((r) => r.f.domain && !["dismissed", "authorized"].includes(r.f.status)).map((r) => r.f.domain)).size;
  const steps: [boolean, string, string, string][] = [
    [assets.some((a) => a.brand || a.kind === "logo"), tx("Adicione sua marca", "Add your brand"), tx("Cadastre o nome da marca ou o logotipo oficial.", "Record the brand name or the official logo."), `${b}/ativos`],
    [assets.some((a) => imaged.has(a.id)), tx("Importe seu catálogo", "Import your catalog"), tx("Envie as fotos oficiais dos produtos que você quer proteger.", "Upload the official photos of the products you want to protect."), `${b}/ativos`],
    [s.runs.length > 0, tx("Configure sua primeira varredura", "Set up your first scan"), tx("Busque na web onde suas imagens aparecem.", "Search the web for where your images appear."), `${b}/descobrir`],
    [s.findings.some((f) => f.status !== "new"), tx("Revise suas correspondências", "Review your matches"), tx("Confirme, descarte ou marque como autorizado.", "Confirm, dismiss or mark as authorized."), `${b}/revisao`],
  ];
  const done = steps.filter((x) => x[0]).length;
  const top = [...pending].sort((x, y) => rank(y.prio.level) - rank(x.prio.level)).slice(0, 5);
  return (
    <div className="mx-auto max-w-6xl" data-testid="overview">
      <AgentHero id="rights" dark en={lang() === "en"} status={tx("Ativo", "Active")} sub={tx("Acompanhe onde seus produtos e imagens aparecem na internet.", "Track where your products and images appear online.")}>
        <a href={`${b}/descobrir`} className={btn.primary} data-testid="new-scan"><Icon name="scan" size={17} /> {tx("Nova varredura", "New scan")}</a>
      </AgentHero>

      {s.loaded && done < steps.length && (
        <Panel className="mt-7 p-5 sm:p-6" data-testid="onboarding">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="serif text-[20px]">{tx("Primeiros passos", "Getting started")}</h2>
            <span className="text-[13px] text-r-muted">{done}/{steps.length} {tx("concluídos", "done")}</span>
          </div>
          <ol className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2">
            {steps.map(([ok, title, sub, href], i) => (
              <li key={title}>
                <a href={href} className={cx("flex items-start gap-3 rounded-xl border p-3.5 transition-colors", ok ? "border-r-line/60 bg-r-bg/40" : "border-r-line bg-r-elev/40 hover:border-r-accent/50")}>
                  <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full border text-[13px] font-semibold", ok ? "border-r-accent bg-r-accent text-[#0B0C10]" : "border-r-line text-r-muted")}>{ok ? <Icon name="check" size={15} /> : i + 1}</span>
                  <span className="min-w-0"><b className={cx("block text-[14.5px] font-medium", ok && "text-r-muted line-through decoration-r-muted/50")}>{title}</b><span className="block text-[13px] text-r-muted">{sub}</span></span>
                </a>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6" data-testid="metrics">
        <Metric icon="shield" label={tx("Ativos protegidos", "Protected assets")} value={assets.length} href={`${b}/ativos`} loaded={s.loaded} />
        <Metric icon="inbox" label={tx("Aguardando revisão", "Awaiting review")} value={pending.length} href={`${b}/revisao`} loaded={s.loaded} />
        <Metric icon="alert" label={tx("Exatas pendentes", "Pending exact matches")} value={exact} href={`${b}/revisao/exata`} loaded={s.loaded} />
        <Metric icon="folder" label={tx("Investigações abertas", "Open investigations")} value={openCases} href={`${b}/casos`} loaded={s.loaded} />
        <Metric icon="globe" label={tx("Domínios com ocorrências", "Domains with findings")} value={domains} href={`${b}/vendedores`} loaded={s.loaded} />
        <Metric icon="scan" label={tx("Varreduras no mês", "Scans this month")} value={s.usage ? s.usage.runs : null} suffix={s.usage ? ` / ${s.usage.run_limit}` : ""} href={`${b}/configuracoes`} loaded={s.loaded} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel className="min-w-0">
          <div className="flex items-center justify-between border-b border-r-line px-5 py-4">
            <h2 className="serif text-[19px]">{tx("Para revisar agora", "To review now")}</h2>
            {pending.length > 0 && <a href={`${b}/revisao`} className={btn.ghost}>{tx("Abrir fila", "Open queue")} <Icon name="arrowRight" size={15} /></a>}
          </div>
          {!s.loaded ? <p className="p-6 text-r-muted">{tx("Carregando…", "Loading…")}</p> : !top.length ? (
            <Empty icon="inbox" title={tx("Nada aguardando revisão", "Nothing awaiting review")}>{s.runs.length ? tx("Novas correspondências aparecem aqui depois de cada varredura.", "New matches show up here after each scan.") : tx("Faça sua primeira varredura para encontrar onde suas imagens aparecem.", "Run your first scan to find where your images appear.")}</Empty>
          ) : (
            <ul className="divide-y divide-r-line">
              {top.map((r) => (
                <li key={r.f.id}>
                  <a href={`${b}/revisao/${r.f.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-r-elev/40">
                    <FindingImg f={r.f} className="h-12 w-12 shrink-0 rounded-lg" />
                    <span className="min-w-0 flex-1"><b className="block truncate text-[14px] font-medium">{r.f.title || r.f.domain || r.f.url}</b><span className="block truncate text-[12.5px] text-r-muted">{r.f.domain ?? sourceLabel(r.f.source)} · {fmtDate(r.f.created_at)}</span></span>
                    <span className="hidden sm:block"><Badge tone={CLS[r.cls].tone}>{CLS[r.cls].label()}</Badge></span>
                    <Badge tone={LEVEL[r.prio.level].tone} title={r.prio.reasons.join(" · ")}>{LEVEL[r.prio.level].label()}</Badge>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel className="min-w-0">
          <div className="border-b border-r-line px-5 py-4"><h2 className="serif text-[19px]">{tx("Varreduras recentes", "Recent scans")}</h2></div>
          {!s.runs.length ? <Empty icon="scan" title={tx("Nenhuma varredura ainda", "No scans yet")} action={<a href={`${b}/descobrir`} className={btn.line}>{tx("Descobrir", "Discover")}</a>}>{tx("O monitoramento contínuo não está configurado; as varreduras são feitas sob demanda.", "Continuous monitoring is not set up; scans run on demand.")}</Empty>
            : <ul className="divide-y divide-r-line" data-testid="recent-runs">{s.runs.slice(0, 6).map((r) => <RunRow key={r.id} r={r} />)}</ul>}
        </Panel>
      </div>
    </div>
  );
}
const rank = (l: string) => (l === "high" ? 3 : l === "medium" ? 2 : 1);

function Metric({ icon, label, value, href, loaded, suffix = "" }: { icon: IconName; label: string; value: number | null; href: string; loaded: boolean; suffix?: string }) {
  return (
    <a href={href} className="group rounded-2xl border border-r-line bg-r-surface p-4 transition hover:border-r-accent/50" data-testid="metric">
      <span className="flex min-h-[34px] items-start gap-2 text-[12.5px] leading-tight text-r-muted"><Icon name={icon} size={15} className="mt-px shrink-0 text-r-accent" /><span>{label}</span></span>
      <b className="serif mt-2 block text-[30px] leading-none">{loaded && value !== null ? value : "—"}<small className="text-[14px] font-normal text-r-muted">{loaded && value !== null ? suffix : ""}</small></b>
    </a>
  );
}

export function RunRow({ r }: { r: Run }) {
  const kind = { asset_image: tx("Imagem do catálogo", "Catalog image"), upload: tx("Imagem enviada", "Uploaded image"), image_url: tx("URL de imagem", "Image URL"), keywords: tx("Palavras-chave", "Keywords"), logo_check: tx("Verificação de logotipo", "Logo check") }[r.source_kind ?? ""] ?? sourceLabel(r.provider);
  const sum = r.summary as { newFindings?: number; seenAgain?: number };
  return (
    <li className="px-5 py-3">
      <div className="flex items-center gap-2 text-[13.5px]">
        <span className={cx("h-2 w-2 shrink-0 rounded-full", r.status === "done" ? "bg-r-accent" : r.status === "error" ? "bg-[#e08b74]" : "bg-[#e2b866]")} aria-hidden="true" />
        <b className="truncate font-medium">{sourceLabel(r.provider)} · {kind}</b>
        <span className="ml-auto shrink-0 text-[12px] text-r-muted">{fmtDate(r.started_at, true)}</span>
      </div>
      <p className="mt-0.5 truncate pl-4 text-[12.5px] text-r-muted">
        {r.status === "error" ? `${tx("Erro", "Error")}: ${r.error}` : r.status === "running" ? tx("Em andamento", "Running")
          : `${r.results} ${tx(r.results === 1 ? "resultado" : "resultados", r.results === 1 ? "result" : "results")}${sum.newFindings != null ? ` · ${sum.newFindings} ${tx("novos", "new")}` : ""}${sum.seenAgain ? ` · ${sum.seenAgain} ${tx("já conhecidos", "already known")}` : ""} · ${r.units} ${tx(r.units === 1 ? "requisição" : "requisições", r.units === 1 ? "request" : "requests")}`}
      </p>
    </li>
  );
}
