// Visão geral — real counts only (each links to the filtered view), onboarding checklist, recent scans.
import { lang, tx } from "../../agents/client";
import { PERSONAS } from "../portal/personas";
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
  // Com imagem primeiro: a vitrine da visão geral mostra o que dá para reconhecer de relance.
  const hasImg = (r: (typeof pending)[number]) => (r.f.storage_path || r.f.image_url ? 1 : 0);
  const top = [...pending].sort((x, y) => hasImg(y) - hasImg(x) || rank(y.prio.level) - rank(x.prio.level) || (y.f.created_at ?? "").localeCompare(x.f.created_at ?? "")).slice(0, 3);
  const en = lang() === "en";
  const ivo = PERSONAS.rights;
  const ws = s.c.ws;
  const caps: [IconName, string, string][] = [["image", tx("Busca visual", "Visual search"), tx("por imagem", "by image")], ["store", tx("Vendedores", "Sellers"), tx("e marketplaces", "and marketplaces")], ["folder", tx("Investigações", "Investigations"), tx("documentadas", "documented")], ["mail", tx("Notificações", "Notices"), tx("só com seu ok", "only with your ok")]];
  const runs = s.usage?.runs ?? null, limit = s.usage?.run_limit ?? null;
  const others = ["sales", "contract-intelligence", "revenue", "support"] as const;
  return (
    <div className="mx-auto max-w-6xl" data-testid="overview">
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
            <a href={`${b}/descobrir`} className="inline-flex h-12 items-center gap-2 rounded-full bg-[#0E1014] px-6 text-[14.5px] font-medium text-white" data-testid="new-scan"><Icon name="scan" size={17} /> {tx("Nova varredura", "New scan")} <Icon name="arrowRight" size={15} /></a>
            <a href={`${b}/casos`} className="inline-flex h-12 items-center rounded-full border border-[#0E1014]/20 px-6 text-[14.5px] font-medium">{tx("Ver investigações", "See investigations")}</a>
          </div>
        </div>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="metrics">
        <Metric icon="image" label={tx("Ocorrências para revisar", "Findings to review")} value={pending.length} href={`${b}/revisao`} loaded={s.loaded} />
        <Metric icon="folder" label={tx("Investigações em andamento", "Open investigations")} value={openCases} href={`${b}/casos`} loaded={s.loaded} />
        <Metric icon="globe" label={tx("Domínios com ocorrências", "Domains with findings")} value={domains} href={`${b}/vendedores`} loaded={s.loaded} />
        <a href={`${b}/configuracoes`} className="rounded-2xl border border-r-line bg-r-surface p-5 transition hover:border-r-accent/50" data-testid="metric">
          <Icon name="scan" size={20} className="text-r-accent" />
          <b className="mt-3 block text-[30px] font-medium leading-none">{s.loaded && runs !== null ? runs : "—"}{limit ? <small className="text-[16px] font-normal text-r-muted"> / {limit}</small> : null}</b>
          <span className="mt-1.5 block text-[13px] text-r-muted">{tx("Varreduras no mês", "Scans this month")}</span>
          {limit ? <span className="mt-3 block h-1.5 rounded-full bg-r-elev"><span className="block h-1.5 rounded-full bg-[#3BB273]" style={{ width: `${Math.min(100, ((runs ?? 0) / limit) * 100)}%` }} /></span> : null}
        </a>
      </div>
      <Activity />
      {exact > 0 && <p className="mt-2 text-[12.5px] text-r-muted">{exact} {tx("correspondências exatas aguardando revisão.", "exact matches awaiting review.")}</p>}

      {s.loaded && done < steps.length && (
        <Panel className="mt-6 p-5 sm:p-6" data-testid="onboarding">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[19px] font-medium">{tx("Primeiros passos", "Getting started")}</h2>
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

      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel className="min-w-0 p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-[20px] font-medium tracking-[-0.02em]">{tx("Ocorrências recentes", "Recent findings")}</h2>
            {pending.length > 0 && <a href={`${b}/revisao`} className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-r-accent">{tx("Ver todas", "See all")} <Icon name="arrowRight" size={15} /></a>}
          </div>
          {!s.loaded ? <p className="py-6 text-r-muted">{tx("Carregando…", "Loading…")}</p> : !top.length ? (
            <Empty icon="inbox" title={tx("Nada aguardando revisão", "Nothing awaiting review")}>{s.runs.length ? tx("Novas correspondências aparecem aqui depois de cada varredura.", "New matches show up here after each scan.") : tx("Faça sua primeira varredura para encontrar onde suas imagens aparecem.", "Run your first scan to find where your images appear.")}</Empty>
          ) : (
            <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="recent-findings">
              {top.map((r) => (
                <li key={r.f.id}>
                  <a href={`${b}/revisao/${r.f.id}`} className="group block">
                    <span className="relative block overflow-hidden rounded-2xl"><FindingImg f={r.f} className="h-36 w-full transition-transform duration-500 group-hover:scale-[1.04]" emptyLabel={tx("Sem prévia", "No preview")} />
                      <span className="absolute right-2 top-2"><Badge tone={LEVEL[r.prio.level].tone} title={r.prio.reasons.join(" · ")}>{LEVEL[r.prio.level].label()}</Badge></span></span>
                    <span className="mt-2 flex items-center justify-between gap-2 text-[13px]"><span className="min-w-0 truncate">{r.f.domain ?? sourceLabel(r.f.source)}</span><span className="shrink-0 text-r-muted">{ago(r.f.created_at, en)}</span></span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel className="min-w-0 p-5">
          <h2 className="text-[20px] font-medium tracking-[-0.02em]">{tx("Ações rápidas", "Quick actions")}</h2>
          <ul className="mt-4 grid grid-cols-1 gap-2">
            {([["upload", tx("Adicionar produto", "Add product"), tx("Envie imagens do seu catálogo", "Upload images from your catalog"), `${b}/ativos`], ["users", tx("Vendedores e domínios", "Sellers and domains"), tx("Veja quem usa suas imagens e marque os autorizados", "See who uses your images and mark authorized ones"), `${b}/vendedores`], ["settings", tx("Configurações", "Settings"), tx("Fontes de busca e limites da conta", "Search sources and account limits"), `${b}/configuracoes`]] as [IconName, string, string, string][]).map(([ic, t1, t2, href]) => (
              <li key={t1} className="min-w-0"><a href={href} className="flex min-w-0 items-center gap-3 rounded-xl border border-r-line bg-r-elev/40 px-3.5 py-3 hover:border-r-accent/50"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-r-bg"><Icon name={ic} size={18} /></span><span className="min-w-0 flex-1"><b className="block text-[14px] font-medium">{t1}</b><span className="block truncate text-[12.5px] text-r-muted">{t2}</span></span><Icon name="chevronRight" size={16} className="text-r-muted" /></a></li>
            ))}
          </ul>
        </Panel>
      </div>

      <h2 className="mt-9 text-[22px] font-medium tracking-[-0.02em]">{tx("Conheça os outros agentes", "Meet the other agents")}</h2>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="other-agents">
        {others.map((id) => { const p = PERSONAS[id]; return (
          <li key={id}><a href={`#/workspace/agents/${id}?org=${ws}`} className="flex items-center gap-3 overflow-hidden rounded-2xl border border-r-line bg-r-surface pr-4 hover:border-r-accent/50">
            <img src={p.img} alt="" className="h-20 w-20 shrink-0 object-cover" style={{ objectPosition: "50% 18%" }} />
            <span className="min-w-0 flex-1"><b className="block text-[15px] font-medium">{p.name}</b><span className="block text-[12.5px] leading-snug text-r-muted">{OTHER[id][en ? 1 : 0]}</span></span>
            <Icon name="arrowRight" size={16} className="text-r-muted" /></a></li>); })}
      </ul>
    </div>
  );
}
const OTHER: Record<string, [string, string]> = { sales: ["Atende e vende no seu site", "Serves and sells on your site"], "contract-intelligence": ["Revisa contratos com mais confiança", "Reviews contracts with confidence"], revenue: ["Traz de volta quem parou de comprar", "Wins back lapsed customers"], support: ["Responde dúvidas a qualquer hora", "Answers questions at any hour"] };
function ago(iso: string | null | undefined, en: boolean) {
  if (!iso) return "";
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return en ? `${m} min ago` : `Há ${m} min`;
  const h = Math.round(m / 60); if (h < 48) return en ? `${h} h ago` : `Há ${h} h`;
  const d = Math.round(h / 24); return en ? `${d} days ago` : `Há ${d} dias`;
}
const rank = (l: string) => (l === "high" ? 3 : l === "medium" ? 2 : 1);

function Metric({ icon, label, value, href, loaded, suffix = "" }: { icon: IconName; label: string; value: number | null; href: string; loaded: boolean; suffix?: string }) {
  return (
    <a href={href} className="group rounded-2xl border border-r-line bg-r-surface p-5 transition hover:border-r-accent/50" data-testid="metric">
      <Icon name={icon} size={20} className="text-r-accent" />
      <span className="mt-3 flex items-end gap-3"><b className="text-[40px] font-medium leading-none tracking-[-0.03em]">{loaded && value !== null ? value : "—"}<small className="text-[14px] font-normal text-r-muted">{loaded && value !== null ? suffix : ""}</small></b><span className="pb-0.5 text-[13px] leading-tight text-r-muted">{label}</span></span>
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

/** Detection → confirmation → takedown → monitoring, from the workspace's own records. */
function Activity() {
  const s = useStore();
  const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const detected = s.findings.filter((f) => f.created_at >= month).length;
  const confirmed = s.findings.filter((f) => (f.status === "confirmed" || f.status === "investigating")).length;
  const filed = s.cases.filter((c) => ["filed", "removed", "rejected", "no_response"].includes(c.enforcement_status)).length;
  const removed = s.cases.filter((c) => c.enforcement_status === "removed");
  const verified = removed.filter((c) => c.removal_check?.result === "gone").length;
  const lastSched = s.runs.find((r) => r.trigger_kind === "scheduled");
  const days = [tx("domingo", "Sunday"), tx("segunda", "Monday"), tx("terça", "Tuesday"), tx("quarta", "Wednesday"), tx("quinta", "Thursday"), tx("sexta", "Friday"), tx("sábado", "Saturday")];
  const cell = (v: number | string, l: string, sub?: string) => <div className="min-w-0 rounded-2xl border border-r-line bg-r-surface p-4"><b className="block text-[24px] font-medium leading-none tracking-[-0.02em]">{s.loaded ? v : "—"}</b><span className="mt-1.5 block text-[12.5px] text-r-muted">{l}</span>{sub && <span className="mt-1 block text-[11.5px] text-r-muted/80">{sub}</span>}</div>;
  return (
    <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="activity">
      {cell(detected, tx("detectadas neste mês", "detected this month"))}
      {cell(confirmed, tx("violações confirmadas", "confirmed violations"))}
      {cell(filed, tx("notificações enviadas", "notices filed"))}
      {cell(removed.length, tx("remoções", "removals"), tx(`${verified} verificadas pelo servidor`, `${verified} server-verified`))}
      {cell(s.settings.weekly_scan ? days[s.settings.scan_weekday] : tx("desligado", "off"), tx("monitoramento semanal", "weekly monitoring"), lastSched ? `${tx("última", "last")}: ${new Date(lastSched.started_at).toLocaleDateString()}` : s.spend ? `US$ ${s.spend.spent_usd.toFixed(2)} / ${s.spend.budget_usd.toFixed(0)}` : undefined)}
    </div>
  );
}
